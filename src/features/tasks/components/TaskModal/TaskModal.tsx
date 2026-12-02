/**
 * Окно «Создать задачу»: название, срок, описание и ответственный.
 * Открывается из раздела «Мои задачи» и из всплывающей карточки взаимодействия.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';

import { fetchResponsibleUsers } from '../../../clients/api/clientsApi';
import type { ResponsibleUser } from '../../../clients/types';
import { useAuth } from '../../../auth/AuthContext';
import { fetchDealOptions } from '../../../crm/api/dealsApi';
import { SearchSelect } from '../../../crm/components/SearchSelect/SearchSelect';
import type { Interaction } from '../../../interactions/types';
import {
  counterpartyOf,
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
} from '../../../interactions/utils/interactionDisplay';
import { TaskApiError, createTask } from '../../api/tasksApi';
import { TASK_DEFAULT_LEAD_MS, TASK_LIMITS } from '../../config/taskFields';
import type { Task } from '../../types';
import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import '../../../clients/components/ClientForm/ClientForm.css';

interface TaskModalProps {
  open: boolean;
  /** Взаимодействие, из которого создаётся задача: контрагент и ответственный. */
  interaction?: Interaction | null;
  /** Предзаполнение из карточки бэклога: название и описание. */
  preset?: { title?: string; description?: string } | null;
  onClose: () => void;
  onCreated: (task?: Task) => void;
}

/** Сделка для поля «Предмет взаимодействия»: идентификатор и наименование. */
interface DealOption {
  id: string;
  title: string;
}

/** Название по умолчанию: «Отразить результат встречи с <Контрагент>». */
function defaultTitle(interaction: Interaction | null): string {
  if (!interaction) return '';
  const name = counterpartyOf(interaction).name;
  return name ? `Отразить результат встречи с ${name}` : 'Отразить результат встречи';
}

/** Срок по умолчанию: текущее время плюс час. */
function defaultDue(): string {
  return toDateTimeLocalValue(new Date(Date.now() + TASK_DEFAULT_LEAD_MS).toISOString());
}

export function TaskModal({
  open,
  interaction = null,
  preset = null,
  onClose,
  onCreated,
}: TaskModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const { user } = useAuth();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState(defaultDue);
  const [description, setDescription] = useState('');
  const [responsibleOption, setResponsibleOption] = useState<ResponsibleUser | null>(null);
  const [dealOption, setDealOption] = useState<DealOption | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  /** Начало правки поля снимает его ошибку. */
  const clearError = (field: string) =>
    setErrors((previous) => {
      if (!(field in previous)) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });

  /** Обёртка поля со значком ошибки: значок показывается только при ошибке. */
  const controlClass = (field: string, modifier = '') =>
    `field-error-tip__control${modifier}${errors[field] ? ' field-error-tip__control--invalid' : ''}`;

  /** Порядок полей формы: фокус переходит к первому некорректному. */
  const FIELD_ORDER = ['title', 'due', 'description'] as const;

  // При открытии поля заполняются заново: из карточки — по взаимодействию,
  // из бэклога — предзаполненными названием и описанием.
  useEffect(() => {
    if (!open) return;
    setTitle(interaction ? defaultTitle(interaction) : (preset?.title ?? ''));
    setDue(defaultDue());
    setDescription(interaction ? '' : (preset?.description ?? ''));
    // Ответственный по умолчанию — пользователь, создающий задачу.
    setResponsibleOption(interaction ? null : user ? { id: user.id, fullName: user.fullName } : null);
    setDealOption(null);
    setErrors({});
    setFormError(null);
    setSubmitting(false);
  }, [open, interaction, preset, user]);

  // Нативный <dialog>: открытие и закрытие окна.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  /** Варианты поля «Ответственный»: поиск по ФИО среди пользователей справочника. */
  const loadResponsibleOptions = useCallback(async (search: string, signal?: AbortSignal) => {
    const list = await fetchResponsibleUsers(signal);
    const query = search.trim().toLocaleLowerCase('ru');
    return query === ''
      ? list
      : list.filter((item) => item.fullName.toLocaleLowerCase('ru').includes(query));
  }, []);

  /** Варианты поля «Предмет взаимодействия»: поиск по сделкам выполняет сервер. */
  const loadDealOptions = useCallback(async (search: string, signal?: AbortSignal) => {
    const deals = await fetchDealOptions(search, signal);
    return deals.slice(0, 20).map((deal) => ({ id: deal.id, title: deal.title }));
  }, []);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    const trimmedTitle = title.trim();
    if (trimmedTitle === '') nextErrors.title = 'Введите название';
    else if (trimmedTitle.length > TASK_LIMITS.title) {
      nextErrors.title = `Не более ${TASK_LIMITS.title} символов`;
    }

    const dueIso = fromDateTimeLocalValue(due);
    if (!dueIso) nextErrors.due = 'Укажите срок выполнения';
    else if (Date.parse(dueIso) < Date.now() - 60_000) {
      nextErrors.due = 'Срок не может быть в прошлом';
    }

    const trimmedDescription = description.trim();
    if (trimmedDescription.length > TASK_LIMITS.description) {
      nextErrors.description = `Не более ${TASK_LIMITS.description} символов`;
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !dueIso) {
      const firstInvalid = FIELD_ORDER.find((field) => nextErrors[field]);
      if (firstInvalid) document.getElementById(`task-${firstInvalid}`)?.focus();
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      await createTask({
        title: trimmedTitle,
        due_at: dueIso,
        description: trimmedDescription === '' ? null : trimmedDescription,
        ...(responsibleOption ? { responsible_user_id: responsibleOption.id } : {}),
        ...(interaction ? { interaction_id: interaction.id } : {}),
        deal_id: dealOption?.id ?? null,
      }).then(onCreated);
    } catch (error) {
      if (error instanceof TaskApiError && error.fieldErrors) {
        setErrors({
          title: error.fieldErrors.title ?? '',
          due: error.fieldErrors.due_at ?? '',
          description: error.fieldErrors.description ?? '',
        });
      }
      setFormError(error instanceof Error ? error.message : 'Не удалось создать задачу');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="client-modal"
      aria-labelledby="task-modal-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <button
        type="button"
        className="client-modal__close"
        aria-label="Закрыть"
        onClick={onClose}
        disabled={submitting}
      >
        ×
      </button>

      <h2 className="client-modal__title" id="task-modal-title">
        Создать задачу
      </h2>

      <form className="client-form" onSubmit={handleSubmit} noValidate>
        <div className="client-form__fields client-form__fields--main">
          <label className="client-field client-field--span-4" htmlFor="task-title">
            <span className="client-field__label">
              Название <span className="client-field__required">*</span>
            </span>
            <span className={controlClass('title')}>
              <input
                id="task-title"
                className="client-field__input"
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value);
                  clearError('title');
                }}
                maxLength={TASK_LIMITS.title}
                required
                aria-required="true"
                aria-invalid={Boolean(errors.title)}
                aria-describedby={errors.title ? 'task-title-error' : undefined}
                disabled={submitting}
              />
              <FieldErrorTip id="task-title-error" message={errors.title || null} />
            </span>
          </label>

          <label className="client-field client-field--span-2" htmlFor="task-due">
            <span className="client-field__label">
              Срок выполнения <span className="client-field__required">*</span>
            </span>
            <span className={controlClass('due', ' field-error-tip__control--date')}>
              <input
                id="task-due"
                className="client-field__input"
                type="datetime-local"
                value={due}
                onChange={(event) => {
                  setDue(event.target.value);
                  clearError('due');
                }}
                required
                aria-required="true"
                aria-invalid={Boolean(errors.due)}
                aria-describedby={errors.due ? 'task-due-error' : undefined}
                disabled={submitting}
              />
              <FieldErrorTip id="task-due-error" message={errors.due || null} />
            </span>
          </label>

          {interaction ? null : (
            <label className="client-field client-field--span-6" htmlFor="task-responsible">
              <span className="client-field__label">Ответственный</span>
              <SearchSelect<ResponsibleUser>
                id="task-responsible"
                value={responsibleOption}
                placeholder="Начните вводить ФИО"
                ariaLabel="Ответственный"
                getKey={(item) => item.id}
                getLabel={(item) => item.fullName}
                loadOptions={loadResponsibleOptions}
                disabled={submitting}
                onSelect={setResponsibleOption}
              />
            </label>
          )}

          <label className="client-field client-field--span-6" htmlFor="task-deal">
            <span className="client-field__label">Предмет взаимодействия</span>
            <span className={controlClass('dealId', ' field-error-tip__control--search')}>
              <SearchSelect<DealOption>
                id="task-deal"
                value={dealOption}
                placeholder="Наименование сделки или клиент"
                ariaLabel="Предмет взаимодействия"
                getKey={(item) => item.id}
                getLabel={(item) => item.title}
                loadOptions={loadDealOptions}
                disabled={submitting}
                invalid={Boolean(errors.dealId)}
                onSelect={setDealOption}
              />
            </span>
          </label>

          <label className="client-field client-field--span-6" htmlFor="task-description">
            <span className="client-field__label">Описание</span>
            <span className={controlClass('description')}>
              <textarea
                id="task-description"
                className="client-field__input client-field__textarea client-field__textarea--compact"
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value);
                  clearError('description');
                }}
                rows={3}
                maxLength={TASK_LIMITS.description}
                aria-invalid={Boolean(errors.description)}
                aria-describedby={errors.description ? 'task-description-error' : undefined}
                disabled={submitting}
              />
              <FieldErrorTip id="task-description-error" message={errors.description || null} />
            </span>
          </label>
        </div>

        {formError ? (
          <p className="client-form__error" role="alert">
            {formError}
          </p>
        ) : null}

        <div className="client-form__actions">
          <button
            type="button"
            className="client-button client-button--secondary"
            onClick={onClose}
            disabled={submitting}
          >
            Отмена
          </button>
          <button type="submit" className="client-button client-button--primary" disabled={submitting}>
            {submitting ? 'Сохранение…' : 'Создать'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
