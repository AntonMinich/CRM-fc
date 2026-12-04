/**
 * Клиентская часть обращений к API Service Desk.
 * Контракт повторяет остальные разделы: сервер — snake_case, интерфейс — camelCase.
 */

import type {
  ServiceDeskCalendarDto,
  ServiceDeskCalendarException,
  ServiceDeskCalendarSettings,
  ServiceDeskDirection,
  ServiceDeskDirectionDto,
  ServiceDeskFile,
  ServiceDeskFileDto,
  ServiceDeskMessage,
  ServiceDeskMessageDto,
  ServiceDeskProject,
  ServiceDeskProjectDto,
  ServiceDeskRequest,
  ServiceDeskRequestDto,
  ServiceDeskRequestFilters,
  ServiceDeskRequestType,
  ServiceDeskRequestTypeDto,
  ServiceDeskStatus,
  ServiceDeskStatusDto,
  ServiceDeskStatusRole,
  ServiceDeskTemplate,
  ServiceDeskTemplateDto,
  ServiceDeskTypeSla,
  ServiceDeskTypeSlaDto,
  ServiceDeskUploadFile,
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

/** Ответ сервера -> шаблон. */
function toTemplate(dto: ServiceDeskTemplateDto): ServiceDeskTemplate {
  return {
    id: dto.id ?? null,
    directionId: dto.direction_id ?? null,
    title: dto.title,
    sortOrder: dto.sort_order,
    isActive: dto.is_active === true,
    system: dto.system === true,
    requestTypeId: dto.request_type_id ?? null,
  };
}

/** Ответ сервера -> тип запроса. */
function toRequestType(dto: ServiceDeskRequestTypeDto): ServiceDeskRequestType {
  return {
    id: dto.id,
    title: dto.title,
    sortOrder: dto.sort_order,
    isActive: dto.is_active === true,
    templateCount: dto.template_count ?? 0,
    templates: (dto.templates ?? []).map((item) => ({
      id: item.id,
      title: item.title,
      directionId: item.direction_id,
      directionTitle: item.direction_title ?? '',
    })),
  };
}

/** Ответ сервера -> направление. */
function toDirection(dto: ServiceDeskDirectionDto): ServiceDeskDirection {
  return {
    id: dto.id,
    title: dto.title,
    description: dto.description ?? '',
    icon: dto.icon ?? 'info',
    sortOrder: dto.sort_order,
    isActive: dto.is_active === true,
    templateCount: dto.template_count ?? 0,
    templates: (dto.templates ?? []).map(toTemplate),
  };
}

/** Ответ сервера -> проект. */
function toProject(dto: ServiceDeskProjectDto): ServiceDeskProject {
  return {
    id: dto.id,
    title: dto.title,
    authorFullName: dto.author_full_name ?? '',
    createdAt: dto.created_at,
    requestCount: dto.request_count ?? 0,
  };
}

/** Ответ сервера -> вложение. */
function toFile(dto: ServiceDeskFileDto): ServiceDeskFile {
  return {
    id: dto.id,
    requestId: dto.request_id,
    fileName: dto.file_name,
    mimeType: dto.mime_type,
    size: dto.size,
    createdAt: dto.created_at,
    messageId: dto.message_id ?? null,
    userId: dto.user_id ?? null,
    userFullName: dto.user_full_name ?? '',
  };
}

/** Ответ сервера -> сообщение чата. */
function toMessage(dto: ServiceDeskMessageDto): ServiceDeskMessage {
  return {
    id: dto.id,
    requestId: dto.request_id,
    userId: dto.user_id ?? null,
    userFullName: dto.user_full_name ?? '',
    text: dto.text ?? '',
    createdAt: dto.created_at,
    files: (dto.files ?? []).map(toFile),
  };
}

/** Ответ сервера -> заявка. */
function toRequest(dto: ServiceDeskRequestDto): ServiceDeskRequest {
  return {
    id: dto.id,
    number: dto.number,
    numberLabel: dto.number_label,
    title: dto.title,
    description: dto.description ?? '',
    directionId: dto.direction_id,
    directionTitle: dto.direction_title ?? '',
    directionIcon: dto.direction_icon ?? 'info',
    requestTypeId: dto.request_type_id ?? null,
    requestTypeTitle: dto.request_type_title ?? '',
    projectId: dto.project_id ?? null,
    projectTitle: dto.project_title ?? '',
    statusCode: dto.status_code,
    statusTitle: dto.status_title,
    statusRole: dto.status_role ?? null,
    statusSlaRunning: dto.status_sla_running !== false,
    slaReactionValue: dto.sla_reaction_value ?? null,
    slaReactionUnit: dto.sla_reaction_unit ?? null,
    slaResolutionValue: dto.sla_resolution_value ?? null,
    slaResolutionUnit: dto.sla_resolution_unit ?? null,
    reactionDueAt: dto.reaction_due_at ?? null,
    resolutionDueAt: dto.resolution_due_at ?? null,
    reactionAt: dto.reaction_at ?? null,
    resolutionPausedMs: dto.resolution_paused_ms ?? 0,
    initiatorUserId: dto.initiator_user_id,
    initiatorFullName: dto.initiator_full_name,
    assigneeUserId: dto.assignee_user_id ?? null,
    assigneeFullName: dto.assignee_full_name ?? '',
    observers: (dto.observers ?? []).map((item) => ({
      userId: item.user_id,
      fullName: item.full_name,
    })),
    nextStatuses: (dto.next_statuses ?? []).map((item) => ({
      id: item.id,
      title: item.title,
      requiresComment: item.requires_comment,
    })),
    createdAt: dto.created_at,
    files: (dto.files ?? []).map(toFile),
    ...(dto.history === undefined
      ? {}
      : {
          history: dto.history.map((entry) => ({
            id: entry.id,
            action: entry.action,
            description: entry.description,
            createdAt: entry.created_at,
            userFullName: entry.user_full_name,
          })),
        }),
  };
}

/** Ссылка на вложение: картинки открываются на просмотр, файлы скачиваются. */
export function serviceDeskFileUrl(id: string, download = false): string {
  return `${API_BASE}/service-desk/files/${encodeURIComponent(id)}${download ? '?download=1' : ''}`;
}

/** Направления: форма получает активные, настройки — все вместе с шаблонами. */
export async function fetchServiceDeskDirections(
  { settings = false }: { settings?: boolean } = {},
  signal?: AbortSignal,
): Promise<ServiceDeskDirection[]> {
  const query = settings ? '?settings=1' : '';
  const dto = await request<{ items: ServiceDeskDirectionDto[] }>(
    `/service-desk/directions${query}`,
    { signal },
  );
  return (dto.items ?? []).map(toDirection);
}

/** Создание направления. */
export async function createServiceDeskDirection(
  payload: { title: string; description: string; icon: string },
  signal?: AbortSignal,
): Promise<ServiceDeskDirection> {
  const dto = await request<ServiceDeskDirectionDto>('/service-desk/directions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  return toDirection({ ...dto, templates: [] });
}

/** Правка направления: название, описание, иконка, активность. */
export async function updateServiceDeskDirection(
  id: string,
  payload: { title?: string; description?: string; icon?: string; is_active?: boolean },
  signal?: AbortSignal,
): Promise<ServiceDeskDirection> {
  const dto = await request<ServiceDeskDirectionDto>(
    `/service-desk/directions/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
  );
  return toDirection({ ...dto, templates: [] });
}

/** Новый порядок направлений: перетаскивание строк. */
export async function reorderServiceDeskDirections(
  ids: string[],
  signal?: AbortSignal,
): Promise<void> {
  await request('/service-desk/directions/order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids }),
    signal,
  });
}

/** Удаление направления вместе с шаблонами: заявки направления удалить не дают. */
export async function deleteServiceDeskDirection(
  id: string,
  signal?: AbortSignal,
): Promise<void> {
  await request(`/service-desk/directions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    signal,
  });
}

/** Добавление шаблона направления: тип запроса может быть не задан. */
export async function createServiceDeskTemplate(
  directionId: string,
  title: string,
  requestTypeId: string | null = null,
  signal?: AbortSignal,
): Promise<ServiceDeskTemplate> {
  const dto = await request<ServiceDeskTemplateDto>(
    `/service-desk/directions/${encodeURIComponent(directionId)}/templates`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, request_type_id: requestTypeId }),
      signal,
    },
  );
  return toTemplate(dto);
}

/** Правка шаблона: название, активность и тип запроса. */
export async function updateServiceDeskTemplate(
  id: string,
  payload: { title?: string; is_active?: boolean; requestTypeId?: string | null },
  signal?: AbortSignal,
): Promise<ServiceDeskTemplate> {
  const dto = await request<ServiceDeskTemplateDto>(
    `/service-desk/templates/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: payload.title,
        is_active: payload.is_active,
        ...(payload.requestTypeId === undefined ? {} : { request_type_id: payload.requestTypeId }),
      }),
      signal,
    },
  );
  return toTemplate(dto);
}

/** Удаление шаблона направления. */
export async function deleteServiceDeskTemplate(id: string, signal?: AbortSignal): Promise<void> {
  await request(`/service-desk/templates/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    signal,
  });
}

/** Новый порядок шаблонов направления. */
export async function reorderServiceDeskTemplates(
  directionId: string,
  ids: string[],
  signal?: AbortSignal,
): Promise<void> {
  await request(`/service-desk/directions/${encodeURIComponent(directionId)}/templates/order`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids }),
    signal,
  });
}

/** Типы запросов: форма получает активные, настройки — все со счётчиком шаблонов. */
export async function fetchServiceDeskRequestTypes(
  { settings = false }: { settings?: boolean } = {},
  signal?: AbortSignal,
): Promise<ServiceDeskRequestType[]> {
  const query = settings ? '?settings=1' : '';
  const dto = await request<{ items: ServiceDeskRequestTypeDto[] }>(
    `/service-desk/request-types${query}`,
    { signal },
  );
  return (dto.items ?? []).map(toRequestType);
}

/** Создание типа запроса. */
export async function createServiceDeskRequestType(
  payload: { title: string },
  signal?: AbortSignal,
): Promise<ServiceDeskRequestType> {
  const dto = await request<ServiceDeskRequestTypeDto>('/service-desk/request-types', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  return toRequestType(dto);
}

/** Правка типа запроса: название и активность. */
export async function updateServiceDeskRequestType(
  id: string,
  payload: { title?: string; is_active?: boolean },
  signal?: AbortSignal,
): Promise<ServiceDeskRequestType> {
  const dto = await request<ServiceDeskRequestTypeDto>(
    `/service-desk/request-types/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
  );
  return toRequestType(dto);
}

/** Удаление типа запроса: используемый в шаблонах тип удалить нельзя. */
export async function deleteServiceDeskRequestType(
  id: string,
  signal?: AbortSignal,
): Promise<void> {
  await request(`/service-desk/request-types/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    signal,
  });
}

/** Новый порядок типов запросов: перетаскивание строк. */
export async function reorderServiceDeskRequestTypes(
  ids: string[],
  signal?: AbortSignal,
): Promise<void> {
  await request('/service-desk/request-types/order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids }),
    signal,
  });
}

/** Список заявок: состав строк определяет сервер по функции видимости. */
export async function fetchServiceDeskRequests(
  filters: ServiceDeskRequestFilters,
  signal?: AbortSignal,
): Promise<ServiceDeskRequest[]> {
  const params = new URLSearchParams({
    search: filters.search,
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
  });
  if (filters.directions.length > 0) params.set('directions', filters.directions.join(','));
  if (filters.statuses.length > 0) params.set('statuses', filters.statuses.join(','));
  const dto = await request<{ items: ServiceDeskRequestDto[] }>(
    `/service-desk/requests?${params.toString()}`,
    { signal },
  );
  return (dto.items ?? []).map(toRequest);
}

/** Названия статусов заявок для отбора списка. */
export async function fetchServiceDeskStatuses(signal?: AbortSignal): Promise<string[]> {
  const dto = await request<{ items: string[] }>('/service-desk/statuses', { signal });
  return dto.items ?? [];
}

/** Число новых заявок, видимых пользователю: статус «Новая». */
export async function fetchServiceDeskNewRequestsCount(signal?: AbortSignal): Promise<number> {
  const dto = await request<{ count: number }>('/service-desk/requests/new-count', { signal });
  return dto.count ?? 0;
}

/** Список проектов: доступен тем, кто видит все заявки. */
export async function fetchServiceDeskProjects(signal?: AbortSignal): Promise<ServiceDeskProject[]> {
  const dto = await request<{ items: ServiceDeskProjectDto[] }>('/service-desk/projects', { signal });
  return (dto.items ?? []).map(toProject);
}

/** Создание проекта: наименование до 200 символов, без дублей по названию. */
export async function createServiceDeskProject(
  payload: { title: string },
  signal?: AbortSignal,
): Promise<ServiceDeskProject> {
  const dto = await request<ServiceDeskProjectDto>('/service-desk/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  return toProject(dto);
}

/** Страница проекта: проект и его заявки, видимые пользователю. */
export async function fetchServiceDeskProjectPage(
  id: string,
  signal?: AbortSignal,
): Promise<{ project: ServiceDeskProject; requests: ServiceDeskRequest[] }> {
  const dto = await request<ServiceDeskProjectDto & { requests?: ServiceDeskRequestDto[] }>(
    `/service-desk/projects/${encodeURIComponent(id)}`,
    { signal },
  );
  return {
    project: toProject(dto),
    requests: (dto.requests ?? []).map(toRequest),
  };
}

/** Смена проекта заявки: доступна тем, кто видит все заявки. */
export async function updateServiceDeskTicketProject(
  id: string,
  projectId: string | null,
  signal?: AbortSignal,
): Promise<ServiceDeskRequest> {
  const dto = await request<ServiceDeskRequestDto>(
    `/service-desk/requests/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project_id: projectId }),
      signal,
    },
  );
  return toRequest(dto);
}

/** Календарь года: настройки рабочего времени и исключения. */
export async function fetchServiceDeskCalendar(
  year: number,
  signal?: AbortSignal,
): Promise<{
  settings: ServiceDeskCalendarSettings;
  year: number;
  seeded: boolean;
  items: ServiceDeskCalendarException[];
}> {
  const dto = await request<ServiceDeskCalendarDto>(`/service-desk/calendar?year=${year}`, { signal });
  return {
    settings: {
      workdays: String(dto.settings?.workdays ?? '')
        .split(',')
        .map((part) => Number.parseInt(part, 10))
        .filter((n) => Number.isFinite(n)),
      dayStart: dto.settings?.day_start ?? '09:00',
      dayEnd: dto.settings?.day_end ?? '18:00',
      timezone: dto.settings?.timezone ?? 'Europe/Minsk',
    },
    year: dto.year,
    seeded: dto.seeded === true,
    items: (dto.items ?? []).map((item) => ({
      id: item.id,
      date: item.date,
      kind: item.kind === 'workday' ? 'workday' : 'holiday',
      title: item.title,
      isSystem: item.is_system === true,
      isActive: item.is_active === true,
      generated: item.generated === true,
    })),
  };
}

/** Сохранение настроек рабочего времени. */
export async function updateServiceDeskCalendarSettings(
  payload: { workdays: number[]; dayStart: string; dayEnd: string },
  signal?: AbortSignal,
): Promise<void> {
  await request('/service-desk/calendar', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      workdays: payload.workdays,
      day_start: payload.dayStart,
      day_end: payload.dayEnd,
    }),
    signal,
  });
}

/** Добавление исключений календаря (период — одна запись на день). */
export async function createServiceDeskCalendarException(
  payload: { dateFrom: string; dateTo: string; kind: 'holiday' | 'workday'; title: string },
  signal?: AbortSignal,
): Promise<void> {
  await request('/service-desk/calendar/exceptions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      date_from: payload.dateFrom,
      date_to: payload.dateTo,
      kind: payload.kind,
      title: payload.title,
    }),
    signal,
  });
}

/** Правка исключения календаря. */
export async function updateServiceDeskCalendarException(
  id: string,
  payload: { kind?: 'holiday' | 'workday'; title?: string; is_active?: boolean },
  signal?: AbortSignal,
): Promise<void> {
  await request(`/service-desk/calendar/exceptions/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
}

/** Удаление исключения календаря. */
export async function deleteServiceDeskCalendarException(
  id: string,
  signal?: AbortSignal,
): Promise<void> {
  await request(`/service-desk/calendar/exceptions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    signal,
  });
}

/** Ответ сервера -> статус типа. */
function toStatus(dto: ServiceDeskStatusDto): ServiceDeskStatus {
  return {
    id: dto.id,
    requestTypeId: dto.request_type_id,
    title: dto.title,
    sortOrder: dto.sort_order,
    isActive: dto.is_active === true,
    slaRunning: dto.sla_running === true,
    role: (dto.role as ServiceDeskStatusRole) ?? 'intermediate',
    requiresComment: dto.requires_comment === true,
    nextStatusIds: Array.isArray(dto.next_status_ids) ? dto.next_status_ids : [],
  };
}

/** Ответ сервера -> SLA типа. */
function toSla(dto: ServiceDeskTypeSlaDto): ServiceDeskTypeSla {
  const unit = (value: string | null): 'hours' | 'days' | null =>
    value === 'hours' || value === 'days' ? value : null;
  return {
    reactionValue: dto.reaction_value ?? null,
    reactionUnit: unit(dto.reaction_unit),
    resolutionValue: dto.resolution_value ?? null,
    resolutionUnit: unit(dto.resolution_unit),
    autoCloseDays: dto.auto_close_days ?? null,
  };
}

/** Страница типа: тип, его SLA и статусы. */
export async function fetchServiceDeskRequestTypePage(
  id: string,
  signal?: AbortSignal,
): Promise<{ item: ServiceDeskRequestType; sla: ServiceDeskTypeSla; statuses: ServiceDeskStatus[] }> {
  const dto = await request<{
    item: ServiceDeskRequestTypeDto;
    sla: ServiceDeskTypeSlaDto;
    statuses: ServiceDeskStatusDto[];
  }>(`/service-desk/request-types/${encodeURIComponent(id)}`, { signal });
  return {
    item: toRequestType(dto.item),
    sla: toSla(dto.sla),
    statuses: (dto.statuses ?? []).map(toStatus),
  };
}

/** Сохранение SLA типа запроса. */
export async function updateServiceDeskTypeSla(
  id: string,
  payload: {
    reactionValue: number | null;
    reactionUnit: 'hours' | 'days' | null;
    resolutionValue: number | null;
    resolutionUnit: 'hours' | 'days' | null;
    autoCloseDays: number | null;
  },
  signal?: AbortSignal,
): Promise<ServiceDeskTypeSla> {
  const dto = await request<ServiceDeskTypeSlaDto>(
    `/service-desk/request-types/${encodeURIComponent(id)}/sla`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reaction_value: payload.reactionValue,
        reaction_unit: payload.reactionUnit,
        resolution_value: payload.resolutionValue,
        resolution_unit: payload.resolutionUnit,
        auto_close_days: payload.autoCloseDays,
      }),
      signal,
    },
  );
  return toSla(dto);
}

/** Создание статуса типа. */
export async function createServiceDeskStatus(
  typeId: string,
  payload: {
    title: string;
    slaRunning: boolean;
    role: ServiceDeskStatusRole;
    requiresComment: boolean;
    nextStatusIds: string[];
  },
  signal?: AbortSignal,
): Promise<ServiceDeskStatus> {
  const dto = await request<ServiceDeskStatusDto>(
    `/service-desk/request-types/${encodeURIComponent(typeId)}/statuses`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: payload.title,
        sla_running: payload.slaRunning,
        role: payload.role,
        requires_comment: payload.requiresComment,
        next_status_ids: payload.nextStatusIds,
      }),
      signal,
    },
  );
  return toStatus(dto);
}

/** Правка статуса. */
export async function updateServiceDeskStatus(
  id: string,
  payload: {
    title?: string;
    is_active?: boolean;
    slaRunning?: boolean;
    role?: ServiceDeskStatusRole;
    requiresComment?: boolean;
    nextStatusIds?: string[];
  },
  signal?: AbortSignal,
): Promise<ServiceDeskStatus> {
  const dto = await request<ServiceDeskStatusDto>(`/service-desk/statuses/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: payload.title,
      is_active: payload.is_active,
      sla_running: payload.slaRunning,
      role: payload.role,
      requires_comment: payload.requiresComment,
      next_status_ids: payload.nextStatusIds,
    }),
    signal,
  });
  return toStatus(dto);
}

/** Удаление статуса. */
export async function deleteServiceDeskStatus(id: string, signal?: AbortSignal): Promise<void> {
  await request(`/service-desk/statuses/${encodeURIComponent(id)}`, { method: 'DELETE', signal });
}

/** Новый порядок статусов типа. */
export async function reorderServiceDeskStatuses(
  typeId: string,
  ids: string[],
  signal?: AbortSignal,
): Promise<void> {
  await request(`/service-desk/request-types/${encodeURIComponent(typeId)}/statuses/order`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids }),
    signal,
  });
}

/** Новая заявка: направление, наименование, описание, инициатор и вложения. */
export async function createServiceDeskRequest(
  payload: {
    directionId: string;
    title: string;
    description: string;
    /** Инициатор: не передан — им становится создающий заявку. */
    initiatorUserId?: string | null;
    /** Тип запроса: задают только руководители Service Desk. */
    requestTypeId?: string | null;
    /** Наблюдатели: инициатор может добавить их при создании заявки. */
    observerIds?: string[];
    files: ServiceDeskUploadFile[];
  },
  signal?: AbortSignal,
): Promise<ServiceDeskRequest> {
  const dto = await request<ServiceDeskRequestDto>('/service-desk/requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      direction_id: payload.directionId,
      title: payload.title,
      description: payload.description,
      initiator_user_id: payload.initiatorUserId ?? null,
      request_type_id: payload.requestTypeId ?? null,
      observer_ids: payload.observerIds ?? [],
      files: payload.files.map((file) => ({
        file_name: file.fileName,
        mime_type: file.mimeType,
        data_base64: file.dataBase64,
      })),
    }),
    signal,
  });
  return toRequest(dto);
}

/** Карточка заявки: чужая заявка недоступна — сервер отвечает «Нет доступа». */
export async function fetchServiceDeskRequest(
  id: string,
  signal?: AbortSignal,
): Promise<ServiceDeskRequest> {
  const dto = await request<ServiceDeskRequestDto>(
    `/service-desk/requests/${encodeURIComponent(id)}`,
    { signal },
  );
  return toRequest(dto);
}

/** Смена типа запроса у заявки: доступна руководителям Service Desk. */
export async function updateServiceDeskTicketType(
  id: string,
  requestTypeId: string | null,
  signal?: AbortSignal,
): Promise<ServiceDeskRequest> {
  const dto = await request<ServiceDeskRequestDto>(
    `/service-desk/requests/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ request_type_id: requestTypeId }),
      signal,
    },
  );
  return toRequest(dto);
}

/** Исполнитель заявки: назначение или снятие. */
export async function updateServiceDeskTicketAssignee(
  id: string,
  assigneeUserId: string | null,
  signal?: AbortSignal,
): Promise<ServiceDeskRequest> {
  const dto = await request<ServiceDeskRequestDto>(
    `/service-desk/requests/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ assignee_user_id: assigneeUserId }),
      signal,
    },
  );
  return toRequest(dto);
}

/** Смена статуса заявки: только по «Следующим» статусам её типа. */
export async function updateServiceDeskTicketStatus(
  id: string,
  statusId: string,
  comment: string | null,
  signal?: AbortSignal,
): Promise<ServiceDeskRequest> {
  const dto = await request<ServiceDeskRequestDto>(
    `/service-desk/requests/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status_id: statusId, comment: comment ?? null }),
      signal,
    },
  );
  return toRequest(dto);
}

/** Добавление вложений к существующей заявке. */
export async function addServiceDeskRequestFiles(
  id: string,
  files: ServiceDeskUploadFile[],
  signal?: AbortSignal,
): Promise<ServiceDeskRequest> {
  const dto = await request<ServiceDeskRequestDto>(
    `/service-desk/requests/${encodeURIComponent(id)}/files`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        files: files.map((file) => ({
          file_name: file.fileName,
          mime_type: file.mimeType,
          data_base64: file.dataBase64,
        })),
      }),
      signal,
    },
  );
  return toRequest(dto);
}

/** Добавление наблюдателей заявки. */
export async function addServiceDeskObservers(
  id: string,
  userIds: string[],
  signal?: AbortSignal,
): Promise<ServiceDeskRequest> {
  const dto = await request<ServiceDeskRequestDto>(
    `/service-desk/requests/${encodeURIComponent(id)}/observers`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_ids: userIds }),
      signal,
    },
  );
  return toRequest(dto);
}

/** Удаление наблюдателя заявки. */
export async function removeServiceDeskObserver(
  id: string,
  userId: string,
  signal?: AbortSignal,
): Promise<ServiceDeskRequest> {
  const dto = await request<ServiceDeskRequestDto>(
    `/service-desk/requests/${encodeURIComponent(id)}/observers/${encodeURIComponent(userId)}`,
    { method: 'DELETE', signal },
  );
  return toRequest(dto);
}

/** Сообщения чата заявки: доступны всем участникам. */
export async function fetchServiceDeskMessages(
  id: string,
  signal?: AbortSignal,
): Promise<ServiceDeskMessage[]> {
  const dto = await request<{ items: ServiceDeskMessageDto[] }>(
    `/service-desk/requests/${encodeURIComponent(id)}/messages`,
    { signal },
  );
  return (dto.items ?? []).map(toMessage);
}

/** Отправка сообщения чата: текст и вложения отправляются одной операцией. */
export async function sendServiceDeskMessage(
  id: string,
  payload: { text: string; files: ServiceDeskUploadFile[] },
  signal?: AbortSignal,
): Promise<ServiceDeskMessage> {
  const dto = await request<ServiceDeskMessageDto>(
    `/service-desk/requests/${encodeURIComponent(id)}/messages`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: payload.text,
        files: payload.files.map((file) => ({
          file_name: file.fileName,
          mime_type: file.mimeType,
          data_base64: file.dataBase64,
        })),
      }),
      signal,
    },
  );
  return toMessage(dto);
}
