/**
 * Карточка задачи: правка названия, срока и описания, выполнение задачи.
 * Открывается из списка и из канбана раздела «Мои задачи».
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';

import { fetchResponsibleUsers } from '../../../clients/api/clientsApi';
import type { ResponsibleUser } from '../../../clients/types';
import { fetchDealOptions } from '../../../crm/api/dealsApi';
import { SearchSelect } from '../../../crm/components/SearchSelect/SearchSelect';
import { DealOverlay } from '../../../crm/components/DealOverlay/DealOverlay';
import { fetchInteraction } from '../../../interactions/api/interactionsApi';
import { InteractionModal } from '../../../interactions/components/InteractionModal/InteractionModal';
import type { Interaction, InteractionModalMode } from '../../../interactions/types';
import { fetchSupplierContacts } from '../../../suppliers/api/suppliersApi';
import type { SupplierContact } from '../../../suppliers/types';
import {
  formatDateTime,
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
} from '../../../interactions/utils/interactionDisplay';
import { TaskApiError, cancelTask, closeTask, fetchTask, updateTask } from '../../api/tasksApi';
import { TASK_LIMITS, TASK_STATUS_LABELS, formatLateDuration } from '../../config/taskFields';
import type { Task } from '../../types';
import { TaskHistoryPanel } from '../TaskHistoryPanel/TaskHistoryPanel';
import { TaskLateTag } from '../TaskLateTag/TaskLateTag';
import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import '../../../clients/components/ClientForm/ClientForm.css';

interface TaskCardModalProps {
  /** Идентификатор открытой задачи; null — окно закрыто. */
  taskId: string | null;
  onClose: () => void;
  /** Список раздела нужно обновить после сохранения или выполнения. */
  onChanged: () => void;
}

/**
 * Окно взаимодействия поверх текущей страницы: переиспользуется карточкой
 * задачи («Связанное взаимодействие») и колокольчиком уведомлений.
 */
export function InteractionOverlay({
  interactionId,
  onClose,
  onSaved,
  onRefresh,
}: {
  interactionId: string | null;
  onClose: () => void;
  /** Изменения после сохранения: раздел обновляет данные. */
  onSaved?: () => void;
  /** Обновление данных без закрытия окна (контакты, список). */
  onRefresh?: () => void;
}) {
  const errorRef = useRef<HTMLDialogElement | null>(null);
  const [interaction, setInteraction] = useState<Interaction | null>(null);
  const [users, setUsers] = useState<ResponsibleUser[]>([]);
  const [contacts, setContacts] = useState<SupplierContact[]>([]);
  const [status, setStatus] = useState<'idle' | 'ready' | 'error'>('idle');
  /** Режим окна: просмотр, правка плана, перенос, результат, отмена. */
  const [mode, setMode] = useState<InteractionModalMode>('view');

  // Запись загружается по идентификатору: владелец определяется её данными.
  useEffect(() => {
    if (!interactionId) {
      setStatus('idle');
      setInteraction(null);
      return;
    }
    const controller = new AbortController();
    setStatus('idle');
    setMode('view');
    void fetchInteraction(interactionId, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setInteraction(loaded);
        setStatus('ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('error');
      });
    return () => controller.abort();
  }, [interactionId]);

  // Справочник ответственных — как во вкладке взаимодействий.
  useEffect(() => {
    if (!interactionId) return;
    const controller = new AbortController();
    void fetchResponsibleUsers(controller.signal)
      .then((list) => setUsers(list))
      .catch(() => setUsers([]));
    return () => controller.abort();
  }, [interactionId]);

  // Контактные лица нужны только для поставщика.
  useEffect(() => {
    const supplierId = interaction?.supplierId ?? null;
    if (!supplierId) {
      setContacts([]);
      return;
    }
    const controller = new AbortController();
    void fetchSupplierContacts(supplierId, controller.signal)
      .then((page) => setContacts(page.items))
      .catch(() => setContacts([]));
    return () => controller.abort();
  }, [interaction?.supplierId]);

  // Объект удалён или недоступен: краткое сообщение, пользователь остаётся здесь.
  useEffect(() => {
    const dialog = errorRef.current;
    if (!dialog) return;
    if (status === 'error' && !dialog.open) dialog.showModal();
    if (status !== 'error' && dialog.open) dialog.close();
  }, [status]);

  if (status === 'error') {
    return (
      <dialog ref={errorRef} className="client-modal" aria-label="Объект недоступен">
        <h2 className="client-modal__title">Объект недоступен</h2>
        <div className="client-form__actions">
          <button
            type="button"
            className="client-button client-button--secondary"
            onClick={onClose}
          >
            Закрыть
          </button>
        </div>
      </dialog>
    );
  }

  if (status !== 'ready' || !interaction) return null;

  const owner = interaction.supplierId ? 'supplier' : 'client';
  const ownerId = interaction.supplierId ?? interaction.clientId ?? '';

  return createPortal(
    <InteractionModal
      key={interaction.id}
      owner={owner}
      ownerId={ownerId}
      mode={mode}
      interaction={interaction}
      users={users}
      contacts={owner === 'supplier' ? contacts : null}
      currentUserId={users[0]?.id ?? ''}
      onModeChange={setMode}
      onClose={onClose}
      onSaved={onSaved ?? onClose}
      onRefresh={onRefresh ?? (() => undefined)}
    />,
    document.body,
  );
}

type LoadStatus = 'loading' | 'ready' | 'error';

/** Сделка для поля «Предмет взаимодействия»: идентификатор и наименование. */
interface DealOption {
  id: string;
  title: string;
}

/** Класс бейджа статуса: цвета как у статусов взаимодействий. */
function statusClass(status: string): string {
  if (status === 'overdue') return 'overdue';
  if (status === 'done') return 'done';
  return 'planned';
}

/** Ссылка на карточку контрагента задачи. */
function counterpartyHref(task: Task): string | null {
  if (!task.counterpartyId) return null;
  const section = task.counterpartyType === 'supplier' ? 'suppliers' : 'clients';
  return `/crm/${section}?open=${encodeURIComponent(task.counterpartyId)}`;
}

/** Ссылка на связанное взаимодействие в карточке контрагента. */
function interactionHref(task: Task): string | null {
  if (!task.interactionId) return null;
  const section = task.counterpartyType === 'supplier' ? 'suppliers' : 'clients';
  const params = new URLSearchParams({ tab: 'interactions', interaction: task.interactionId });
  if (task.counterpartyId) params.set('open', task.counterpartyId);
  return `/crm/${section}?${params.toString()}`;
}

export function TaskCardModal({ taskId, onClose, onChanged }: TaskCardModalProps) {
  const navigate = useNavigate();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [task, setTask] = useState<Task | null>(null);
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [description, setDescription] = useState('');
  const [dealOption, setDealOption] = useState<DealOption | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  /** Активная вкладка карточки: «Описание» или «История». */
  const [activeTab, setActiveTab] = useState<'main' | 'history'>('main');
  /** Обновление журнала: смена значения перечитывает историю. */
  const [historyReload, setHistoryReload] = useState(0);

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

  const open = taskId !== null;
  /** «Связанное взаимодействие» открывается поверх карточки задачи. */
  const [linkedOpen, setLinkedOpen] = useState(false);
  /** «Сделка» открывается поверх карточки задачи. */
  const [dealOpen, setDealOpen] = useState(false);

  // Карточка загружается при открытии.
  useEffect(() => {
    if (!taskId) return;
    const controller = new AbortController();
    setStatus('loading');
    setErrors({});
    setFormError(null);
    setLinkedOpen(false);
    setActiveTab('main');
    void fetchTask(taskId, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setTask(loaded);
        setTitle(loaded.title);
        setDue(toDateTimeLocalValue(loaded.dueAt));
        setDescription(loaded.description ?? '');
        setDealOption(loaded.dealId ? { id: loaded.dealId, title: loaded.dealTitle ?? '' } : null);
        setStatus('ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('error');
      });
    return () => controller.abort();
  }, [taskId]);

  // Нативный <dialog>: открытие и закрытие окна.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const isDone = task?.status !== 'open';
  /** «Сохранить» активна только при изменениях. */
  const dirty = Boolean(
    task &&
      !isDone &&
      (title !== task.title ||
        description !== (task.description ?? '') ||
        due !== toDateTimeLocalValue(task.dueAt) ||
        (dealOption?.id ?? null) !== task.dealId),
  );

  /** Варианты поля «Предмет взаимодействия»: поиск по сделкам выполняет сервер. */
  const loadDealOptions = useCallback(async (search: string, signal?: AbortSignal) => {
    const deals = await fetchDealOptions(search, signal);
    return deals.slice(0, 20).map((deal) => ({ id: deal.id, title: deal.title }));
  }, []);

  /** Сохранение: те же проверки, что при создании задачи. */
  const handleSave = async () => {
    if (!task) return;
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
      if (firstInvalid) document.getElementById(`card-task-${firstInvalid}`)?.focus();
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const updated = await updateTask(task.id, {
        title: trimmedTitle,
        due_at: dueIso,
        description: trimmedDescription === '' ? null : trimmedDescription,
        deal_id: dealOption?.id ?? null,
      });
      setTask(updated);
      setTitle(updated.title);
      setDue(toDateTimeLocalValue(updated.dueAt));
      setDescription(updated.description ?? '');
      setDealOption(updated.dealId ? { id: updated.dealId, title: updated.dealTitle ?? '' } : null);
      onChanged();
      setHistoryReload((token) => token + 1);
    } catch (error) {
      if (error instanceof TaskApiError && error.fieldErrors) {
        setErrors({
          title: error.fieldErrors.title ?? '',
          due: error.fieldErrors.due_at ?? '',
          description: error.fieldErrors.description ?? '',
        });
      }
      setFormError(error instanceof Error ? error.message : 'Не удалось сохранить задачу');
    } finally {
      setSubmitting(false);
    }
  };

  /** Выполнение задачи: подтверждение не требуется, окно закрывается. */
  const handleComplete = async () => {
    if (!task) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await closeTask(task.id);
      onChanged();
      onClose();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Не удалось выполнить задачу');
    } finally {
      setSubmitting(false);
    }
  };

  /** Отмена задачи: статус «Отменена», напоминания больше не создаются. */
  const handleCancel = async () => {
    if (!task) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await cancelTask(task.id);
      onChanged();
      onClose();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Не удалось отменить задачу');
    } finally {
      setSubmitting(false);
    }
  };

  /** Переход по ссылке: окно закрывается, открывается связанный объект. */
  const followLink = (href: string) => {
    onClose();
    navigate(href);
  };

  const counterparty = task ? counterpartyHref(task) : null;
  const linkedInteraction = task ? interactionHref(task) : null;

  return (
    <>
      <dialog
        ref={dialogRef}
        className="client-modal"
        aria-labelledby="task-card-title"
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

      <h2 className="client-modal__title" id="task-card-title">
        Карточка задачи
      </h2>

      {status === 'loading' ? <p className="client-modal__state">Загрузка…</p> : null}

      {status === 'error' ? (
        <div className="client-modal__state client-modal__state--error">
          <p className="client-modal__state-text">Не удалось загрузить задачу</p>
        </div>
      ) : null}

      {status === 'ready' && task ? (
        <>
          <div className="client-tabs" role="tablist" aria-label="Разделы карточки задачи">
            <button
              type="button"
              role="tab"
              id="task-card-tab-main"
              className={`client-tab${activeTab === 'main' ? ' client-tab--active' : ''}`}
              aria-selected={activeTab === 'main'}
              aria-controls="task-card-panel-main"
              tabIndex={activeTab === 'main' ? 0 : -1}
              onClick={() => setActiveTab('main')}
            >
              Описание
            </button>
            <button
              type="button"
              role="tab"
              id="task-card-tab-history"
              className={`client-tab${activeTab === 'history' ? ' client-tab--active' : ''}`}
              aria-selected={activeTab === 'history'}
              aria-controls="task-card-panel-history"
              tabIndex={activeTab === 'history' ? 0 : -1}
              onClick={() => {
                setActiveTab('history');
                setHistoryReload((token) => token + 1);
              }}
            >
              История
            </button>
          </div>

          <div
            className="client-form__fields client-form__fields--main"
            role="tabpanel"
            id="task-card-panel-main"
            aria-labelledby="task-card-tab-main"
            hidden={activeTab !== 'main'}
          >
            <label className="client-field client-field--span-4" htmlFor="card-task-title">
              <span className="client-field__label">
                Название <span className="client-field__required">*</span>
              </span>
              <span className={controlClass('title')}>
                <input
                  id="card-task-title"
                  className="client-field__input"
                  value={title}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    clearError('title');
                  }}
                  maxLength={TASK_LIMITS.title}
                  disabled={isDone || submitting}
                  aria-invalid={Boolean(errors.title)}
                  aria-describedby={errors.title ? 'card-task-title-error' : undefined}
                />
                <FieldErrorTip id="card-task-title-error" message={errors.title || null} />
              </span>
            </label>

            <label className="client-field client-field--span-2" htmlFor="card-task-due">
              <span className="client-field__label">
                Срок выполнения <span className="client-field__required">*</span>
              </span>
              <span className={controlClass('due', ' field-error-tip__control--date')}>
                <input
                  id="card-task-due"
                  className="client-field__input"
                  type="datetime-local"
                  value={due}
                  onChange={(event) => {
                    setDue(event.target.value);
                    clearError('due');
                  }}
                  disabled={isDone || submitting}
                  aria-invalid={Boolean(errors.due)}
                  aria-describedby={errors.due ? 'card-task-due-error' : undefined}
                />
                <FieldErrorTip id="card-task-due-error" message={errors.due || null} />
              </span>
            </label>

            <div className="client-field client-field--span-6">
              <span className="client-field__label">Статус</span>
              <span className="task-card-status">
                <span
                  className={`interaction-status interaction-status--${statusClass(task.statusView)}`}
                >
                  {TASK_STATUS_LABELS[task.statusView]}
                </span>
                {/* Задача закрыта позже срока: рядом с «Выполнена» тег просрочки. */}
                {task.late ? <TaskLateTag minutes={task.lateMinutes} /> : null}
              </span>
              {task.late ? (
                <span className="task-card-late">
                  Просрочка: {formatLateDuration(task.lateMinutes)}
                </span>
              ) : null}
            </div>

            <label className="client-field client-field--span-6" htmlFor="card-task-description">
              <span className="client-field__label">Описание</span>
              <span className={controlClass('description')}>
                <textarea
                  id="card-task-description"
                  className="client-field__input client-field__textarea client-field__textarea--compact"
                  value={description}
                  onChange={(event) => {
                    setDescription(event.target.value);
                    clearError('description');
                  }}
                  rows={3}
                  maxLength={TASK_LIMITS.description}
                  disabled={isDone || submitting}
                  aria-invalid={Boolean(errors.description)}
                  aria-describedby={errors.description ? 'card-task-description-error' : undefined}
                />
                <FieldErrorTip id="card-task-description-error" message={errors.description || null} />
              </span>
            </label>

            <div className="client-field client-field--span-6">
              <span className="client-field__label">Предмет взаимодействия</span>
              <span className={controlClass('dealId', ' field-error-tip__control--search')}>
                <SearchSelect<DealOption>
                  id="card-task-deal"
                  value={dealOption}
                  placeholder="Наименование сделки или клиент"
                  ariaLabel="Предмет взаимодействия"
                  getKey={(item) => item.id}
                  getLabel={(item) => item.title}
                  loadOptions={loadDealOptions}
                  disabled={isDone || submitting}
                  invalid={Boolean(errors.dealId)}
                  onSelect={setDealOption}
                />
              </span>
              {dealOption ? (
                <button type="button" className="task-card-link" onClick={() => setDealOpen(true)}>
                  Открыть сделку
                </button>
              ) : null}
            </div>

            <div className="client-field client-field--span-3">
              <span className="client-field__label">Ответственный</span>
              <span className="task-card-value">{task.responsibleFullName}</span>
            </div>

            <div className="client-field client-field--span-3">
              <span className="client-field__label">Создана</span>
              <span className="task-card-value">{formatDateTime(task.createdAt)}</span>
            </div>

            <div className="client-field client-field--span-3">
              <span className="client-field__label">Контрагент</span>
              {counterparty ? (
                <button
                  type="button"
                  className="task-card-link"
                  onClick={() => followLink(counterparty)}
                >
                  {task.counterpartyName ?? 'Открыть карточку'}
                </button>
              ) : (
                <span className="task-card-value task-card-value--muted">—</span>
              )}
            </div>

            <div className="client-field client-field--span-3">
              <span className="client-field__label">Связанное взаимодействие</span>
              {linkedInteraction ? (
                <button
                  type="button"
                  className="task-card-link"
                  onClick={() => setLinkedOpen(true)}
                >
                  Открыть взаимодействие
                </button>
              ) : (
                <span className="task-card-value task-card-value--muted">—</span>
              )}
            </div>

            {task.completedAt ? (
              <div className="client-field client-field--span-6">
                <span className="client-field__label">Выполнена</span>
                <span className="task-card-value">{formatDateTime(task.completedAt)}</span>
              </div>
            ) : null}
          </div>

          <div
            className="client-form__fields client-form__fields--main"
            role="tabpanel"
            id="task-card-panel-history"
            aria-labelledby="task-card-tab-history"
            hidden={activeTab !== 'history'}
          >
            <TaskHistoryPanel taskId={task.id} reloadKey={historyReload} />
          </div>

          {formError ? (
            <p className="client-form__error" role="alert">
              {formError}
            </p>
          ) : null}

          <div className="client-form__actions">
            {isDone ? null : (
              <>
                <button
                  type="button"
                  className="client-button client-button--primary"
                  onClick={handleSave}
                  disabled={submitting || !dirty}
                >
                  {submitting ? 'Сохранение…' : 'Сохранить'}
                </button>
                <button
                  type="button"
                  className="client-button client-button--secondary"
                  onClick={handleComplete}
                  disabled={submitting}
                >
                  Выполнить
                </button>
                <button
                  type="button"
                  className="client-button client-button--secondary"
                  onClick={handleCancel}
                  disabled={submitting}
                >
                  Отменить
                </button>
              </>
            )}
            <button
              type="button"
              className="client-button client-button--secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Закрыть
            </button>
          </div>
        </>
      ) : null}
      </dialog>

      {/* Взаимодействие открывается поверх карточки задачи: её закрытие вернёт задачу. */}
      <InteractionOverlay
        interactionId={linkedOpen && task ? task.interactionId : null}
        onClose={() => setLinkedOpen(false)}
      />

      {/* Сделка открывается поверх карточки задачи: её закрытие вернёт задачу. */}
      <DealOverlay
        dealId={dealOpen ? (dealOption?.id ?? null) : null}
        onClose={() => setDealOpen(false)}
        onChanged={onChanged}
      />
    </>
  );
}
