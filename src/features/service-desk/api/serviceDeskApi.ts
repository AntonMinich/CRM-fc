/**
 * Клиентская часть обращений к API Service Desk.
 * Контракт повторяет остальные разделы: сервер — snake_case, интерфейс — camelCase.
 */

import type {
  ServiceDeskCalendarException,
  ServiceDeskCalendarExceptionDto,
  ServiceDeskCalendarPayload,
  ServiceDeskCatalogItem,
  ServiceDeskCatalogItemDto,
  ServiceDeskCatalogKind,
  ServiceDeskCatalogs,
  ServiceDeskCatalogsDto,
  ServiceDeskJournalEntry,
  ServiceDeskRole,
  ServiceDeskUser,
  ServiceDeskUserDto,
} from '../types';

const API_BASE = '/api';

/** Ошибка запроса: статус и ошибки полей. */
export class ServiceDeskApiError extends Error {
  readonly status: number;
  readonly fieldErrors: Record<string, string> | null;

  constructor(status: number, message: string, fieldErrors: Record<string, string> | null = null) {
    super(message);
    this.name = 'ServiceDeskApiError';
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
    throw new ServiceDeskApiError(0, 'Нет связи с сервером');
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
    throw new ServiceDeskApiError(
      response.status,
      body.error?.message ?? 'Ошибка сервера',
      body.error?.fieldErrors ?? null,
    );
  }

  return payload as T;
}

/** Ответ сервера -> модель интерфейса. */
function toServiceDeskUser(dto: ServiceDeskUserDto): ServiceDeskUser {
  return {
    id: dto.id,
    fullName: dto.full_name,
    sdRole: dto.sd_role === 'it' || dto.sd_role === 'full' ? dto.sd_role : 'none',
  };
}

/** Пользователи с признаком «Service Desk»: доступно при полном доступе. */
export async function fetchServiceDeskUsers(signal?: AbortSignal): Promise<ServiceDeskUser[]> {
  const dto = await request<{ items: ServiceDeskUserDto[] }>('/service-desk/users', { signal });
  return (dto.items ?? []).map(toServiceDeskUser);
}

/** Смена признака «Service Desk» пользователя. */
export async function updateServiceDeskUser(
  userId: string,
  role: ServiceDeskRole,
  signal?: AbortSignal,
): Promise<ServiceDeskUser> {
  const dto = await request<ServiceDeskUserDto>(
    `/service-desk/users/${encodeURIComponent(userId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sd_role: role }),
      signal,
    },
  );
  return toServiceDeskUser(dto);
}

/** Ответ сервера -> значение справочника. */
function toCatalogItem(dto: ServiceDeskCatalogItemDto): ServiceDeskCatalogItem {
  return {
    id: dto.id,
    kind: dto.kind,
    code: dto.code,
    title: dto.title,
    sortOrder: dto.sort_order,
    isActive: dto.is_active === true,
    color: dto.color ?? null,
    platformId: dto.platform_id ?? null,
    group: dto.group ?? null,
    sla: dto.sla ?? null,
  };
}

/** Справочники Service Desk, цели SLA, настройки и цепочки статусов. */
export async function fetchServiceDeskCatalogs(signal?: AbortSignal): Promise<ServiceDeskCatalogs> {
  const dto = await request<ServiceDeskCatalogsDto>('/service-desk/catalogs', { signal });
  return {
    ticketTypes: (dto.ticket_types ?? []).map(toCatalogItem),
    statuses: (dto.statuses ?? []).map(toCatalogItem),
    platforms: (dto.platforms ?? []).map(toCatalogItem),
    sections: (dto.sections ?? []).map(toCatalogItem),
    equipmentKinds: (dto.equipment_kinds ?? []).map(toCatalogItem),
    workKinds: (dto.work_kinds ?? []).map(toCatalogItem),
    slaGoals: (dto.sla_goals ?? []).map((goal) => ({
      id: goal.id,
      scope: goal.scope,
      ticketTypeCode: goal.ticket_type_code ?? null,
      hours: goal.hours,
    })),
    settings: {
      workday: dto.settings?.workday ?? null,
      weekdays: dto.settings?.weekdays ?? null,
      timezone: dto.settings?.timezone ?? null,
      riskThreshold: dto.settings?.risk_threshold ?? 0.2,
    },
    chains: (dto.chains ?? []).map((chain) => ({
      ticketTypeCode: chain.ticket_type_code,
      statusCodes: chain.status_codes ?? [],
    })),
  };
}

/** Правка значения справочника. */
export async function updateServiceDeskCatalogItem(
  kind: ServiceDeskCatalogKind,
  id: string,
  patch: { title?: string; is_active?: boolean; color?: string | null; platform_id?: string | null },
  signal?: AbortSignal,
): Promise<ServiceDeskCatalogItem> {
  const dto = await request<ServiceDeskCatalogItemDto>(
    `/service-desk/catalogs/${kind}/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
      signal,
    },
  );
  return toCatalogItem(dto);
}

/** Добавление значения справочника: доступно для разделов и модулей. */
export async function createServiceDeskCatalogItem(
  kind: ServiceDeskCatalogKind,
  payload: { title: string; platform_id?: string | null },
  signal?: AbortSignal,
): Promise<ServiceDeskCatalogItem> {
  const dto = await request<ServiceDeskCatalogItemDto>(`/service-desk/catalogs/${kind}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  return toCatalogItem(dto);
}

/** Новый порядок значений справочника (перетаскивание). */
export async function reorderServiceDeskCatalog(
  kind: ServiceDeskCatalogKind,
  ids: string[],
  signal?: AbortSignal,
): Promise<void> {
  await request(`/service-desk/catalogs/${kind}/order`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids }),
    signal,
  });
}

/** Правка цели SLA в часах. */
export async function updateServiceDeskSlaGoal(
  id: string,
  hours: number,
  signal?: AbortSignal,
): Promise<void> {
  await request(`/service-desk/sla-goals/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hours }),
    signal,
  });
}

/** Настройки SLA: порог риска нарушения. */
export async function updateServiceDeskSettings(
  riskThreshold: number,
  signal?: AbortSignal,
): Promise<void> {
  await request('/service-desk/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ risk_threshold: riskThreshold }),
    signal,
  });
}

/** Ответ сервера -> исключение календаря. */
function toCalendarException(dto: ServiceDeskCalendarExceptionDto): ServiceDeskCalendarException {
  return {
    id: dto.id,
    date: dto.date,
    kind: dto.kind,
    startTime: dto.start_time ?? null,
    endTime: dto.end_time ?? null,
    title: dto.title ?? '',
    source: dto.source,
  };
}

/** Исключения рабочего календаря. */
export async function fetchServiceDeskCalendar(
  signal?: AbortSignal,
): Promise<ServiceDeskCalendarException[]> {
  const dto = await request<{ items: ServiceDeskCalendarExceptionDto[] }>(
    '/service-desk/calendar-exceptions',
    { signal },
  );
  return (dto.items ?? []).map(toCalendarException);
}

/** Добавление исключения календаря. */
export async function createServiceDeskCalendarException(
  payload: ServiceDeskCalendarPayload,
  signal?: AbortSignal,
): Promise<ServiceDeskCalendarException> {
  const dto = await request<{ item: ServiceDeskCalendarExceptionDto }>(
    '/service-desk/calendar-exceptions',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
  );
  return toCalendarException(dto.item);
}

/** Правка исключения календаря. */
export async function updateServiceDeskCalendarException(
  id: string,
  payload: ServiceDeskCalendarPayload,
  signal?: AbortSignal,
): Promise<ServiceDeskCalendarException> {
  const dto = await request<{ item: ServiceDeskCalendarExceptionDto }>(
    `/service-desk/calendar-exceptions/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
  );
  return toCalendarException(dto.item);
}

/** Отмена исключения календаря. */
export async function deleteServiceDeskCalendarException(
  id: string,
  signal?: AbortSignal,
): Promise<void> {
  await request(`/service-desk/calendar-exceptions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    signal,
  });
}

/** Журнал изменений настроек Service Desk. */
export async function fetchServiceDeskJournal(
  signal?: AbortSignal,
): Promise<ServiceDeskJournalEntry[]> {
  const dto = await request<{
    items: {
      id: string;
      entity: string;
      action: string;
      description: string;
      user_full_name: string;
      created_at: string;
      changes: { field: string; before: string; after: string }[];
    }[];
  }>('/service-desk/journal', { signal });
  return (dto.items ?? []).map((entry) => ({
    id: entry.id,
    entity: entry.entity,
    action: entry.action,
    description: entry.description,
    userFullName: entry.user_full_name,
    createdAt: entry.created_at,
    changes: entry.changes ?? [],
  }));
}
