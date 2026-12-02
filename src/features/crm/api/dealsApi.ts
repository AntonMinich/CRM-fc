/**
 * Клиентская часть обращений к API сделок CRM.
 * Контракт повторяет остальные разделы: сервер — snake_case, интерфейс — camelCase.
 */

import type {
  Deal,
  DealDocument,
  DealDocumentDto,
  DealDocumentsPageDto,
  DealDto,
  DealHistoryEntry,
  DealHistoryPageDto,
  DealLeaseContractResult,
  DealSchedule,
  DealScheduleDetails,
  DealScheduleDetailsDto,
  DealScheduleDto,
  DealSchedulesPageDto,
  DealsPageDto,
} from '../types';
import type { DealsCrmType } from '../config/crmType';

const API_BASE = '/api';

/** Ошибка запроса: статус и ошибки полей. */
export class DealApiError extends Error {
  readonly status: number;
  readonly fieldErrors: Record<string, string> | null;

  constructor(status: number, message: string, fieldErrors: Record<string, string> | null = null) {
    super(message);
    this.name = 'DealApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      headers: { Accept: 'application/json', ...(init.headers ?? {}) },
      ...init,
    });
  } catch {
    throw new DealApiError(0, 'Нет связи с сервером');
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const body = (payload ?? {}) as {
      error?: { message?: string; fieldErrors?: Record<string, string> };
    };
    throw new DealApiError(
      response.status,
      body.error?.message ?? 'Ошибка сервера',
      body.error?.fieldErrors ?? null,
    );
  }

  return payload as T;
}

function toDeal(dto: DealDto): Deal {
  return {
    id: dto.id,
    title: dto.title,
    clientId: dto.client_id,
    clientFullName: dto.client_full_name,
    clientPhone: dto.client_phone,
    managerUserId: dto.manager_user_id,
    managerFullName: dto.manager_full_name,
    crmType: dto.crm_type as DealsCrmType,
    status: dto.status,
    comment: dto.comment ?? null,
    potential: dto.potential ?? 0,
    supplierId: dto.supplier_id ?? null,
    supplierName: dto.supplier_name ?? null,
    channelValueId: dto.channel_value_id ?? null,
    channelValue: dto.channel_value ?? null,
    lossReasonValueId: dto.loss_reason_value_id ?? null,
    lossReasonValue: dto.loss_reason_value ?? null,
    leaseTermMonths: dto.lease_term_months ?? null,
    leaseRatePercent: dto.lease_rate_percent ?? null,
    advanceAmount: dto.advance_amount ?? null,
    advanceDate: dto.advance_date ?? null,
    // «Без НДС» — значение по умолчанию для незаполненного поля.
    vatMode: dto.vat_mode === '20' ? '20' : 'none',
    leaseValue: dto.lease_value ?? null,
    leaseItemMarkId: dto.lease_item_mark_id ?? null,
    leaseItemMarkName: dto.lease_item_mark_name ?? null,
    leaseItemModelId: dto.lease_item_model_id ?? null,
    leaseItemModelName: dto.lease_item_model_name ?? null,
    leaseItemYear: dto.lease_item_year ?? null,
    leaseItemMileage: dto.lease_item_mileage ?? null,
    leaseItemUnknown: dto.lease_item_unknown === true,
    awaitingCommitteeRestart: dto.awaiting_committee_restart === true,
    activeScheduleValue: dto.active_schedule_value ?? null,
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
  };
}

/** Тело запроса создания сделки. */
export interface CreateDealInput {
  title: string;
  client_id: string;
  manager_user_id: string;
  crm_type: string;
  status: string;
  comment: string | null;
  potential: number;
  supplier_id: string | null;
  channel_value_id: string | null;
  loss_reason_value_id: string | null;
  /** Поля вкладки «График»: до этапа «Коммерческое предложение» — null. */
  lease_term_months: number | null;
  lease_rate_percent: number | null;
  advance_amount: number | null;
  advance_date: string | null;
  vat_mode: string;
  /** Стоимость предмета лизинга для графика, BYN. */
  lease_value: number | null;
  /** Предмет лизинга: ссылки на справочник марок и моделей, год выпуска и пробег. */
  lease_item_mark_id: string | null;
  lease_item_model_id: string | null;
  lease_item_year: number | null;
  lease_item_mileage: number | null;
  /** Предмет лизинга неизвестен: поля марки, модели, года и пробега не заполняются. */
  lease_item_unknown: boolean;
}

/** Отбор сделок: поиск, диапазон дат создания и ответственные. */
export interface DealsFilter {
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  /** Отбор по ответственным (менеджерам) сделки; пустой список не ограничивает. */
  responsible?: string[];
}

/** Сделки выбранной CRM для канбана: отбор и поиск действуют внутри CRM. */
export async function fetchDeals(
  crmType: DealsCrmType,
  filters: DealsFilter = {},
  signal?: AbortSignal,
): Promise<Deal[]> {
  const params = new URLSearchParams({ crmType });
  if (filters.search) params.set('search', filters.search);
  if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
  if (filters.dateTo) params.set('dateTo', filters.dateTo);
  // Отбор по ответственным: мультивыбор, пустой список не ограничивает выдачу.
  for (const id of filters.responsible ?? []) params.append('responsible', id);
  const dto = await request<DealsPageDto>(`/deals?${params.toString()}`, { signal });
  return (dto.items ?? []).map(toDeal);
}

/** Создание сделки: дату и статус по умолчанию задаёт сервер. */
export async function createDeal(input: CreateDealInput, signal?: AbortSignal): Promise<Deal> {
  const dto = await request<DealDto>('/deals', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  });
  return toDeal(dto);
}

/** Тело запроса обновления сделки: тип CRM не меняется. */
export interface UpdateDealInput {
  title: string;
  client_id: string;
  manager_user_id: string;
  status: string;
  comment: string | null;
  potential: number;
  supplier_id: string | null;
  channel_value_id: string | null;
  loss_reason_value_id: string | null;
  /** Поля вкладки «График»: до этапа «Коммерческое предложение» — null. */
  lease_term_months: number | null;
  lease_rate_percent: number | null;
  advance_amount: number | null;
  advance_date: string | null;
  vat_mode: string;
  /** Стоимость предмета лизинга для графика, BYN. */
  lease_value: number | null;
  /** Предмет лизинга: ссылки на справочник марок и моделей, год выпуска и пробег. */
  lease_item_mark_id: string | null;
  lease_item_model_id: string | null;
  lease_item_year: number | null;
  lease_item_mileage: number | null;
  /** Предмет лизинга неизвестен: поля марки, модели, года и пробега не заполняются. */
  lease_item_unknown: boolean;
}

/** Результат сохранения сделки: сама сделка и итог формирования договора. */
export interface UpdateDealResult {
  deal: Deal;
  /** Заполнен при переходе на этап «Подготовка документов». */
  contract: DealLeaseContractResult | null;
}

/** Сохранение изменений сделки; смена статуса переносит её в другой столбец. */
export async function updateDeal(
  id: string,
  input: UpdateDealInput,
  signal?: AbortSignal,
): Promise<UpdateDealResult> {
  const dto = await request<DealDto & { lease_contract?: DealLeaseContractResult | null }>(
    `/deals/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      signal,
    },
  );
  return { deal: toDeal(dto), contract: dto.lease_contract ?? null };
}

/** Сделка по идентификатору: нужна полю «Предмет взаимодействия». */
export async function fetchDeal(id: string, signal?: AbortSignal): Promise<Deal> {
  const dto = await request<DealDto>(`/deals/${encodeURIComponent(id)}`, { signal });
  return toDeal(dto);
}

/**
 * Сделки для выпадающего списка с поиском: без типа CRM — по всем сделкам.
 * Поиск идёт по наименованию, ФИО клиента и цифрам телефона.
 */
export async function fetchDealOptions(search: string, signal?: AbortSignal): Promise<Deal[]> {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  const dto = await request<DealsPageDto>(`/deals?${params.toString()}`, { signal });
  return (dto.items ?? []).map(toDeal);
}

/** Снимок графика в ответе сервера -> график для интерфейса. */
function toDealSchedule(dto: DealScheduleDto): DealSchedule {
  return {
    id: dto.id,
    number: dto.number,
    createdAt: dto.created_at,
    isActive: Boolean(dto.is_active),
    valueWithVat: dto.value_with_vat,
    vatMode: dto.vat_mode === '20' ? '20' : 'none',
    leaseTermMonths: dto.lease_term_months,
    leaseRatePercent: dto.lease_rate_percent,
    advanceAmount: dto.advance_amount,
    advanceDate: dto.advance_date,
    userFullName: dto.user_full_name,
  };
}

/** Сформированные графики сделки: снимки параметров, от новых к старым. */
export async function fetchDealSchedules(
  dealId: string,
  signal?: AbortSignal,
): Promise<DealSchedule[]> {
  const dto = await request<DealSchedulesPageDto>(
    `/deals/${encodeURIComponent(dealId)}/schedules`,
    { signal },
  );
  return (dto.items ?? []).map(toDealSchedule);
}

/**
 * Формирование графика: сервер берёт сохранённые и проверенные параметры
 * сделки, снимок остаётся неизменным. Пустые параметры — ошибка 422.
 */
export async function createDealSchedule(
  dealId: string,
  signal?: AbortSignal,
): Promise<DealSchedule> {
  const dto = await request<DealScheduleDto>(
    `/deals/${encodeURIComponent(dealId)}/schedules`,
    { method: 'POST', signal },
  );
  return toDealSchedule(dto);
}

/** Смена действующего графика: активным может быть только один. */
export async function setActiveDealSchedule(
  dealId: string,
  scheduleId: string,
  signal?: AbortSignal,
): Promise<DealSchedule> {
  const dto = await request<DealScheduleDto>(
    `/deals/${encodeURIComponent(dealId)}/schedules/${encodeURIComponent(scheduleId)}`,
    { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}', signal },
  );
  return toDealSchedule(dto);
}

/**
 * Снимок графика с расчётом: раскрытая строка таблицы строится по снимку
 * параметров этого графика, а не по текущим значениям формы.
 */
export async function fetchDealScheduleDetails(
  dealId: string,
  scheduleId: string,
  signal?: AbortSignal,
): Promise<DealScheduleDetails> {
  const dto = await request<DealScheduleDetailsDto>(
    `/deals/${encodeURIComponent(dealId)}/schedules/${encodeURIComponent(scheduleId)}`,
    { signal },
  );
  return { ...toDealSchedule(dto), calculation: dto.calculation };
}

/**
 * Адрес PDF сформированного графика: открывается в новой вкладке, при
 * `download` файл скачивается. PDF строится по снимку параметров.
 */
export function dealSchedulePdfUrl(dealId: string, scheduleId: string, download = false): string {
  const path = `${API_BASE}/deals/${encodeURIComponent(dealId)}/schedules/${encodeURIComponent(scheduleId)}.pdf`;
  return download ? `${path}?download=1` : path;
}

/** Документ сделки в ответе сервера -> документ для интерфейса. */
function toDealDocument(dto: DealDocumentDto): DealDocument {
  return {
    id: dto.id,
    kind: dto.kind,
    name: dto.name,
    version: dto.version,
    fileName: dto.file_name,
    userFullName: dto.user_full_name,
    createdAt: dto.created_at,
  };
}

/** Документы сделки: от новых к старым, без содержимого файлов. */
export async function fetchDealDocuments(
  dealId: string,
  signal?: AbortSignal,
): Promise<DealDocument[]> {
  const dto = await request<DealDocumentsPageDto>(
    `/deals/${encodeURIComponent(dealId)}/documents`,
    { signal },
  );
  return (dto.items ?? []).map(toDealDocument);
}

/** Адрес скачивания документа сделки: файл отдаётся вложением. */
export function dealDocumentPdfUrl(dealId: string, documentId: string): string {
  return `${API_BASE}/deals/${encodeURIComponent(dealId)}/documents/${encodeURIComponent(documentId)}.pdf`;
}

/** Сколько записей истории запрашивается за раз. */
export const DEAL_HISTORY_PAGE_SIZE = 50;

/** Страница журнала изменений сделки для интерфейса. */
export interface DealHistoryPage {
  items: DealHistoryEntry[];
  hasMore: boolean;
}

/** Страница журнала изменений сделки: только чтение, от новых к старым. */
export async function fetchDealHistory(
  dealId: string,
  offset = 0,
  signal?: AbortSignal,
): Promise<DealHistoryPage> {
  const params = new URLSearchParams({ limit: String(DEAL_HISTORY_PAGE_SIZE) });
  if (offset > 0) params.set('offset', String(offset));
  const dto = await request<DealHistoryPageDto>(
    `/deals/${encodeURIComponent(dealId)}/history?${params.toString()}`,
    { signal },
  );
  return {
    items: (dto.items ?? []).map((entry) => ({
      id: entry.id,
      action: entry.action,
      description: entry.description,
      userFullName: entry.user_full_name,
      createdAt: entry.created_at,
      changes: (entry.changes ?? []).map((change) => ({
        field: change.field,
        before: change.before,
        after: change.after,
      })),
    })),
    hasMore: Boolean(dto.hasMore),
  };
}
