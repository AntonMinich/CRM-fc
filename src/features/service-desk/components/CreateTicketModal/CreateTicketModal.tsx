/**
 * Окно «Новая заявка»: три шага — направление, шаблон и описание проблемы.
 * Открывается поверх страницы «Заявки».
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import { useAuth } from '../../../auth/AuthContext';
import { fetchResponsibleUsers } from '../../../clients/api/clientsApi';
import type { ResponsibleUser } from '../../../clients/types';
import { SearchSelect } from '../../../crm/components/SearchSelect/SearchSelect';
import {
  ServiceDeskApiError,
  createServiceDeskRequest,
  fetchServiceDeskDirections,
  fetchServiceDeskRequestTypes,
} from '../../api/serviceDeskApi';
import { isServiceDeskManager } from '../../config/access';
import { DirectionIcon } from '../../config/directionIcons';
import type {
  ServiceDeskDirection,
  ServiceDeskRequest,
  ServiceDeskRequestType,
  ServiceDeskUploadFile,
} from '../../types';
import { AttachmentsField } from '../AttachmentsField/AttachmentsField';
import '../../../clients/components/ClientForm/ClientForm.css';
import './CreateTicketModal.css';

interface CreateTicketModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (ticket: ServiceDeskRequest) => void;
}

type Step = 1 | 2 | 3;

/** Порог, после которого над списком шаблонов появляется поиск. */
const TEMPLATE_SEARCH_THRESHOLD = 8;

export function CreateTicketModal({ open, onClose, onCreated }: CreateTicketModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const descriptionRef = useRef<HTMLTextAreaElement | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);
  const { user } = useAuth();
  /** Руководитель Service Desk: видит все заявки и задаёт тип запроса. */
  const isManager = isServiceDeskManager(user?.id);

  const [directions, setDirections] = useState<ServiceDeskDirection[]>([]);
  const [step, setStep] = useState<Step>(1);
  const [directionId, setDirectionId] = useState('');
  const [templateTitle, setTemplateTitle] = useState('');
  const [templateSearch, setTemplateSearch] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  /** Тип запроса (только для руководителей): пусто — «не выбран». */
  const [requestTypeId, setRequestTypeId] = useState('');
  const [requestTypes, setRequestTypes] = useState<ServiceDeskRequestType[]>([]);
  /** Инициатор: по умолчанию — создающий заявку. */
  const [initiator, setInitiator] = useState<ResponsibleUser | null>(null);
  const [files, setFiles] = useState<ServiceDeskUploadFile[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);

  const direction = directions.find((item) => item.id === directionId) ?? null;
  /** Активные шаблоны направления без системного «Иное». */
  const templates = (direction?.templates ?? []).filter((template) => !template.system);

  const hasData = title.trim() !== '' || description.trim() !== '' || files.length > 0;

  // При открытии форма заполняется заново.
  useEffect(() => {
    if (!open) return;
    setStep(1);
    setDirectionId('');
    setTemplateTitle('');
    setTemplateSearch('');
    setTitle('');
    setDescription('');
    setRequestTypeId('');
    setInitiator(user ? { id: user.id, fullName: user.fullName } : null);
    setFiles([]);
    setErrors({});
    setFormError(null);
    setSubmitting(false);
    setConfirmClose(false);
  }, [open, user]);

  // Справочник направлений: только активные, вместе с шаблонами.
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void fetchServiceDeskDirections({}, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setDirections(list);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [open]);

  // Типы запроса для поля руководителя: только активные.
  useEffect(() => {
    if (!open || !isManager) return;
    const controller = new AbortController();
    void fetchServiceDeskRequestTypes({}, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setRequestTypes(list);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [open, isManager]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const requestClose = useCallback(() => {
    if (hasData && !confirmClose) {
      setConfirmClose(true);
      return;
    }
    onClose();
  }, [confirmClose, hasData, onClose]);

  const clearError = (field: string) =>
    setErrors((previous) => {
      if (!(field in previous)) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });

  const controlClass = (field: string) =>
    `field-error-tip__control${errors[field] ? ' field-error-tip__control--invalid' : ''}`;

  /** Выбор направления: шаг 2, либо сразу шаг 3, если шаблонов нет. */
  const chooseDirection = (item: ServiceDeskDirection) => {
    const active = item.templates.filter((template) => !template.system);
    // Наименование, подставленное из шаблона, сбрасывается при смене направления.
    const fromTemplate = title.trim() !== '' && title.trim() === templateTitle.trim();
    if (item.id !== directionId && fromTemplate) {
      setTitle('');
      setTemplateTitle('');
    }
    setDirectionId(item.id);
    setTemplateSearch('');
    setErrors({});
    if (active.length === 0) {
      setTitle('');
      setStep(3);
      return;
    }
    setStep(2);
  };

  /** Выбор шаблона: название — в наименование, тип запроса — по настройке. */
  const chooseTemplate = (value: string, system: boolean, typeId: string | null = null) => {
    setTemplateTitle(system ? '' : value);
    setTitle(system ? '' : value);
    // Тип запроса предустанавливается из шаблона; если не задан — руководитель выберет сам.
    setRequestTypeId(typeId ?? '');
    setStep(3);
  };

  // Фокус на шаге 3: в описание, если наименование заполнено.
  useEffect(() => {
    if (!open || step !== 3) return;
    if (title.trim() !== '') descriptionRef.current?.focus();
    else titleRef.current?.focus();
  }, [open, step, title]);

  /** Варианты поля «Инициатор»: поиск по ФИО среди пользователей системы. */
  const loadUserOptions = useCallback(async (search: string, signal?: AbortSignal) => {
    const list = await fetchResponsibleUsers(signal);
    const query = search.trim().toLocaleLowerCase('ru');
    return query === ''
      ? list
      : list.filter((item) => item.fullName.toLocaleLowerCase('ru').includes(query));
  }, []);

  /** Создание заявки: заявка и вложения отправляются одной операцией. */
  const submit = async () => {
    const nextErrors: Record<string, string> = {};
    if (title.trim() === '') nextErrors.title = 'Укажите наименование';
    if (description.trim() === '') nextErrors.description = 'Опишите проблему';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      if (nextErrors.title) titleRef.current?.focus();
      else descriptionRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const ticket = await createServiceDeskRequest({
        directionId,
        title: title.trim(),
        description: description.trim(),
        initiatorUserId: initiator?.id ?? null,
        requestTypeId: requestTypeId === '' ? null : requestTypeId,
        files,
      });
      onCreated(ticket);
    } catch (caught) {
      if (caught instanceof ServiceDeskApiError && caught.fieldErrors) {
        setErrors(caught.fieldErrors);
      }
      const base = caught instanceof Error ? caught.message : 'Не удалось создать заявку';
      const attachmentNote =
        files.length > 0 ? ` Вложение «${files[0].fileName}» не загружено.` : '';
      setFormError(`${base}.${attachmentNote}`);
    } finally {
      setSubmitting(false);
    }
  };

  /** Шаг назад: с шага 3 — на шаг 2, а если он пропущен, на шаг 1. */
  const goBack = () => {
    if (step === 3) setStep(templates.length > 0 ? 2 : 1);
    else setStep(1);
  };

  const visibleTemplates = templates.filter((template) =>
    template.title.toLocaleLowerCase('ru').includes(templateSearch.trim().toLocaleLowerCase('ru')),
  );

  return (
    <dialog
      ref={dialogRef}
      className="client-modal sd-create"
      aria-labelledby="sd-create-title"
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
    >
      <button
        type="button"
        className="client-modal__close"
        aria-label="Закрыть"
        onClick={requestClose}
        disabled={submitting}
      >
        ×
      </button>

      <h2 className="client-modal__title" id="sd-create-title">
        Новая заявка
      </h2>

      {step === 1 ? (
        <div className="sd-create__step">
          <h3 className="sd-create__question">С чем возникла проблема?</h3>
          <div className="sd-create__tiles">
            {directions.map((item) => (
              <button
                type="button"
                className="sd-tile"
                key={item.id}
                onClick={() => chooseDirection(item)}
              >
                <span className="sd-tile__icon">
                  <DirectionIcon icon={item.icon} />
                </span>
                <span className="sd-tile__title">{item.title}</span>
                <span className="sd-tile__description">{item.description}</span>
              </button>
            ))}
          </div>
          <div className="client-form__actions">
            <button
              type="button"
              className="client-button client-button--secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Отмена
            </button>
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="sd-create__step">
          <p className="sd-create__direction">{direction?.title ?? ''}</p>
          <h3 className="sd-create__question">Что случилось?</h3>

          {templates.length > TEMPLATE_SEARCH_THRESHOLD ? (
            <input
              className="client-field__input"
              type="search"
              value={templateSearch}
              onChange={(event) => setTemplateSearch(event.target.value)}
              placeholder="Поиск по названию…"
              aria-label="Поиск по названию шаблона"
            />
          ) : null}

          <ul className="sd-create__templates">
            {visibleTemplates.map((template) => (
              <li key={template.id ?? template.title}>
                <button
                  type="button"
                  className="sd-template"
                  onClick={() => chooseTemplate(template.title, false, template.requestTypeId)}
                >
                  {template.title}
                </button>
              </li>
            ))}
            <li>
              <button
                type="button"
                className="sd-template sd-template--other"
                onClick={() => chooseTemplate('Иное', true)}
              >
                Иное
              </button>
            </li>
          </ul>

          <div className="client-form__actions">
            <button type="button" className="client-button client-button--secondary" onClick={goBack}>
              Назад
            </button>
            <button type="button" className="client-button client-button--secondary" onClick={onClose}>
              Отмена
            </button>
          </div>
        </div>
      ) : null}
      {step === 3 ? (
        <div className="sd-create__step">
          <h3 className="sd-create__question">Опишите подробнее</h3>

          {/* Направление и наименование — в одной строке. */}
          <div className="sd-create__row">
            <div className="client-field">
              <span className="client-field__label">Направление</span>
              <span className="sd-create__plate">
                <span>{direction?.title ?? ''}</span>
                <button
                  type="button"
                  className="sd-create__change"
                  onClick={() => setStep(1)}
                  aria-label="Изменить направление"
                >
                  ✎ изменить
                </button>
              </span>
            </div>

            <label className="client-field" htmlFor="sd-create-name">
              <span className="client-field__label">
                Наименование <span className="client-field__required">*</span>
              </span>
              <span className={controlClass('title')}>
                <input
                  id="sd-create-name"
                  ref={titleRef}
                  className="client-field__input"
                  value={title}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    clearError('title');
                  }}
                  maxLength={200}
                  aria-invalid={Boolean(errors.title)}
                  aria-describedby={errors.title ? 'sd-create-name-error' : undefined}
                  disabled={submitting}
                />
                <FieldErrorTip id="sd-create-name-error" message={errors.title || null} />
              </span>
            </label>
          </div>

          {/* Инициатор и (для руководителей) тип запроса — поля в одну линию. */}
          <div className="sd-create__row">
            <label className="client-field" htmlFor="sd-create-initiator">
              <span className="client-field__label">Инициатор</span>
              <SearchSelect<ResponsibleUser>
                id="sd-create-initiator"
                value={initiator}
                placeholder="Начните вводить ФИО"
                ariaLabel="Инициатор"
                getKey={(item) => item.id}
                getLabel={(item) => item.fullName}
                loadOptions={loadUserOptions}
                disabled={submitting}
                onSelect={setInitiator}
              />
            </label>

            {isManager ? (
              <label className="client-field" htmlFor="sd-create-type">
                <span className="client-field__label">Тип запроса</span>
                <select
                  id="sd-create-type"
                  className="client-field__input"
                  value={requestTypeId}
                  onChange={(event) => setRequestTypeId(event.target.value)}
                  disabled={submitting}
                >
                  <option value="">Не выбран</option>
                  {requestTypes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>

          <label className="client-field" htmlFor="sd-create-description">
            <span className="client-field__label">
              Описание проблемы <span className="client-field__required">*</span>
            </span>
            <span className={controlClass('description')}>
              <textarea
                id="sd-create-description"
                ref={descriptionRef}
                className="client-field__input client-field__textarea sd-create__textarea"
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value);
                  clearError('description');
                }}
                rows={4}
                maxLength={800}
                aria-invalid={Boolean(errors.description)}
                aria-describedby={errors.description ? 'sd-create-description-error' : undefined}
                disabled={submitting}
              />
              <FieldErrorTip
                id="sd-create-description-error"
                message={errors.description || null}
              />
            </span>
          </label>

          <div className="client-field">
            <span className="client-field__label">Вложения</span>
            <AttachmentsField files={files} onChange={setFiles} disabled={submitting} />
          </div>

          {formError ? (
            <p className="client-form__error" role="alert">
              {formError}
            </p>
          ) : null}

          {confirmClose ? (
            <p className="sd-create__confirm" role="alert">
              <span>Закрыть без сохранения?</span>
              <button
                type="button"
                className="client-button client-button--secondary"
                onClick={onClose}
              >
                Закрыть
              </button>
              <button
                type="button"
                className="client-button client-button--secondary"
                onClick={() => setConfirmClose(false)}
              >
                Отмена
              </button>
            </p>
          ) : null}

          <div className="client-form__actions">
            <button
              type="button"
              className="client-button client-button--primary"
              onClick={() => void submit()}
              disabled={submitting}
            >
              {submitting ? 'Создание…' : 'Создать'}
            </button>
            <button
              type="button"
              className="client-button client-button--secondary"
              onClick={goBack}
              disabled={submitting}
            >
              Назад
            </button>
            <button
              type="button"
              className="client-button client-button--secondary"
              onClick={requestClose}
              disabled={submitting}
            >
              Отмена
            </button>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}

