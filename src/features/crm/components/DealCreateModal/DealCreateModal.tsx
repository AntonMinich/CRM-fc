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
import { Link } from 'react-router-dom';

import { fetchClient, fetchClients, fetchResponsibleUsers } from '../../../clients/api/clientsApi';
import type { Client, LoadStatus, ResponsibleUser } from '../../../clients/types';
import { useAuth } from '../../../auth/AuthContext';
import { CreateClientModal } from '../../../clients/components/CreateClientModal/CreateClientModal';
import { EditClientModal } from '../../../clients/components/EditClientModal/EditClientModal';
import { formatClientName, formatClientPhone } from '../../../clients/utils/clientDisplay';
import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import { InteractionsPanel } from '../../../interactions/components/InteractionsPanel/InteractionsPanel';
import { DealHistoryPanel } from '../DealHistoryPanel/DealHistoryPanel';
import { CommitteeVotesList } from '../../../committees/components/CommitteeCardModal/CommitteeVotesList';
import { fetchDealCommittees, restartDealCommittee } from '../../../committees/api/committeesApi';
import {
  committeeStatusTone,
  formatCommitteeMoment,
} from '../../../committees/utils/committeeDisplay';
import type { DealCommittee } from '../../../committees/types';
import {
  DealSchedulePanel,
  type DealSchedulesStatus,
} from '../DealSchedulePanel/DealSchedulePanel';
import {
  DealDocumentsPanel,
  type DealDocumentsStatus,
} from '../DealDocumentsPanel/DealDocumentsPanel';
import { SearchSelect } from '../SearchSelect/SearchSelect';
import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import { SupplierModal } from '../../../suppliers/components/SupplierModal/SupplierModal';
import {
  DealApiError,
  createDeal,
  createDealSchedule,
  fetchDealDocuments,
  fetchDealSchedules,
  setActiveDealSchedule,
  updateDeal,
} from '../../api/dealsApi';
import {
  DEALS_LOSS_STATUS,
  dealCommitteeStageId,
  dealLeaseItemRequired,
  dealScheduleAvailable,
  dealScheduleCostEditable,
  dealStatuses,
  type DealsCrmType,
} from '../../config/crmType';
import {
  fetchDictionaryValues,
  type DictionaryValue,
} from '../../../dictionaries/api/dictionariesApi';
import {
  fetchVehicleMarks,
  fetchVehicleModels,
  type VehicleMark,
  type VehicleModel,
} from '../../../dictionaries/api/vehicleMarksApi';
import { fetchSuppliers } from '../../../suppliers/api/suppliersApi';
import type { Supplier } from '../../../suppliers/types';
import type {
  Deal,
  DealDocument,
  DealFormErrors,
  DealFormValues,
  DealLeaseContractResult,
  DealSchedule,
  DealScheduleFormValues,
  DealVatMode,
} from '../../types';
import {
  DEAL_FIELD_ORDER,
  DEAL_LIMITS,
  mapDealServerFieldErrors,
  normalizeDealPotentialInput,
  toDealPotential,
  toDealPotentialValue,
  validateDealForm,
} from '../../utils/validateDealForm';
import {
  DEAL_SCHEDULE_FIELDS,
  dealScheduleFingerprint,
  toDealScheduleFormValues,
  toDealSchedulePayload,
  validateDealScheduleForm,
} from '../../utils/validateDealScheduleForm';
import {
  toLeaseItemMileage,
  toLeaseItemNumberValue,
  toLeaseItemYear,
} from '../../utils/validateDealLeaseItemForm';
import '../../../clients/components/ClientForm/ClientForm.css';
import './DealCreateModal.css';

/** Для поля «Поставщик» достаточно идентификатора и наименования. */
type SupplierOption = Pick<Supplier, 'id' | 'name'>;

/** Поля вкладки «Предмет лизинга»: перевод фокуса открывает её. */
const LEASE_ITEM_FIELDS: readonly (keyof DealFormErrors)[] = [
  'leaseItemMarkId',
  'leaseItemModelId',
  'leaseItemYear',
  'leaseItemMileage',
];

interface DealCreateModalProps {
  open: boolean;
  /** Тип CRM из панели действий: в нём создаётся сделка. */
  crmType: DealsCrmType;
  /** Сделка для редактирования; null или не задано — создание новой. */
  deal?: Deal | null;
  /** Вкладка, которая открывается при показе карточки (этап с графиком). */
  initialTab?: 'main' | 'schedule' | 'leaseItem';
  /** Закрытие окна без сохранения. */
  onClose: () => void;
  /** Успешное создание или сохранение: окно закрывается, канбан обновляется.
   *  Передаётся итог формирования договора при переходе на «Подготовку документов». */
  onSaved: (contract?: DealLeaseContractResult | null) => void;
  /** Сформирован или сменён действующий график: канбан перечитывается. */
  onScheduleChanged: () => void;
}

export function DealCreateModal({
  open,
  crmType,
  deal = null,
  initialTab = 'main',
  onClose,
  onSaved,
  onScheduleChanged,
}: DealCreateModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);
  const potentialRef = useRef<HTMLInputElement | null>(null);
  const managerRef = useRef<HTMLSelectElement | null>(null);
  /** Текущий пользователь: подставляется ответственным по умолчанию при создании. */
  const { user } = useAuth();
  const currentUserIdRef = useRef(user?.id ?? '');
  currentUserIdRef.current = user?.id ?? '';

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
  /** Активная вкладка карточки: «Сделка», «Предмет лизинга», «График», «Комитет», «Документы», «Взаимодействия», «История». */
  const [activeTab, setActiveTab] = useState<
    | 'main'
    | 'leaseItem'
    | 'interactions'
    | 'history'
    | 'schedule'
    | 'documents'
    | 'committee'
  >('main');
  /** Число просроченных взаимодействий показывается в заголовке вкладки. */
  const [overdue, setOverdue] = useState(0);
  /** Поля вкладки «График»: строки полей ввода. */
  const [leaseValue, setLeaseValue] = useState('');
  const [leaseTerm, setLeaseTerm] = useState('');
  const [leaseRate, setLeaseRate] = useState('');
  const [advance, setAdvance] = useState('');
  const [advanceDate, setAdvanceDate] = useState('');
  const [vatMode, setVatMode] = useState<DealVatMode>('none');
  /** Поля вкладки «Предмет лизинга»: ссылки на справочник и строки полей ввода. */
  const [leaseMark, setLeaseMark] = useState<VehicleMark | null>(null);
  const [leaseModel, setLeaseModel] = useState<VehicleModel | null>(null);
  const [leaseYear, setLeaseYear] = useState('');
  const [leaseMileage, setLeaseMileage] = useState('');
  /** Предмет лизинга неизвестен: поля марки, модели, года и пробега скрыты. */
  const [leaseItemUnknown, setLeaseItemUnknown] = useState(false);
  /** Сохранённая сделка: после сохранения вкладки «График» окно не закрывается. */
  const [savedDealId, setSavedDealId] = useState<string | null>(null);
  /** Отпечаток сохранённых значений вкладки: формирование только по ним. */
  const [savedSchedule, setSavedSchedule] = useState('');
  const [scheduleBusy, setScheduleBusy] = useState(false);
  const [scheduleNotice, setScheduleNotice] = useState<string | null>(null);
  /** Сформированные графики сделки: снимки параметров. */
  const [schedules, setSchedules] = useState<DealSchedule[]>([]);
  const [schedulesStatus, setSchedulesStatus] = useState<DealSchedulesStatus>('loading');
  const [schedulesReload, setSchedulesReload] = useState(0);
  const [scheduleCreating, setScheduleCreating] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  /** Документы сделки: сформированные системой файлы. */
  const [documents, setDocuments] = useState<DealDocument[]>([]);
  const [documentsStatus, setDocumentsStatus] = useState<DealDocumentsStatus>('loading');
  const [documentsReload, setDocumentsReload] = useState(0);
  /** Сообщение о формировании договора при переходе на «Подготовку документов». */
  const [contractNotice, setContractNotice] = useState<string | null>(null);
  /** Обновление журнала: смена значения перечитывает историю сделки. */
  const [historyReload, setHistoryReload] = useState(0);
  /** Комитеты сделки: вкладка «Комитет» появляется после первого решения. */
  const [dealCommittees, setDealCommittees] = useState<DealCommittee[]>([]);
  const [committeesStatus, setCommitteesStatus] = useState<LoadStatus>('loading');
  const [selectedCommitteeId, setSelectedCommitteeId] = useState<string | null>(null);
  const [committeesReload, setCommitteesReload] = useState(0);

  const handleOverdueChange = useCallback((count: number) => setOverdue(count), []);

  /** Статусы берутся из тех же столбцов, что и канбан, — единый источник. */
  const statuses = useMemo(() => dealStatuses(crmType), [crmType]);

  /** Значения полей вкладки «График». */
  const scheduleValues = useMemo<DealScheduleFormValues>(
    () => ({ leaseValue, leaseTerm, leaseRate, advance, advanceDate, vatMode }),
    [leaseValue, leaseTerm, leaseRate, advance, advanceDate, vatMode],
  );

  /** Смена значения поля вкладки «График». */
  const setScheduleValue = useCallback(
    (field: keyof DealScheduleFormValues, value: string) => {
      if (field === 'leaseValue') {
        // Стоимость правится вручную: автоподстановка «Потенциала» прекращается.
        costTouchedRef.current = true;
        setLeaseValue(value);
      } else if (field === 'leaseTerm') setLeaseTerm(value);
      else if (field === 'leaseRate') setLeaseRate(value);
      else if (field === 'advance') setAdvance(value);
      else if (field === 'advanceDate') setAdvanceDate(value);
      else setVatMode(value as DealVatMode);
    },
    [],
  );

  /** Вкладка «График» доступна с этапа «Коммерческое предложение» и позже. */
  const scheduleAvailable = dealScheduleAvailable(crmType, status);

  /** Стоимость предмета лизинга: правится на КП и при пересмотре комитета. */
  const scheduleCostEditable = dealScheduleCostEditable(crmType, status);

  /** Предмет лизинга обязателен с этапа КП и позже, кроме «Проиграна». */
  const leaseItemRequired = dealLeaseItemRequired(crmType, status);

  /** Вкладка «Комитет»: появляется, когда по сделке принято решение комитета. */
  const hasCommitteeDecision = dealCommittees.some(
    (committee) => committee.status !== 'pending',
  );

  /** Последний комитет сделки: список приходит от новых к старым. */
  const lastCommittee = dealCommittees[0] ?? null;
  /** Сделка стоит на этапе «Комитет». */
  const onCommitteeStage = dealCommitteeStageId(crmType) === status;
  /**
   * Комитет рассматривает сделку: изменения запрещены, карточка открыта только
   * для просмотра. Исключение на сервере — перевод в «Проиграна».
   */
  const committeeOnReview = onCommitteeStage && lastCommittee?.status === 'pending';
  /**
   * Комитет одобрил сделку, но перехода на «Подготовку документов» не было
   * (например, предмет лизинга не заполнен): карточка показывает жёлтую плашку
   * и кнопку «Перезапустить комитет».
   */
  const committeeApproved =
    onCommitteeStage &&
    (lastCommittee?.status === 'approved' || lastCommittee?.status === 'approved_with_conditions');
  /** Поля карточки недоступны, пока комитет не принял решение. */
  const locked = committeeOnReview;
  /**
   * Статус заблокирован, пока комитет на рассмотрении и пока одобренная сделка
   * ждёт перезапуска комитета: этап меняется только решением комитета.
   */
  const statusLocked = locked || committeeApproved;
  const [restarting, setRestarting] = useState(false);
  /** Диалог перезапуска: показывается, когда предмет лизинга не заполнен. */
  const [restartPrompt, setRestartPrompt] = useState(false);
  /**
   * Заполнен ли предмет лизинга сделки: нужны марка, модель, год и пробег.
   * Отметка «Предмет лизинга неизвестен» заполненным не считается.
   */
  const leaseItemFilled =
    deal !== null &&
    deal.leaseItemMarkId !== null &&
    deal.leaseItemModelId !== null &&
    deal.leaseItemYear !== null &&
    deal.leaseItemMileage !== null;

  /**
   * Перезапуск комитета: новое рассмотрение по свежему снимку сделки. Нужен,
   * когда одобренная сделка не перешла на «Подготовку документов».
   */
  const handleRestartCommittee = async () => {
    if (savedDealId === null || restarting) return;
    setRestarting(true);
    setFormError(null);
    try {
      await restartDealCommittee(savedDealId);
      setCommitteesReload((token) => token + 1);
      onScheduleChanged();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Не удалось перезапустить комитет');
    } finally {
      setRestarting(false);
    }
  };

  /**
   * Нажатие «Перезапустить комитет»: без заполненного предмета лизинга сначала
   * показывается предупреждение с выбором — заполнить предмет или отправить
   * сделку на новое рассмотрение без него.
   */
  const requestRestartCommittee = () => {
    if (leaseItemFilled) {
      void handleRestartCommittee();
      return;
    }
    setRestartPrompt(true);
  };

  /** Выбранный комитет: показывается его информация о голосовавших. */
  const selectedCommittee =
    dealCommittees.find((committee) => committee.id === selectedCommitteeId) ?? null;

  /** Модель принадлежит выбранной марке: проверка перед сохранением. */
  const modelBelongsToMark = useCallback(
    (modelId: string, markId: string) =>
      leaseModel !== null && leaseModel.id === modelId && leaseModel.markId === markId,
    [leaseModel],
  );

  /** Стоимость правилась вручную: подстановка «Потенциала» больше не нужна. */
  const costTouchedRef = useRef(false);

  // Стоимость нового графика предзаполняется значением «Потенциал», пока её не
  // правили вручную: очистить поле и ввести своё значение можно в любой момент.
  useEffect(() => {
    if (!open || !scheduleCostEditable || costTouchedRef.current) return;
    if (leaseValue.trim() !== '' || potential.trim() === '') return;
    setLeaseValue(potential);
  }, [open, scheduleCostEditable, leaseValue, potential]);

  const loadUsers = useCallback(async (signal?: AbortSignal) => {
    setUsersStatus('loading');
    try {
      const list = await fetchResponsibleUsers(signal);
      if (signal?.aborted) return;
      setUsers(list);
      setUsersStatus('ready');
      // Ответственный (менеджер) по умолчанию — текущий пользователь; если его
      // нет в справочнике, подставляется первый пользователь списка.
      const preferred = currentUserIdRef.current;
      const fallback = list.some((item) => item.id === preferred)
        ? preferred
        : (list[0]?.id ?? '');
      setManagerUserId((previous) => (previous === '' ? fallback : previous));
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

  /** Варианты для поля «Марка»: справочник марок с поиском. */
  const loadMarkOptions = useCallback(
    async (search: string, signal?: AbortSignal): Promise<VehicleMark[]> =>
      fetchVehicleMarks(search, signal),
    [],
  );

  /** Варианты для поля «Модель»: только модели выбранной марки. */
  const loadModelOptions = useCallback(
    async (search: string, signal?: AbortSignal): Promise<VehicleModel[]> =>
      leaseMark === null ? [] : fetchVehicleModels(leaseMark.id, search, signal),
    [leaseMark],
  );

  // Нативный <dialog>: открытие и закрытие окна.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  /**
   * Значения вкладки «График» из сделки: незаполненные поля остаются пустыми,
   * а отпечаток сохранённых значений нужен формированию графика. Стоимость
   * нового графика предзаполняется значением «Потенциал».
   */
  const applySchedule = useCallback((source: Deal | null, potentialText: string) => {
    const values = toDealScheduleFormValues(source, potentialText);
    setLeaseValue(values.leaseValue);
    setLeaseTerm(values.leaseTerm);
    setLeaseRate(values.leaseRate);
    setAdvance(values.advance);
    setAdvanceDate(values.advanceDate);
    setVatMode(values.vatMode);
    setSavedDealId(source?.id ?? null);
    setSavedSchedule(dealScheduleFingerprint(values));
    setScheduleNotice(null);
    setScheduleError(null);
    setScheduleBusy(false);
  }, []);

  // Открытие: создание — пустые поля; редактирование — значения сделки.
  useLayoutEffect(() => {
    if (!open) return;
    setErrors({});
    setFormError(null);
    setSubmitting(false);
    setContractNotice(null);
    // Вкладка открытия: перенос на этап с графиком показывает сразу «График».
    setActiveTab(initialTab);
    setOverdue(0);
    // Стоимость графика ещё не правилась: подставляем «Потенциал».
    costTouchedRef.current = false;
    applySchedule(deal, deal ? toDealPotentialValue(deal.potential) : '');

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
      // Предмет лизинга: ссылки на справочник и числовые поля.
      setLeaseMark(
        deal.leaseItemMarkId
          ? { id: deal.leaseItemMarkId, name: deal.leaseItemMarkName ?? '' }
          : null,
      );
      setLeaseModel(
        deal.leaseItemModelId
          ? {
              id: deal.leaseItemModelId,
              name: deal.leaseItemModelName ?? '',
              markId: deal.leaseItemMarkId ?? '',
            }
          : null,
      );
      setLeaseYear(toLeaseItemNumberValue(deal.leaseItemYear));
      setLeaseMileage(toLeaseItemNumberValue(deal.leaseItemMileage));
      setLeaseItemUnknown(deal.leaseItemUnknown);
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
      setLeaseMark(null);
      setLeaseModel(null);
      setLeaseYear('');
      setLeaseMileage('');
      setLeaseItemUnknown(false);
    }

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open, deal, crmType, initialTab, loadUsers, loadChannels, loadLossReasons, applySchedule]);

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
      status: 'deal-status',
      supplierId: 'deal-supplier',
      channelValueId: 'deal-channel',
      lossReasonValueId: 'deal-loss-reason',
      leaseValue: 'deal-lease-value',
      leaseTerm: 'deal-lease-term',
      leaseRate: 'deal-lease-rate',
      advance: 'deal-advance',
      advanceDate: 'deal-advance-date',
      vatMode: 'deal-vat-mode',
      leaseItemMarkId: 'deal-lease-mark',
      leaseItemModelId: 'deal-lease-model',
      leaseItemYear: 'deal-lease-year',
      leaseItemMileage: 'deal-lease-mileage',
    };
    // Ошибка поля вкладки «График»: сначала открываем саму вкладку.
    if (DEAL_SCHEDULE_FIELDS.includes(field)) setActiveTab('schedule');
    // Ошибка поля вкладки «Предмет лизинга»: открываем её.
    if (LEASE_ITEM_FIELDS.includes(field)) setActiveTab('leaseItem');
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

  /** Обёртка поля со значком ошибки: значок показывается только при ошибке. */
  const controlClass = (field: keyof DealFormErrors, modifier = '') =>
    `field-error-tip__control${modifier}${
      errors[field] ? ' field-error-tip__control--invalid' : ''
    }`;

  /** Смена статуса: причина проигрыша нужна только для статуса «Проиграна». */
  const handleStatusChange = (next: string) => {
    setStatus(next);
    // Ошибка сервера о статусе (этап «Комитет» без графика) снимается правкой.
    clearError('status');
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

  /**
   * Клик по подложке закрывает карточку только если и нажатие, и отпускание
   * мыши пришлись на саму подложку: выделение текста мышью за пределами окна
   * карточку не закрывает.
   */
  const backdropPressedRef = useRef(false);

  const handleBackdropMouseDown = (event: ReactMouseEvent<HTMLDialogElement>) => {
    backdropPressedRef.current = event.target === dialogRef.current;
  };

  const handleBackdropClick = (event: ReactMouseEvent<HTMLDialogElement>) => {
    const onBackdrop = event.target === dialogRef.current && backdropPressedRef.current;
    backdropPressedRef.current = false;
    if (onBackdrop) requestClose();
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

  /** Значения формы: поля карточки и поля вкладки «График». */
  const formValues = useMemo<DealFormValues>(
    () => ({
      title,
      potential,
      clientId: client?.id ?? '',
      managerUserId,
      status,
      supplierId: supplier?.id ?? '',
      channelValueId,
      lossReasonValueId,
      ...scheduleValues,
      leaseItemMarkId: leaseMark?.id ?? '',
      leaseItemModelId: leaseModel?.id ?? '',
      leaseItemYear: leaseYear,
      leaseItemMileage: leaseMileage,
      leaseItemUnknown,
    }),
    [
      title,
      potential,
      client,
      managerUserId,
      status,
      supplier,
      channelValueId,
      lossReasonValueId,
      scheduleValues,
      leaseMark,
      leaseModel,
      leaseYear,
      leaseMileage,
      leaseItemUnknown,
    ],
  );

  /** Тело запроса: поля карточки и параметры лизинга. */
  const buildDealPayload = () => ({
    title: title.trim(),
    potential: toDealPotential(potential),
    client_id: client?.id ?? '',
    manager_user_id: managerUserId,
    status,
    comment: comment.trim() === '' ? null : comment.trim(),
    supplier_id: supplier?.id ?? null,
    channel_value_id: channelValueId === '' ? null : channelValueId,
    // Причина проигрыша сохраняется только для статуса «Проиграна».
    loss_reason_value_id:
      status === DEALS_LOSS_STATUS && lossReasonValueId !== '' ? lossReasonValueId : null,
    ...toDealSchedulePayload(scheduleValues),
    // Предмет лизинга: ссылки на справочник, год выпуска и пробег.
    // При отметке «неизвестен» поля не заполняются.
    lease_item_mark_id: leaseItemUnknown ? null : (leaseMark?.id ?? null),
    lease_item_model_id: leaseItemUnknown ? null : (leaseModel?.id ?? null),
    lease_item_year: leaseItemUnknown ? null : toLeaseItemYear(leaseYear),
    lease_item_mileage: leaseItemUnknown ? null : toLeaseItemMileage(leaseMileage),
    lease_item_unknown: leaseItemUnknown,
  });

  /**
   * Сохранение сделки: создание или обновление. После сохранения запоминаются
   * идентификатор сделки и значения вкладки «График» — по ним формируется PDF.
   */
  /** Итог формирования договора: сообщение пользователю и перечитывание списка. */
  const applyContractResult = (contract: DealLeaseContractResult | null) => {
    if (!contract) return;
    setContractNotice(
      contract.created
        ? 'Договор лизинга сформирован'
        : 'Договор не сформирован: нет действующего графика',
    );
    if (contract.created) setDocumentsReload((token) => token + 1);
  };

  const saveDeal = async (): Promise<{
    deal: Deal;
    contract: DealLeaseContractResult | null;
  }> => {
    const payload = buildDealPayload();
    // Тип CRM не меняется: смена статуса переносит сделку в другой столбец.
    const id = deal?.id ?? savedDealId;
    let saved: Deal;
    let contract: DealLeaseContractResult | null = null;
    if (id) {
      const result = await updateDeal(id, payload);
      saved = result.deal;
      contract = result.contract;
    } else {
      saved = await createDeal({ ...payload, crm_type: crmType });
    }
    applyContractResult(contract);
    setSavedDealId(saved.id);
    setSavedSchedule(
      dealScheduleFingerprint(toDealScheduleFormValues(saved, toDealPotentialValue(saved.potential))),
    );
    // Журнал сделки перечитывается: в нём появилась запись об изменении.
    setHistoryReload((token) => token + 1);
    return { deal: saved, contract };
  };

  /** Ошибки ответа сервера в форме: фокус на первом некорректном поле. */
  const applyServerFieldErrors = (error: DealApiError): boolean => {
    if (!error.fieldErrors) return false;
    const mapped = mapDealServerFieldErrors(error.fieldErrors);
    setErrors(mapped);
    const firstField = DEAL_FIELD_ORDER.find((field) => mapped[field]);
    if (firstField) focusField(firstField);
    return true;
  };

  /** Сохранение вкладки «График»: окно остаётся открытым для формирования. */
  const handleScheduleSave = async () => {
    if (scheduleBusy) return;
    setScheduleNotice(null);
    setScheduleError(null);
    setFormError(null);

    const nextErrors = validateDealForm(formValues, {
      scheduleRequired: true,
      leaseItemRequired,
      leaseItemUnknown,
      modelBelongsToMark,
    });
    setErrors(nextErrors);
    const firstInvalid = DEAL_FIELD_ORDER.find((field) => nextErrors[field]);
    if (firstInvalid) {
      focusField(firstInvalid);
      return;
    }

    setScheduleBusy(true);
    try {
      const { deal: saved } = await saveDeal();
      setScheduleNotice('Параметры лизинга сохранены');
      // Созданная сделка должна появиться на канбане: окно закрывается.
      if (!deal) {
        setScheduleBusy(false);
        onSaved();
        return saved;
      }
      return saved;
    } catch (error) {
      if (!(error instanceof DealApiError) || !applyServerFieldErrors(error)) {
        setFormError('Не удалось сохранить сделку. Попробуйте ещё раз');
      }
      return null;
    } finally {
      setScheduleBusy(false);
    }
  };

  // Список сформированных графиков: перечитывается при смене сделки.
  useEffect(() => {
    if (!open || savedDealId === null) {
      setSchedules([]);
      setSchedulesStatus('ready');
      return;
    }

    const controller = new AbortController();
    setSchedulesStatus('loading');
    void (async () => {
      try {
        const list = await fetchDealSchedules(savedDealId, controller.signal);
        if (controller.signal.aborted) return;
        setSchedules(list);
        setSchedulesStatus('ready');
      } catch {
        if (controller.signal.aborted) return;
        setSchedules([]);
        setSchedulesStatus('error');
      }
    })();

    return () => controller.abort();
  }, [open, savedDealId, schedulesReload]);

  // Список документов сделки: перечитывается при смене сделки и открытии вкладки.
  useEffect(() => {
    if (!open || savedDealId === null) {
      setDocuments([]);
      setDocumentsStatus('ready');
      return;
    }
    const controller = new AbortController();
    setDocumentsStatus('loading');
    void (async () => {
      try {
        const list = await fetchDealDocuments(savedDealId, controller.signal);
        if (controller.signal.aborted) return;
        setDocuments(list);
        setDocumentsStatus('ready');
      } catch {
        if (controller.signal.aborted) return;
        setDocuments([]);
        setDocumentsStatus('error');
      }
    })();
    return () => controller.abort();
  }, [open, savedDealId, documentsReload]);

  // Комитеты сделки: вкладка «Комитет» появляется, когда есть принятое решение.
  useEffect(() => {
    if (!open || savedDealId === null) {
      setDealCommittees([]);
      setCommitteesStatus('ready');
      setSelectedCommitteeId(null);
      return;
    }
    const controller = new AbortController();
    setCommitteesStatus('loading');
    void (async () => {
      try {
        const list = await fetchDealCommittees(savedDealId, controller.signal);
        if (controller.signal.aborted) return;
        setDealCommittees(list);
        setCommitteesStatus('ready');
        setSelectedCommitteeId(list[0]?.id ?? null);
      } catch {
        if (controller.signal.aborted) return;
        setDealCommittees([]);
        setCommitteesStatus('error');
      }
    })();
    return () => controller.abort();
  }, [open, savedDealId, committeesReload]);

  /**
   * Формирование графика по сохранённым параметрам сделки: первый график
   * становится действующим, запись попадает в историю, канбан перечитывается.
   */
  const handleCreateSchedule = async () => {
    if (savedDealId === null || scheduleCreating) return;
    setScheduleError(null);
    setScheduleNotice(null);

    // Проверка полей — по нажатию кнопки: ошибка показывается под полем.
    const nextErrors = validateDealScheduleForm(scheduleValues);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      const firstInvalid = DEAL_FIELD_ORDER.find((field) => nextErrors[field]);
      if (firstInvalid) focusField(firstInvalid);
      return;
    }

    setScheduleCreating(true);
    try {
      // График строится по сохранённым параметрам: несохранённые правки сохраняются.
      if (dealScheduleFingerprint(scheduleValues) !== savedSchedule) await saveDeal();
      const created = await createDealSchedule(savedDealId);
      setSchedules((previous) => [created, ...previous]);
      setScheduleNotice(`График № ${schedules.length + 1} сформирован`);
      setHistoryReload((token) => token + 1);
      onScheduleChanged();
    } catch (error) {
      if (!(error instanceof DealApiError) || !applyServerFieldErrors(error)) {
        setScheduleError(
          error instanceof DealApiError && error.message
            ? error.message
            : 'Не удалось сформировать график. Попробуйте ещё раз',
        );
      }
    } finally {
      setScheduleCreating(false);
    }
  };

  /** Смена действующего графика: активным может быть только один. */
  const handleSetActiveSchedule = async (scheduleId: string) => {
    if (savedDealId === null || scheduleCreating) return;
    setScheduleError(null);
    setScheduleNotice(null);
    setScheduleCreating(true);
    try {
      const active = await setActiveDealSchedule(savedDealId, scheduleId);
      const activeIndex = schedules.findIndex((schedule) => schedule.id === active.id);
      setSchedules((previous) =>
        previous.map((schedule) => ({ ...schedule, isActive: schedule.id === active.id })),
      );
      setScheduleNotice(
        `График № ${activeIndex >= 0 ? schedules.length - activeIndex : active.number} стал действующим`,
      );
      setHistoryReload((token) => token + 1);
      onScheduleChanged();
    } catch {
      setScheduleError('Не удалось сменить действующий график. Попробуйте ещё раз');
    } finally {
      setScheduleCreating(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const nextErrors = validateDealForm(formValues, {
      scheduleRequired: scheduleAvailable,
      leaseItemRequired,
      leaseItemUnknown,
      modelBelongsToMark,
    });
    setErrors(nextErrors);
    setFormError(null);

    const firstInvalid = DEAL_FIELD_ORDER.find((field) => nextErrors[field]);
    if (firstInvalid) {
      focusField(firstInvalid);
      return;
    }

    setSubmitting(true);
    try {
      const { contract } = await saveDeal();
      setSubmitting(false);
      onSaved(contract);
    } catch (error) {
      setSubmitting(false);
      if (error instanceof DealApiError && applyServerFieldErrors(error)) return;
      setFormError(
        error instanceof DealApiError && error.message
          ? error.message
          : 'Не удалось сохранить сделку. Попробуйте ещё раз',
      );
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="client-modal"
      aria-labelledby="deal-create-title"
      onCancel={handleCancel}
      onClick={handleBackdropClick}
      onMouseDown={handleBackdropMouseDown}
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

      {/* Жёлтая плашка: комитет одобрил, но сделка не переведена на «Подготовку
          документов» — нужен перезапуск комитета после заполнения предмета. */}
      {committeeApproved ? (
        <p className="deal-form__banner" role="status">
          Комитет одобрил сделку, но перехода на «Подготовку документов» не было: проверьте
          предмет лизинга и перезапустите комитет.
        </p>
      ) : null}
      {/* Комитет рассматривает сделку: карточка открыта только для просмотра. */}
      {committeeOnReview ? (
        <p className="deal-form__banner" role="status">
          Комитет рассматривает сделку: изменения недоступны, карточка открыта только для просмотра.
        </p>
      ) : null}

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
            id="deal-tab-lease-item"
            className={`client-tab${activeTab === 'leaseItem' ? ' client-tab--active' : ''}`}
            aria-selected={activeTab === 'leaseItem'}
            aria-controls="deal-panel-lease-item"
            tabIndex={activeTab === 'leaseItem' ? 0 : -1}
            onClick={() => setActiveTab('leaseItem')}
          >
            Предмет лизинга
          </button>
          {scheduleAvailable ? (
            <button
              type="button"
              role="tab"
              id="deal-tab-schedule"
              className={`client-tab${activeTab === 'schedule' ? ' client-tab--active' : ''}`}
              aria-selected={activeTab === 'schedule'}
              aria-controls="deal-panel-schedule"
              tabIndex={activeTab === 'schedule' ? 0 : -1}
              onClick={() => setActiveTab('schedule')}
            >
              График
            </button>
          ) : null}
          {hasCommitteeDecision ? (
            <button
              type="button"
              role="tab"
              id="deal-tab-committee"
              className={`client-tab${activeTab === 'committee' ? ' client-tab--active' : ''}`}
              aria-selected={activeTab === 'committee'}
              aria-controls="deal-panel-committee"
              tabIndex={activeTab === 'committee' ? 0 : -1}
              onClick={() => setActiveTab('committee')}
            >
              Комитет
            </button>
          ) : null}
          {savedDealId !== null ? (
            <button
              type="button"
              role="tab"
              id="deal-tab-documents"
              className={`client-tab${activeTab === 'documents' ? ' client-tab--active' : ''}`}
              aria-selected={activeTab === 'documents'}
              aria-controls="deal-panel-documents"
              tabIndex={activeTab === 'documents' ? 0 : -1}
              onClick={() => {
                // Документы перечитываются при каждом открытии вкладки.
                setActiveTab('documents');
                setDocumentsReload((token) => token + 1);
              }}
            >
              Документы
            </button>
          ) : null}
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
            onClick={() => {
              // Журнал перечитывается при каждом открытии вкладки: сформированный
              // график тоже попадает в историю.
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
          id="deal-panel-main"
          aria-labelledby="deal-tab-main"
          hidden={activeTab !== 'main'}
        >
          <label className="client-field client-field--span-4" htmlFor="deal-title">
            <span className="client-field__label">
              Наименование <span className="client-field__required">*</span>
            </span>
            <span className={controlClass('title')}>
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
                disabled={submitting || locked}
              />
              <FieldErrorTip id="deal-title-error" message={errors.title ?? null} />
            </span>
          </label>

          <label className="client-field client-field--span-2" htmlFor="deal-potential">
            <span className="client-field__label">
              Потенциал <span className="client-field__required">*</span>
            </span>
            <span className={controlClass('potential', ' field-error-tip__control--money')}>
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
                  disabled={submitting || locked}
                />
                <span className="deal-form__potential-suffix" aria-hidden="true">
                  BYN
                </span>
              </span>
              <FieldErrorTip id="deal-potential-error" message={errors.potential ?? null} />
            </span>
          </label>

          <div className="client-field--span-6 deal-form__client-row">
            <div className="client-field deal-form__client-cell">
              <label className="client-field__label" htmlFor="deal-client">
                Клиент <span className="client-field__required">*</span>
              </label>
              <span className={controlClass('clientId', ' field-error-tip__control--search')}>
                <SearchSelect<Client>
                  id="deal-client"
                  value={client}
                  placeholder="Фамилия или телефон"
                  ariaLabel="Клиент"
                  getKey={(item) => item.id}
                  getLabel={formatClientName}
                  getSecondary={formatClientPhone}
                  loadOptions={loadClientOptions}
                  disabled={submitting || locked}
                  invalid={Boolean(errors.clientId)}
                  onSelect={(selected) => {
                    setClient(selected);
                    clearError('clientId');
                  }}
                  onOpenCard={(item) => setEditClientId(item.id)}
                  openCardTitle="Открыть карточку клиента"
                />
                <FieldErrorTip id="deal-client-error" message={errors.clientId ?? null} />
              </span>
            </div>

            <div className="client-field deal-form__new-client-cell">
              <span className="client-field__label" aria-hidden="true">
                &nbsp;
              </span>
              <button
                type="button"
                className="client-button client-button--secondary deal-form__new-client"
                onClick={() => setCreateClientOpen(true)}
                disabled={submitting || locked}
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
              <span className={controlClass('supplierId', ' field-error-tip__control--search')}>
                <SearchSelect<SupplierOption>
                  id="deal-supplier"
                  value={supplier}
                  placeholder="Наименование поставщика"
                  ariaLabel="Поставщик"
                  getKey={(item) => item.id}
                  getLabel={(item) => item.name}
                  loadOptions={loadSupplierOptions}
                  disabled={submitting || locked}
                  invalid={Boolean(errors.supplierId)}
                  onSelect={(selected) => {
                    setSupplier(selected);
                    clearError('supplierId');
                  }}
                  onOpenCard={(item) => setSupplierModal({ id: item.id })}
                  openCardTitle="Открыть карточку поставщика"
                />
                <FieldErrorTip id="deal-supplier-error" message={errors.supplierId ?? null} />
              </span>
              <button
                type="button"
                className="client-button client-button--secondary deal-form__new-supplier"
                onClick={() => setSupplierModal({ id: null })}
                disabled={submitting || locked}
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
          </div>

          <label className="client-field client-field--span-3" htmlFor="deal-channel">
            <span className="client-field__label">Канал</span>
            <span className={controlClass('channelValueId', ' field-error-tip__control--select')}>
              <select
                id="deal-channel"
                className="client-field__input"
                value={channelValueId}
                onChange={(event) => {
                  setChannelValueId(event.target.value);
                  clearError('channelValueId');
                }}
                disabled={submitting || locked || channelsStatus !== 'ready'}
              >
                <option value="">Не выбран</option>
                {channels.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.isActive ? item.value : `${item.value} (не активен)`}
                  </option>
                ))}
              </select>
              <FieldErrorTip id="deal-channel-error" message={errors.channelValueId ?? null} />
            </span>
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
          </label>

          <label className="client-field client-field--span-3" htmlFor="deal-manager">
            <span className="client-field__label">
              Менеджер <span className="client-field__required">*</span>
            </span>
            <span className={controlClass('managerUserId', ' field-error-tip__control--select')}>
              <select
                id="deal-manager"
                className="client-field__input"
                ref={managerRef}
                value={managerUserId}
                onChange={(event) => {
                  setManagerUserId(event.target.value);
                  clearError('managerUserId');
                }}
                disabled={submitting || locked || usersStatus !== 'ready'}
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
              <FieldErrorTip id="deal-manager-error" message={errors.managerUserId ?? null} />
            </span>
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
          </label>

          <label className="client-field client-field--span-3" htmlFor="deal-status">
            <span className="client-field__label">Статус</span>
            <span className={controlClass('status', ' field-error-tip__control--select')}>
              <select
                id="deal-status"
                className="client-field__input"
                value={status}
                onChange={(event) => handleStatusChange(event.target.value)}
                disabled={submitting || statusLocked}
                aria-invalid={Boolean(errors.status)}
                aria-describedby={errors.status ? 'deal-status-error' : undefined}
              >
                {statuses.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
              <FieldErrorTip id="deal-status-error" message={errors.status ?? null} />
            </span>
          </label>

          {status === DEALS_LOSS_STATUS ? (
            <label className="client-field client-field--span-3" htmlFor="deal-loss-reason">
              <span className="client-field__label">
                Причина проигрыша <span className="client-field__required">*</span>
              </span>
              <span
                className={controlClass('lossReasonValueId', ' field-error-tip__control--select')}
              >
                <select
                  id="deal-loss-reason"
                  className="client-field__input"
                  value={lossReasonValueId}
                  onChange={(event) => {
                    setLossReasonValueId(event.target.value);
                    clearError('lossReasonValueId');
                  }}
                  disabled={submitting || locked || lossReasonsStatus !== 'ready'}
                  required
                  aria-required="true"
                  aria-invalid={Boolean(errors.lossReasonValueId)}
                  aria-describedby={
                    errors.lossReasonValueId ? 'deal-loss-reason-error' : undefined
                  }
                >
                  <option value="">Выберите причину</option>
                  {lossReasons.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.isActive ? item.value : `${item.value} (не активен)`}
                    </option>
                  ))}
                </select>
                <FieldErrorTip
                  id="deal-loss-reason-error"
                  message={errors.lossReasonValueId ?? null}
                />
              </span>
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
              disabled={submitting || locked}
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
        </div>

        <div
          className={`client-form__fields client-form__fields--lease-item${
            leaseItemUnknown ? ' deal-form__lease-item--unknown' : ''
          }`}
          role="tabpanel"
          id="deal-panel-lease-item"
          aria-labelledby="deal-tab-lease-item"
          hidden={activeTab !== 'leaseItem'}
        >
          {/* Предмет лизинга неизвестен: поля марки, модели, года и пробега скрыты. */}
          <label
            className="client-address__same client-field--span-6"
            htmlFor="deal-lease-unknown"
          >
            <input
              id="deal-lease-unknown"
              className="client-address__same-input"
              type="checkbox"
              checked={leaseItemUnknown}
              onChange={(event) => {
                setLeaseItemUnknown(event.target.checked);
                clearError('leaseItemMarkId');
                clearError('leaseItemModelId');
                clearError('leaseItemYear');
                clearError('leaseItemMileage');
              }}
              disabled={submitting || locked}
            />
            Предмет лизинга неизвестен
          </label>

          <div className="client-field client-field--span-3">
            <label className="client-field__label" htmlFor="deal-lease-mark">
              Марка
              {leaseItemRequired ? <span className="client-field__required"> *</span> : null}
            </label>
            <span className={controlClass('leaseItemMarkId', ' field-error-tip__control--search')}>
              <SearchSelect<VehicleMark>
                id="deal-lease-mark"
                value={leaseMark}
                placeholder="Наименование марки"
                ariaLabel="Марка"
                getKey={(item) => item.id}
                getLabel={(item) => item.name}
                loadOptions={loadMarkOptions}
                disabled={submitting || locked}
                invalid={Boolean(errors.leaseItemMarkId)}
                onSelect={(selected) => {
                  setLeaseMark(selected);
                  // Смена марки сбрасывает модель, если она не из новой марки.
                  setLeaseModel((current) =>
                    current && selected && current.markId === selected.id ? current : null,
                  );
                  clearError('leaseItemMarkId');
                }}
              />
              <FieldErrorTip id="deal-lease-mark-error" message={errors.leaseItemMarkId ?? null} />
            </span>
          </div>

          <div className="client-field client-field--span-3">
            <label className="client-field__label" htmlFor="deal-lease-model">
              Модель
              {leaseItemRequired ? <span className="client-field__required"> *</span> : null}
            </label>
            <span className={controlClass('leaseItemModelId', ' field-error-tip__control--search')}>
              <SearchSelect<VehicleModel>
                id="deal-lease-model"
                value={leaseModel}
                placeholder={leaseMark === null ? 'Сначала выберите марку' : 'Наименование модели'}
                ariaLabel="Модель"
                getKey={(item) => item.id}
                getLabel={(item) => item.name}
                loadOptions={loadModelOptions}
                disabled={submitting || locked || leaseMark === null}
                invalid={Boolean(errors.leaseItemModelId)}
                onSelect={(selected) => {
                  setLeaseModel(selected);
                  clearError('leaseItemModelId');
                }}
              />
              <FieldErrorTip id="deal-lease-model-error" message={errors.leaseItemModelId ?? null} />
            </span>
          </div>

          <label className="client-field client-field--span-3" htmlFor="deal-lease-year">
            <span className="client-field__label">
              Год выпуска
              {leaseItemRequired ? <span className="client-field__required"> *</span> : null}
            </span>
            <span className={controlClass('leaseItemYear')}>
              <input
                id="deal-lease-year"
                className="client-field__input"
                inputMode="numeric"
                placeholder="2016"
                value={leaseYear}
                onChange={(event) => {
                  setLeaseYear(event.target.value.replace(/\D/g, '').slice(0, 4));
                  clearError('leaseItemYear');
                }}
                maxLength={4}
                disabled={submitting || locked}
                aria-invalid={Boolean(errors.leaseItemYear)}
                aria-describedby={errors.leaseItemYear ? 'deal-lease-year-error' : undefined}
              />
              <FieldErrorTip id="deal-lease-year-error" message={errors.leaseItemYear ?? null} />
            </span>
          </label>

          <label className="client-field client-field--span-3" htmlFor="deal-lease-mileage">
            <span className="client-field__label">
              Пробег, км
              {leaseItemRequired ? <span className="client-field__required"> *</span> : null}
            </span>
            <span className={controlClass('leaseItemMileage')}>
              <input
                id="deal-lease-mileage"
                className="client-field__input"
                inputMode="numeric"
                placeholder="0"
                value={leaseMileage}
                onChange={(event) => {
                  setLeaseMileage(event.target.value.replace(/\D/g, ''));
                  clearError('leaseItemMileage');
                }}
                disabled={submitting || locked}
                aria-invalid={Boolean(errors.leaseItemMileage)}
                aria-describedby={errors.leaseItemMileage ? 'deal-lease-mileage-error' : undefined}
              />
              <FieldErrorTip id="deal-lease-mileage-error" message={errors.leaseItemMileage ?? null} />
            </span>
          </label>
        </div>

        <div
          className="client-form__fields client-form__fields--schedule"
          role="tabpanel"
          id="deal-panel-schedule"
          aria-labelledby="deal-tab-schedule"
          hidden={activeTab !== 'schedule'}
        >
          <DealSchedulePanel
            dealId={savedDealId}
            schedules={schedules}
            schedulesStatus={schedulesStatus}
            costEditable={scheduleCostEditable}
            values={scheduleValues}
            errors={errors}
            busy={scheduleBusy || submitting}
            creating={scheduleCreating}
            notice={scheduleNotice}
            errorText={scheduleError}
            onChange={setScheduleValue}
            onClearError={clearError}
            onSave={() => void handleScheduleSave()}
            onCreate={() => void handleCreateSchedule()}
            onSetActive={(scheduleId) => void handleSetActiveSchedule(scheduleId)}
            onRetry={() => setSchedulesReload((token) => token + 1)}
          />
        </div>

        <div
          className="client-form__fields client-form__fields--main"
          role="tabpanel"
          id="deal-panel-committee"
          aria-labelledby="deal-tab-committee"
          hidden={activeTab !== 'committee'}
        >
          {committeesStatus === 'loading' ? (
            <p className="client-table-state">
              <span className="client-spinner" aria-hidden="true" />
              Загрузка…
            </p>
          ) : null}
          {committeesStatus === 'error' ? (
            <div className="client-table-state client-table-state--error">
              <p className="client-table-state__text">Не удалось загрузить комитеты</p>
              <button
                type="button"
                className="client-retry"
                onClick={() => setCommitteesReload((token) => token + 1)}
              >
                Повторить
              </button>
            </div>
          ) : null}
          {committeesStatus === 'ready' && dealCommittees.length > 0 ? (
            <>
              <section className="committee-card__section client-field--span-6">
                <h3 className="committee-card__heading">Комитеты сделки</h3>
                <ul className="deal-committees__list">
                  {dealCommittees.map((committee) => (
                    <li key={committee.id}>
                      <button
                        type="button"
                        className={`deal-committees__item${
                          committee.id === selectedCommitteeId
                            ? ' deal-committees__item--active'
                            : ''
                        }`}
                        aria-pressed={committee.id === selectedCommitteeId}
                        onClick={() => setSelectedCommitteeId(committee.id)}
                      >
                        <span className="deal-committees__title">{committee.title}</span>
                        <span className="deal-committees__date">
                          {formatCommitteeMoment(committee.createdAt)}
                        </span>
                        <span
                          className={`committee-status ${committeeStatusTone(committee.status)}`}
                        >
                          {committee.statusLabel}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
              {selectedCommittee ? (
                <section className="committee-card__section client-field--span-6">
                  <h3 className="committee-card__heading">Голосование</h3>
                  <CommitteeVotesList voters={selectedCommittee.voters} />
                  <div className="committee-card__actions">
                    <Link
                      className="deal-committees__link"
                      to={`/committees?open=${encodeURIComponent(selectedCommittee.id)}`}
                    >
                      Открыть комитет
                    </Link>
                  </div>
                </section>
              ) : null}
            </>
          ) : null}
        </div>

        <div
          className="client-form__fields client-form__fields--documents"
          role="tabpanel"
          id="deal-panel-documents"
          aria-labelledby="deal-tab-documents"
          hidden={activeTab !== 'documents'}
        >
          {contractNotice ? (
            <p className="deal-schedule__notice client-field--span-6" role="status">
              {contractNotice}
            </p>
          ) : null}
          <DealDocumentsPanel
            dealId={savedDealId}
            documents={documents}
            status={documentsStatus}
            onRetry={() => setDocumentsReload((token) => token + 1)}
          />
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
          <DealHistoryPanel dealId={savedDealId} reloadKey={historyReload} />
        </div>

        {formError ? (
          <p className="client-form__error" role="alert">
            {formError}
          </p>
        ) : null}

        {/* Предупреждение перезапуска: предмет лизинга не заполнен — предложить
            заполнить его или отправить сделку на новое рассмотрение без него. */}
        {restartPrompt ? (
          <div
            className="deal-form__prompt"
            role="alertdialog"
            aria-label="Предмет лизинга не заполнен"
          >
            <p className="deal-form__prompt-text">
              Предмет лизинга не заполнен: без него сделка не перейдёт на «Подготовку документов».
            </p>
            <div className="deal-form__prompt-actions">
              <button
                type="button"
                className="client-button client-button--secondary"
                onClick={() => {
                  setRestartPrompt(false);
                  setActiveTab('leaseItem');
                }}
              >
                Заполнить предмет лизинга
              </button>
              <button
                type="button"
                className="client-button client-button--primary"
                onClick={() => {
                  setRestartPrompt(false);
                  void handleRestartCommittee();
                }}
              >
                Отправить без предмета лизинга
              </button>
            </div>
          </div>
        ) : null}

        <div className="client-form__actions">
          <button
            type="button"
            className="client-button client-button--secondary"
            onClick={requestClose}
            disabled={submitting}
          >
            Отмена
          </button>
          {committeeApproved ? (
            <button
              type="button"
              className="client-button client-button--secondary"
              onClick={() => requestRestartCommittee()}
              disabled={submitting || restarting}
            >
              {restarting ? 'Перезапуск…' : 'Перезапустить комитет'}
            </button>
          ) : null}
          <button
            type="submit"
            className="client-button client-button--primary"
            disabled={submitting || locked}
          >
            {submitting ? 'Сохранение…' : deal ? 'Сохранить' : 'Сохранить сделку'}
          </button>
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

