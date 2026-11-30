/**
 * Карточка сделки: наименование, клиент, менеджер и статус.
 *
 * Открывается кнопкой «Создать» на вкладке «Сделки». Сделка сохраняется в
 * выбранной CRM и появляется в столбце канбана, соответствующем статусу.
 * Клиента можно выбрать из списка или создать прямо здесь существующей формой
 * клиента. Оформление — общие классы форм CRM (ClientForm.css).
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, MouseEvent as ReactMouseEvent, SyntheticEvent } from 'react';

import { fetchClient, fetchClients, fetchResponsibleUsers } from '../../../clients/api/clientsApi';
import type { Client, LoadStatus, ResponsibleUser } from '../../../clients/types';
import { CreateClientModal } from '../../../clients/components/CreateClientModal/CreateClientModal';
import { EditClientModal } from '../../../clients/components/EditClientModal/EditClientModal';
import { formatClientName, formatClientPhone } from '../../../clients/utils/clientDisplay';
import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import { InteractionsPanel } from '../../../interactions/components/InteractionsPanel/InteractionsPanel';
import { DealHistoryPanel } from '../DealHistoryPanel/DealHistoryPanel';
import { SearchSelect } from '../SearchSelect/SearchSelect';
import { SupplierModal } from '../../../suppliers/components/SupplierModal/SupplierModal';
import { DealApiError, createDeal, updateDeal } from '../../api/dealsApi';
import { DEALS_LOSS_STATUS, dealStatuses, type DealsCrmType } from '../../config/crmType';
import {
  fetchDictionaryValues,
  type DictionaryValue,
} from '../../../dictionaries/api/dictionariesApi';
import { fetchSuppliers } from '../../../suppliers/api/suppliersApi';
import type { Supplier } from '../../../suppliers/types';
import type { Deal, DealFormErrors } from '../../types';
import {
  DEAL_FIELD_ORDER,
  DEAL_LIMITS,
  mapDealServerFieldErrors,
  normalizeDealPotentialInput,
  toDealPotential,
  toDealPotentialValue,
  validateDealForm,
} from '../../utils/validateDealForm';
import '../../../clients/components/ClientForm/ClientForm.css';
import './DealCreateModal.css';

/** Для поля «Поставщик» достаточно идентификатора и наименования. */
type SupplierOption = Pick<Supplier, 'id' | 'name'>;

interface DealCreateModalProps {
  open: boolean;
  /** Тип CRM из панели действий: в нём создаётся сделка. */
  crmType: DealsCrmType;
  /** Сделка для редактирования; null или не задано — создание новой. */
  deal?: Deal | null;
  /** Закрытие окна без сохранения. */
  onClose: () => void;
  /** Успешное создание или сохранение: окно закрывается, канбан обновляется. */
  onSaved: () => void;
}

export function DealCreateModal({
  open,
  crmType,
  deal = null,
  onClose,
  onSaved,
}: DealCreateModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);
  const potentialRef = useRef<HTMLInputElement | null>(null);
  const managerRef = useRef<HTMLSelectElement | null>(null);

  const [title, setTitle] = useState('');
  /** Потенциал в BYN: строка поля ввода. Пустое поле — значение ещё не введено. */
  const [potential, setPotential] = useState('');
  /** Выбранный клиент; null — не выбран. Поиск и список ведёт ClientSelect. */
  const [client, setClient] = useState<Client | null>(null);
  const [managerUserId, setManagerUserId] = useState('');
  const [users, setUsers] = useState<ResponsibleUser[]>([]);
  const [usersStatus, setUsersStatus] = useState<LoadStatus>('loading');
  const [status, setStatus] = useState('');
  const [comment, setComment] = useState('');
  /** Поставщик и канал необязательны; причина проигрыша — только для статуса «Проиграна». */
  const [supplier, setSupplier] = useState<SupplierOption | null>(null);
  /** Окно поставщика: null — закрыто, `{ id: null }` — создание, `{ id }` — карточка. */
  const [supplierModal, setSupplierModal] = useState<{ id: string | null } | null>(null);
  const [channelValueId, setChannelValueId] = useState('');
  const [channels, setChannels] = useState<DictionaryValue[]>([]);
  const [channelsStatus, setChannelsStatus] = useState<LoadStatus>('loading');
  const [lossReasonValueId, setLossReasonValueId] = useState('');
  const [lossReasons, setLossReasons] = useState<DictionaryValue[]>([]);
  const [lossReasonsStatus, setLossReasonsStatus] = useState<LoadStatus>('loading');
  const [errors, setErrors] = useState<DealFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  /** Вложенное окно создания клиента. */
  const [createClientOpen, setCreateClientOpen] = useState(false);
  /** Вложенная карточка клиента. */
  const [editClientId, setEditClientId] = useState<string | null>(null);
  /** Активная вкладка карточки: «Сделка», «Взаимодействия» или «История». */
  const [activeTab, setActiveTab] = useState<'main' | 'interactions' | 'history'>('main');
  /** Число просроченных взаимодействий показывается в заголовке вкладки. */
  const [overdue, setOverdue] = useState(0);

  const handleOverdueChange = useCallback((count: number) => setOverdue(count), []);

  // Статусы берутся из тех же столбцов, что и канбан, — единый источник.
  const statuses = useMemo(() => dealStatuses(crmType), [crmType]);

  const loadUsers = useCallback(async (signal?: AbortSignal) => {
    setUsersStatus('loading');
    try {
      const list = await fetchResponsibleUsers(signal);
      if (signal?.aborted) return;
      setUsers(list);
      setUsersStatus('ready');
      // Менеджер по умолчанию — пользователь, создающий сделку (первый в списке).
      setManagerUserId((previous) => (previous === '' ? (list[0]?.id ?? '') : previous));
    } catch {
      if (signal?.aborted) return;
      setUsers([]);
      setUsersStatus('error');
    }
  }, []);

  /** Варианты для поля «Клиент»: поиск по ФИО и телефону выполняет сервер. */
  const loadClientOptions = useCallback(
    async (search: string, signal?: AbortSignal): Promise<Client[]> => {
      const page = await fetchClients({ search, pageSize: 20 }, signal);
      return page.items;
    },
    [],
  );

  /** Варианты для поля «Поставщик»: поиск только по наименованию. */
  const loadSupplierOptions = useCallback(
    async (search: string, signal?: AbortSignal): Promise<SupplierOption[]> => {
      const page = await fetchSuppliers({ search, pageSize: 20 }, signal);
      return page.items.map((item) => ({ id: item.id, name: item.name }));
    },
    [],
  );

  /** Значения справочника: неактивные тоже нужны, чтобы старые сделки их не теряли. */
  const loadChannels = useCallback(async (signal?: AbortSignal) => {
    setChannelsStatus('loading');
    try {
      const list = await fetchDictionaryValues('channels', { includeInactive: true }, signal);
      if (signal?.aborted) return;
      setChannels(list);
      setChannelsStatus('ready');
    } catch {
      if (signal?.aborted) return;
      setChannels([]);
      setChannelsStatus('error');
    }
  }, []);

  const loadLossReasons = useCallback(async (signal?: AbortSignal) => {
    setLossReasonsStatus('loading');
    try {
      const list = await fetchDictionaryValues('loss_reasons', { includeInactive: true }, signal);
      if (signal?.aborted) return;
      setLossReasons(list);
      setLossReasonsStatus('ready');
    } catch {
      if (signal?.aborted) return;
      setLossReasons([]);
      setLossReasonsStatus('error');
    }
  }, []);

  // Нативный <dialog>: открытие и закрытие окна.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Открытие: создание — пустые поля; редактирование — значения сделки.
  useLayoutEffect(() => {
    if (!open) return;
    setErrors({});
    setFormError(null);
    setSubmitting(false);
    setActiveTab('main');
    setOverdue(0);

    const controller = new AbortController();
    void loadUsers(controller.signal);
    void loadChannels(controller.signal);
    void loadLossReasons(controller.signal);
    setSupplierModal(null);
    const timer = window.setTimeout(() => titleRef.current?.focus(), 0);

    if (deal) {
      setTitle(deal.title);
      setPotential(toDealPotentialValue(deal.potential));
      setComment(deal.comment ?? '');
      setStatus(deal.status);
      setManagerUserId(deal.managerUserId);
      setSupplier(
        deal.supplierId ? { id: deal.supplierId, name: deal.supplierName ?? '' } : null,
      );
      setChannelValueId(deal.channelValueId ?? '');
      setLossReasonValueId(deal.lossReasonValueId ?? '');
      // Полная карточка клиента нужна для поля номера и ссылки на карточку.
      setClient(null);
      void fetchClient(deal.clientId, controller.signal)
        .then((loaded) => {
          if (!controller.signal.aborted) setClient(loaded);
        })
        .catch(() => {
          /* клиент остаётся доступным из поиска */
        });
    } else {
      setTitle('');
      setPotential('');
      setClient(null);
      setComment('');
      setStatus(dealStatuses(crmType)[0]?.id ?? '');
      setSupplier(null);
      setChannelValueId('');
      setLossReasonValueId('');
    }

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open, deal, crmType, loadUsers, loadChannels, loadLossReasons]);

  const clearError = useCallback((field: keyof DealFormErrors) => {
    setErrors((previous) => {
      if (!(field in previous)) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
  }, []);

  const focusField = useCallback((field: keyof DealFormErrors) => {
    const ids: Partial<Record<keyof DealFormErrors, string>> = {
      potential: 'deal-potential',
      clientId: 'deal-client',
      supplierId: 'deal-supplier',
      channelValueId: 'deal-channel',
      lossReasonValueId: 'deal-loss-reason',
    };
    window.setTimeout(() => {
      const element: HTMLElement | null =
        field === 'title'
          ? titleRef.current
          : field === 'managerUserId'
            ? managerRef.current
            : document.getElementById(ids[field] ?? '');
      element?.focus();
    }, 0);
  }, []);

  /** Смена статуса: причина проигрыша нужна только для статуса «Проиграна». */
  const handleStatusChange = (next: string) => {
    setStatus(next);
    if (next !== DEALS_LOSS_STATUS) {
      setLossReasonValueId('');
      clearError('lossReasonValueId');
    }
  };

  const requestClose = useCallback(() => {
    if (submitting) return;
    onClose();
  }, [onClose, submitting]);

  const handleCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    requestClose();
  };

  /** Клик по подложке: цель — сам <dialog>, а не его содержимое. */
  const handleBackdropClick = (event: ReactMouseEvent<HTMLDialogElement>) => {
    if (event.target === dialogRef.current) requestClose();
  };

  /** Созданный из сделки клиент сразу выбирается в поле. */
  const handleClientCreated = useCallback((created: Client) => {
    setCreateClientOpen(false);
    setClient(created);
    setErrors((previous) => {
      if (!('clientId' in previous)) return previous;
      const next = { ...previous };
      delete next.clientId;
      return next;
    });
  }, []);

  /** Клиент с уже занятым телефоном: выбираем найденную запись. */
  const handleClientDuplicate = useCallback(async (id: string) => {
    setCreateClientOpen(false);
    try {
      setClient(await fetchClient(id));
    } catch {
      /* клиент остаётся доступным из поиска */
    }
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const nextErrors = validateDealForm({
      title,
      potential,
      clientId: client?.id ?? '',
      managerUserId,
      status,
      supplierId: supplier?.id ?? '',
      channelValueId,
      lossReasonValueId,
    });
    setErrors(nextErrors);
    setFormError(null);

    const firstInvalid = DEAL_FIELD_ORDER.find((field) => nextErrors[field]);
    if (firstInvalid) {
      focusField(firstInvalid);
      return;
    }

    setSubmitting(true);
    const trimmedComment = comment.trim();
    const payload = {
      title: title.trim(),
      potential: toDealPotential(potential),
      client_id: client?.id ?? '',
      manager_user_id: managerUserId,
      status,
      comment: trimmedComment === '' ? null : trimmedComment,
      supplier_id: supplier?.id ?? null,
      channel_value_id: channelValueId === '' ? null : channelValueId,
      // Причина проигрыша сохраняется только для статуса «Проиграна».
      loss_reason_value_id:
        status === DEALS_LOSS_STATUS && lossReasonValueId !== '' ? lossReasonValueId : null,
    };
    try {
      if (deal) {
        // Тип CRM не меняется: смена статуса переносит сделку в другой столбец.
        await updateDeal(deal.id, payload);
      } else {
        await createDeal({ ...payload, crm_type: crmType });
      }
      setSubmitting(false);
      onSaved();
    } catch (error) {
      setSubmitting(false);
      if (error instanceof DealApiError && error.fieldErrors) {
        const mapped = mapDealServerFieldErrors(error.fieldErrors);
        setErrors(mapped);
        const firstField = DEAL_FIELD_ORDER.find((field) => mapped[field]);
        if (firstField) focusField(firstField);
        return;
      }
      setFormError('Не удалось сохранить сделку. Попробуйте ещё раз');
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="client-modal"
      aria-labelledby="deal-create-title"
      onCancel={handleCancel}
      onClick={handleBackdropClick}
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

      <h2 className="client-modal__title" id="deal-create-title">
        Сделка
      </h2>

      <form className="client-form" onSubmit={handleSubmit} noValidate>
        <div className="client-tabs" role="tablist" aria-label="Разделы карточки сделки">
          <button
            type="button"
            role="tab"
            id="deal-tab-main"
            className={`client-tab${activeTab === 'main' ? ' client-tab--active' : ''}`}
            aria-selected={activeTab === 'main'}
            aria-controls="deal-panel-main"
            tabIndex={activeTab === 'main' ? 0 : -1}
            onClick={() => setActiveTab('main')}
          >
            Сделка
          </button>
          <button
            type="button"
            role="tab"
            id="deal-tab-interactions"
            className={`client-tab${activeTab === 'interactions' ? ' client-tab--active' : ''}`}
            aria-selected={activeTab === 'interactions'}
            aria-controls="deal-panel-interactions"
            tabIndex={activeTab === 'interactions' ? 0 : -1}
            onClick={() => setActiveTab('interactions')}
            disabled={client === null}
            title={client === null ? 'Сначала выберите клиента' : undefined}
          >
            Взаимодействия
            {overdue > 0 ? <span className="client-tab__count"> ({overdue})</span> : null}
          </button>
          <button
            type="button"
            role="tab"
            id="deal-tab-history"
            className={`client-tab${activeTab === 'history' ? ' client-tab--active' : ''}`}
            aria-selected={activeTab === 'history'}
            aria-controls="deal-panel-history"
            tabIndex={activeTab === 'history' ? 0 : -1}
            onClick={() => setActiveTab('history')}
          >
            История
          </button>
        </div>

        <div
          className="client-form__fields client-form__fields--main"
          role="tabpanel"
          id="deal-panel-main"
          aria-labelledby="deal-tab-main"
          hidden={activeTab !== 'main'}
        >
          <label className="client-field client-field--span-4" htmlFor="deal-title">
            <span className="client-field__label">
              Наименование <span className="client-field__required">*</span>
            </span>
            <input
              id="deal-title"
              className="client-field__input"
              ref={titleRef}
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                clearError('title');
              }}
              maxLength={DEAL_LIMITS.title}
              required
              aria-required="true"
              aria-invalid={Boolean(errors.title)}
              aria-describedby={errors.title ? 'deal-title-error' : undefined}
              disabled={submitting}
            />
            {errors.title ? (
              <span className="client-field__error" id="deal-title-error">
                {errors.title}
              </span>
            ) : null}
          </label>

          <label className="client-field client-field--span-2" htmlFor="deal-potential">
            <span className="client-field__label">
              Потенциал <span className="client-field__required">*</span>
            </span>
            <span className="deal-form__potential">
              <input
                id="deal-potential"
                className="client-field__input"
                ref={potentialRef}
                inputMode="decimal"
                placeholder="0"
                value={potential}
                onChange={(event) => {
                  setPotential(normalizeDealPotentialInput(event.target.value));
                  clearError('potential');
                }}
                aria-invalid={Boolean(errors.potential)}
                aria-describedby={errors.potential ? 'deal-potential-error' : undefined}
                disabled={submitting}
              />
              <span className="deal-form__potential-suffix" aria-hidden="true">
                BYN
              </span>
            </span>
            {errors.potential ? (
              <span className="client-field__error" id="deal-potential-error">
                {errors.potential}
              </span>
            ) : null}
          </label>

          <div className="client-field--span-6 deal-form__client-row">
            <div className="client-field deal-form__client-cell">
              <label className="client-field__label" htmlFor="deal-client">
                Клиент <span className="client-field__required">*</span>
              </label>
              <SearchSelect<Client>
                id="deal-client"
                value={client}
                placeholder="Фамилия или телефон"
                ariaLabel="Клиент"
                getKey={(item) => item.id}
                getLabel={formatClientName}
                getSecondary={formatClientPhone}
                loadOptions={loadClientOptions}
                disabled={submitting}
                onSelect={(selected) => {
                  setClient(selected);
                  clearError('clientId');
                }}
                onOpenCard={(item) => setEditClientId(item.id)}
                openCardTitle="Открыть карточку клиента"
              />
              {errors.clientId ? (
                <span className="client-field__error" id="deal-client-error">
                  {errors.clientId}
                </span>
              ) : null}
            </div>

            <div className="client-field deal-form__new-client-cell">
              <span className="client-field__label" aria-hidden="true">
                &nbsp;
              </span>
              <button
                type="button"
                className="client-button client-button--secondary deal-form__new-client"
                onClick={() => setCreateClientOpen(true)}
                disabled={submitting}
                title="Создать клиента"
                aria-label="Создать клиента"
              >
                <svg
                  viewBox="0 0 16 16"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path d="M8 3.25v9.5" />
                  <path d="M3.25 8h9.5" />
                </svg>
              </button>
            </div>

            <div className="client-field deal-form__phone-cell">
              <label className="client-field__label" htmlFor="deal-client-phone">
                Контактный номер
              </label>
              <input
                id="deal-client-phone"
                className="client-field__input deal-form__readonly"
                value={client ? formatClientPhone(client) : ''}
                readOnly
                tabIndex={-1}
                aria-readonly="true"
              />
            </div>
          </div>

          <div className="client-field client-field--span-3">
            <label className="client-field__label" htmlFor="deal-supplier">
              Поставщик
            </label>
            <div className="deal-form__supplier-row">
              <SearchSelect<SupplierOption>
                id="deal-supplier"
                value={supplier}
                placeholder="Наименование поставщика"
                ariaLabel="Поставщик"
                getKey={(item) => item.id}
                getLabel={(item) => item.name}
                loadOptions={loadSupplierOptions}
                disabled={submitting}
                onSelect={(selected) => {
                  setSupplier(selected);
                  clearError('supplierId');
                }}
                onOpenCard={(item) => setSupplierModal({ id: item.id })}
                openCardTitle="Открыть карточку поставщика"
              />
              <button
                type="button"
                className="client-button client-button--secondary deal-form__new-supplier"
                onClick={() => setSupplierModal({ id: null })}
                disabled={submitting}
                title="Создать поставщика"
                aria-label="Создать поставщика"
              >
                <svg
                  viewBox="0 0 16 16"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path d="M8 3.25v9.5" />
                  <path d="M3.25 8h9.5" />
                </svg>
              </button>
            </div>
            {errors.supplierId ? (
              <span className="client-field__error" id="deal-supplier-error">
                {errors.supplierId}
              </span>
            ) : null}
          </div>

          <label className="client-field client-field--span-3" htmlFor="deal-channel">
            <span className="client-field__label">Канал</span>
            <select
              id="deal-channel"
              className="client-field__input"
              value={channelValueId}
              onChange={(event) => {
                setChannelValueId(event.target.value);
                clearError('channelValueId');
              }}
              disabled={submitting || channelsStatus !== 'ready'}
            >
              <option value="">Не выбран</option>
              {channels.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.isActive ? item.value : `${item.value} (не активен)`}
                </option>
              ))}
            </select>
            {channelsStatus === 'error' ? (
              <span className="client-field__error" role="alert">
                Не удалось загрузить список каналов
                <button
                  type="button"
                  className="client-field__retry"
                  onClick={() => void loadChannels()}
                >
                  Повторить
                </button>
              </span>
            ) : null}
            {errors.channelValueId ? (
              <span className="client-field__error" id="deal-channel-error">
                {errors.channelValueId}
              </span>
            ) : null}
          </label>

          <label className="client-field client-field--span-3" htmlFor="deal-manager">
            <span className="client-field__label">
              Менеджер <span className="client-field__required">*</span>
            </span>
            <select
              id="deal-manager"
              className="client-field__input"
              ref={managerRef}
              value={managerUserId}
              onChange={(event) => {
                setManagerUserId(event.target.value);
                clearError('managerUserId');
              }}
              disabled={submitting || usersStatus !== 'ready'}
              required
              aria-required="true"
              aria-invalid={Boolean(errors.managerUserId)}
              aria-describedby={errors.managerUserId ? 'deal-manager-error' : undefined}
            >
              {usersStatus === 'loading' ? <option value="">Загрузка…</option> : null}
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.fullName}
                </option>
              ))}
            </select>
            {usersStatus === 'error' ? (
              <span className="client-field__error" role="alert">
                Не удалось загрузить список менеджеров
                <button
                  type="button"
                  className="client-field__retry"
                  onClick={() => void loadUsers()}
                >
                  Повторить
                </button>
              </span>
            ) : null}
            {errors.managerUserId ? (
              <span className="client-field__error" id="deal-manager-error">
                {errors.managerUserId}
              </span>
            ) : null}
          </label>

          <label className="client-field client-field--span-3" htmlFor="deal-status">
            <span className="client-field__label">Статус</span>
            <select
              id="deal-status"
              className="client-field__input"
              value={status}
              onChange={(event) => handleStatusChange(event.target.value)}
              disabled={submitting}
            >
              {statuses.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>

          {status === DEALS_LOSS_STATUS ? (
            <label className="client-field client-field--span-3" htmlFor="deal-loss-reason">
              <span className="client-field__label">
                Причина проигрыша <span className="client-field__required">*</span>
              </span>
              <select
                id="deal-loss-reason"
                className="client-field__input"
                value={lossReasonValueId}
                onChange={(event) => {
                  setLossReasonValueId(event.target.value);
                  clearError('lossReasonValueId');
                }}
                disabled={submitting || lossReasonsStatus !== 'ready'}
                required
                aria-required="true"
                aria-invalid={Boolean(errors.lossReasonValueId)}
                aria-describedby={errors.lossReasonValueId ? 'deal-loss-reason-error' : undefined}
              >
                <option value="">Выберите причину</option>
                {lossReasons.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.isActive ? item.value : `${item.value} (не активен)`}
                  </option>
                ))}
              </select>
              {lossReasonsStatus === 'error' ? (
                <span className="client-field__error" role="alert">
                  Не удалось загрузить причины проигрыша
                  <button
                    type="button"
                    className="client-field__retry"
                    onClick={() => void loadLossReasons()}
                  >
                    Повторить
                  </button>
                </span>
              ) : null}
              {errors.lossReasonValueId ? (
                <span className="client-field__error" id="deal-loss-reason-error">
                  {errors.lossReasonValueId}
                </span>
              ) : null}
            </label>
          ) : null}

          <label className="client-field client-field--span-6" htmlFor="deal-comment">
            <span className="client-field__label">Комментарий</span>
            <textarea
              id="deal-comment"
              className="client-field__input client-field__textarea client-field__textarea--compact"
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              rows={3}
              maxLength={DEAL_LIMITS.comment}
              disabled={submitting}
            />
            <span className="client-field__counter">
              {comment.length} / {DEAL_LIMITS.comment}
            </span>
          </label>

          {deal ? (
            <label className="client-field client-field--span-3" htmlFor="deal-created">
              <span className="client-field__label">Дата и время создания</span>
              <input
                id="deal-created"
                className="client-field__input deal-form__readonly"
                value={formatDateTime(deal.createdAt)}
                readOnly
                tabIndex={-1}
                aria-readonly="true"
              />
            </label>
          ) : null}
          {formError ? (
            <p className="client-form__error client-field--span-6" role="alert">
              {formError}
            </p>
          ) : null}

          <div className="client-form__actions client-field--span-6">
            <button
              type="button"
              className="client-button client-button--secondary"
              onClick={requestClose}
              disabled={submitting}
            >
              Отмена
            </button>
            <button
              type="submit"
              className="client-button client-button--primary"
              disabled={submitting}
            >
              {submitting ? 'Сохранение…' : deal ? 'Сохранить' : 'Сохранить сделку'}
            </button>
          </div>
        </div>

        <div
          className="client-form__fields client-form__fields--interactions"
          role="tabpanel"
          id="deal-panel-interactions"
          aria-labelledby="deal-tab-interactions"
          hidden={activeTab !== 'interactions'}
        >
          <InteractionsPanel
            owner="client"
            ownerId={client?.id ?? null}
            overdue={overdue}
            onOverdueChange={handleOverdueChange}
            entry={null}
            deal={
              deal
                ? { id: deal.id, title: deal.title, clientFullName: deal.clientFullName }
                : null
            }
          />
        </div>

        <div
          className="client-form__fields client-form__fields--history"
          role="tabpanel"
          id="deal-panel-history"
          aria-labelledby="deal-tab-history"
          hidden={activeTab !== 'history'}
        >
          <DealHistoryPanel dealId={deal?.id ?? null} />
        </div>
      </form>

      <CreateClientModal
        open={createClientOpen}
        onClose={() => setCreateClientOpen(false)}
        onCreated={handleClientCreated}
        onOpenDuplicate={(id) => void handleClientDuplicate(id)}
      />

      {/* Окно поставщика: создание и полная карточка — существующая форма. */}
      {supplierModal !== null ? (
        <SupplierModal
          supplierId={supplierModal.id}
          initialWarning={null}
          onDismissWarning={() => undefined}
          onClose={() => setSupplierModal(null)}
          onCreated={(created) => {
            setSupplierModal(null);
            setSupplier({ id: created.id, name: created.name });
            clearError('supplierId');
          }}
          onSaved={(saved) => {
            setSupplierModal(null);
            setSupplier({ id: saved.id, name: saved.name });
          }}
          onSavedWithWarning={(saved) => {
            setSupplier({ id: saved.id, name: saved.name });
          }}
          onNotFound={() => setSupplierModal(null)}
          onOpenDuplicate={(id) => setSupplierModal({ id })}
          onOpenSupplierContacts={(id) => setSupplierModal({ id })}
          entry={null}
        />
      ) : null}

      {editClientId !== null ? (
        <EditClientModal
          key={editClientId}
          clientId={editClientId}
          onClose={() => setEditClientId(null)}
          onSaved={(saved) => {
            setClient(saved);
            setEditClientId(null);
          }}
          onNotFound={() => setEditClientId(null)}
          onOpenDuplicate={(id) => setEditClientId(id)}
        />
      ) : null}
    </dialog>
  );
}

