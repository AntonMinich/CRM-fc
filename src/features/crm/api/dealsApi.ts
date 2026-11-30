/**
 * Клиентская часть обращений к API сделок CRM.
 * Контракт повторяет остальные разделы: сервер — snake_case, интерфейс — camelCase.
 */

import type {
  Deal,
  DealDto,
  DealHistoryEntry,
  DealHistoryPageDto,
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
}

/** Отбор сделок: поиск и диапазон дат создания. */
export interface DealsFilter {
  search?: string;
  dateFrom?: string;
  dateTo?: string;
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
}

/** Сохранение изменений сделки; смена статуса переносит её в другой столбец. */
export async function updateDeal(
  id: string,
  input: UpdateDealInput,
  signal?: AbortSignal,
): Promise<Deal> {
  const dto = await request<DealDto>(`/deals/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  });
  return toDeal(dto);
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
