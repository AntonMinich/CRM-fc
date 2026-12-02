/**
 * Клиентская часть обращений к API Service Desk.
 * Контракт повторяет остальные разделы: сервер — snake_case, интерфейс — camelCase.
 */

import type {
  ServiceDeskAttachment,
  ServiceDeskAttachmentDto,
  ServiceDeskCalendarException,
  ServiceDeskCalendarExceptionDto,
  ServiceDeskCalendarPayload,
  ServiceDeskCatalogItem,
  ServiceDeskCatalogItemDto,
  ServiceDeskCatalogKind,
  ServiceDeskCatalogs,
  ServiceDeskCatalogsDto,
  ServiceDeskComment,
  ServiceDeskJournalEntry,
  ServiceDeskProject,
  ServiceDeskRole,
  ServiceDeskSlaDto,
  ServiceDeskSubtask,
  ServiceDeskSubtaskDto,
  ServiceDeskTicket,
  ServiceDeskTicketDto,
  ServiceDeskTicketFilters,
  ServiceDeskTicketHistoryEntry,
  ServiceDeskTicketObserver,
  ServiceDeskUploadFile,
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

/** Ответ сервера -> индикатор SLA. */
function toSlaIndicator(dto: ServiceDeskSlaDto['reaction'] | undefined) {
  return {
    state: dto?.state ?? ('none' as const),
    goalHours: dto?.goal_hours ?? null,
    dueAt: dto?.due_at ?? null,
    remainingHours: dto?.remaining_hours ?? null,
    overdueHours: dto?.overdue_hours ?? 0,
  };
}

/** Ответ сервера -> заявка. */
function toTicket(dto: ServiceDeskTicketDto): ServiceDeskTicket {
  return {
    id: dto.id,
    number: dto.number,
    numberLabel: dto.number_label,
    title: dto.title,
    description: dto.description ?? '',
    initiatorUserId: dto.initiator_user_id,
    initiatorFullName: dto.initiator_full_name,
    statusCode: dto.status_code,
    statusTitle: dto.status_title,
    statusGroup: dto.status_group,
    statusColor: dto.status_color ?? null,
    responsibleUserId: dto.responsible_user_id ?? null,
    responsibleFullName: dto.responsible_full_name ?? null,
    projectId: dto.project_id ?? null,
    projectTitle: dto.project_title ?? null,
    ticketTypeCode: dto.ticket_type_code ?? null,
    ticketTypeTitle: dto.ticket_type_title ?? null,
    platformCode: dto.platform_code ?? null,
    platformTitle: dto.platform_title ?? null,
    sectionCode: dto.section_code ?? null,
    sectionTitle: dto.section_title ?? null,
    equipmentKindCode: dto.equipment_kind_code ?? null,
    equipmentKindTitle: dto.equipment_kind_title ?? null,
    workKindCode: dto.work_kind_code ?? null,
    workKindTitle: dto.work_kind_title ?? null,
    location: dto.location ?? null,
    inventoryNumber: dto.inventory_number ?? null,
    subjectType: dto.subject_type ?? null,
    subjectId: dto.subject_id ?? null,
    plannedDueAt: dto.planned_due_at ?? null,
    plannedDueManual: dto.planned_due_manual === true,
    closedAt: dto.closed_at ?? null,
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
    ageDays: typeof dto.age_days === 'number' ? dto.age_days : 0,
    attachments: (dto.attachments ?? []).map(toAttachment),
    sla: {
      reaction: toSlaIndicator(dto.sla?.reaction),
      solution: toSlaIndicator(dto.sla?.solution),
      cycle: dto.sla?.cycle ?? 1,
    },
  };
}

/** Ответ сервера -> вложение. */
function toAttachment(dto: ServiceDeskAttachmentDto): ServiceDeskAttachment {
  return {
    id: dto.id,
    ticketId: dto.ticket_id,
    commentId: dto.comment_id ?? null,
    fileName: dto.file_name,
    mimeType: dto.mime_type,
    size: dto.size,
    createdAt: dto.created_at,
  };
}

/** Ссылка на файл заявки: открывается в браузере или скачивается. */
export function attachmentUrl(id: string, download = false): string {
  return `${API_BASE}/service-desk/attachments/${encodeURIComponent(id)}${download ? '?download=1' : ''}`;
}

/** Параметры строки запроса для фильтров списка заявок. */
function ticketParams(filters: ServiceDeskTicketFilters): URLSearchParams {
  const params = new URLSearchParams({
    search: filters.search,
    project: filters.project,
    type: filters.type,
    platform: filters.platform,
    status: filters.status,
    responsible: filters.responsible,
    initiator: filters.initiator,
  });
  if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
  if (filters.dateTo) params.set('dateTo', filters.dateTo);
  if (filters.unassigned) params.set('unassigned', 'true');
  return params;
}

/** Список заявок: состав строк определяет сервер по функции видимости. */
export async function fetchServiceDeskTickets(
  filters: ServiceDeskTicketFilters,
  signal?: AbortSignal,
): Promise<ServiceDeskTicket[]> {
  const dto = await request<{ items: ServiceDeskTicketDto[] }>(
    `/service-desk/tickets?${ticketParams(filters).toString()}`,
    { signal },
  );
  return (dto.items ?? []).map(toTicket);
}

/** Карточка заявки: чужая заявка недоступна — сервер отвечает «Нет доступа». */
export async function fetchServiceDeskTicket(
  id: string,
  signal?: AbortSignal,
): Promise<ServiceDeskTicket> {
  return toTicket(
    await request<ServiceDeskTicketDto>(`/service-desk/tickets/${encodeURIComponent(id)}`, {
      signal,
    }),
  );
}

/** Создание заявки: наименование, описание проблемы и вложения. */
export async function createServiceDeskTicket(
  payload: { title: string; description: string; attachments: ServiceDeskUploadFile[] },
  signal?: AbortSignal,
): Promise<ServiceDeskTicket> {
  const dto = await request<ServiceDeskTicketDto>('/service-desk/tickets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: payload.title,
      description: payload.description,
      attachments: payload.attachments.map((file) => ({
        file_name: file.fileName,
        mime_type: file.mimeType,
        data_base64: file.dataBase64,
      })),
    }),
    signal,
  });
  return toTicket(dto);
}

/** Правка заявки: содержание и классификация. */
export async function updateServiceDeskTicket(
  id: string,
  payload: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<ServiceDeskTicket> {
  const dto = await request<ServiceDeskTicketDto>(
    `/service-desk/tickets/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
  );
  return toTicket(dto);
}

/** История заявки: от новых к старым. */
export async function fetchServiceDeskTicketHistory(
  id: string,
  signal?: AbortSignal,
): Promise<ServiceDeskTicketHistoryEntry[]> {
  const dto = await request<{
    items: {
      id: string;
      action: string;
      description: string;
      user_full_name: string;
      created_at: string;
      changes: { field: string; before: string; after: string }[];
    }[];
  }>(`/service-desk/tickets/${encodeURIComponent(id)}/history`, { signal });
  return (dto.items ?? []).map((entry) => ({
    id: entry.id,
    action: entry.action,
    description: entry.description,
    userFullName: entry.user_full_name,
    createdAt: entry.created_at,
    changes: entry.changes ?? [],
  }));
}

/** Ответ сервера -> комментарий. */
function toComment(dto: {
  id: string;
  ticket_id: string;
  author_user_id: string;
  author_full_name: string;
  text: string;
  edited: boolean;
  created_at: string;
  attachments?: ServiceDeskAttachmentDto[];
  mentions?: { user_id: string; full_name: string }[];
}): ServiceDeskComment {
  return {
    id: dto.id,
    ticketId: dto.ticket_id,
    authorUserId: dto.author_user_id,
    authorFullName: dto.author_full_name,
    text: dto.text,
    edited: dto.edited === true,
    createdAt: dto.created_at,
    attachments: (dto.attachments ?? []).map(toAttachment),
    mentions: (dto.mentions ?? []).map((mention) => ({
      userId: mention.user_id,
      fullName: mention.full_name,
    })),
  };
}

/** Комментарии заявки: от старых к новым. */
export async function fetchServiceDeskComments(
  ticketId: string,
  signal?: AbortSignal,
): Promise<ServiceDeskComment[]> {
  const dto = await request<{ items: Parameters<typeof toComment>[0][] }>(
    `/service-desk/tickets/${encodeURIComponent(ticketId)}/comments`,
    { signal },
  );
  return (dto.items ?? []).map(toComment);
}

/** Добавление комментария с вложениями и упоминаниями. */
export async function createServiceDeskComment(
  ticketId: string,
  payload: { text: string; attachments: ServiceDeskUploadFile[]; mentionUserIds: string[] },
  signal?: AbortSignal,
): Promise<ServiceDeskComment> {
  const dto = await request<Parameters<typeof toComment>[0]>(
    `/service-desk/tickets/${encodeURIComponent(ticketId)}/comments`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: payload.text,
        mention_user_ids: payload.mentionUserIds,
        attachments: payload.attachments.map((file) => ({
          file_name: file.fileName,
          mime_type: file.mimeType,
          data_base64: file.dataBase64,
        })),
      }),
      signal,
    },
  );
  return toComment(dto);
}

/** Правка комментария автором. */
export async function updateServiceDeskComment(
  commentId: string,
  text: string,
  signal?: AbortSignal,
): Promise<ServiceDeskComment> {
  const dto = await request<Parameters<typeof toComment>[0]>(
    `/service-desk/comments/${encodeURIComponent(commentId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal,
    },
  );
  return toComment(dto);
}

/** Наблюдатели заявки. */
export async function fetchServiceDeskObservers(
  ticketId: string,
  signal?: AbortSignal,
): Promise<ServiceDeskTicketObserver[]> {
  const dto = await request<{
    items: { user_id: string; full_name: string; created_at: string }[];
  }>(`/service-desk/tickets/${encodeURIComponent(ticketId)}/observers`, { signal });
  return (dto.items ?? []).map((item) => ({
    userId: item.user_id,
    fullName: item.full_name,
    createdAt: item.created_at,
  }));
}

/** Добавление наблюдателя: доступно любому, кто видит заявку. */
export async function addServiceDeskObserver(
  ticketId: string,
  userId: string,
  signal?: AbortSignal,
): Promise<ServiceDeskTicketObserver[]> {
  const dto = await request<{
    items: { user_id: string; full_name: string; created_at: string }[];
  }>(`/service-desk/tickets/${encodeURIComponent(ticketId)}/observers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId }),
    signal,
  });
  return (dto.items ?? []).map((item) => ({
    userId: item.user_id,
    fullName: item.full_name,
    createdAt: item.created_at,
  }));
}

/** Удаление наблюдателя заявки. */
export async function removeServiceDeskObserver(
  ticketId: string,
  userId: string,
  signal?: AbortSignal,
): Promise<ServiceDeskTicketObserver[]> {
  const dto = await request<{
    items: { user_id: string; full_name: string; created_at: string }[];
  }>(
    `/service-desk/tickets/${encodeURIComponent(ticketId)}/observers/${encodeURIComponent(userId)}`,
    { method: 'DELETE', signal },
  );
  return (dto.items ?? []).map((item) => ({
    userId: item.user_id,
    fullName: item.full_name,
    createdAt: item.created_at,
  }));
}

/** Загрузка вложения к заявке отдельным запросом. */
export async function uploadServiceDeskAttachment(
  ticketId: string,
  file: ServiceDeskUploadFile,
  signal?: AbortSignal,
): Promise<ServiceDeskAttachment> {
  const dto = await request<{ item: ServiceDeskAttachmentDto }>('/service-desk/attachments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ticket_id: ticketId,
      file_name: file.fileName,
      mime_type: file.mimeType,
      data_base64: file.dataBase64,
    }),
    signal,
  });
  return toAttachment(dto.item);
}

/** Ответ сервера -> проект. */
function toProject(dto: {
  id: string;
  title: string;
  code: string;
  description: string;
  state: 'active' | 'archived';
  created_at: string;
  updated_at: string;
}): ServiceDeskProject {
  return {
    id: dto.id,
    title: dto.title,
    code: dto.code ?? '',
    description: dto.description ?? '',
    state: dto.state,
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
  };
}

/** Проекты: архивные показываются только по запросу. */
export async function fetchServiceDeskProjects(
  { includeArchived = true }: { includeArchived?: boolean } = {},
  signal?: AbortSignal,
): Promise<ServiceDeskProject[]> {
  const query = includeArchived ? '' : '?includeArchived=false';
  const dto = await request<{ items: Parameters<typeof toProject>[0][] }>(
    `/service-desk/projects${query}`,
    { signal },
  );
  return (dto.items ?? []).map(toProject);
}

/** Создание проекта: доступно любому пользователю. */
export async function createServiceDeskProject(
  payload: { title: string; code: string; description: string },
  signal?: AbortSignal,
): Promise<ServiceDeskProject> {
  const dto = await request<Parameters<typeof toProject>[0]>('/service-desk/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  return toProject(dto);
}

/** Правка проекта и перевод в архив: только полный доступ. */
export async function updateServiceDeskProject(
  id: string,
  payload: { title?: string; code?: string; description?: string; state?: 'active' | 'archived' },
  signal?: AbortSignal,
): Promise<ServiceDeskProject> {
  const dto = await request<Parameters<typeof toProject>[0]>(
    `/service-desk/projects/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
  );
  return toProject(dto);
}

/** Сотрудники Service Desk: признак `it` или `full` — выбираются ответственным. */
export async function fetchServiceDeskStaff(signal?: AbortSignal): Promise<ServiceDeskUser[]> {
  const dto = await request<{ items: ServiceDeskUserDto[] }>('/users', { signal });
  return (dto.items ?? [])
    .filter((user) => user.sd_role === 'it' || user.sd_role === 'full')
    .map(toServiceDeskUser);
}

/** Взятие заявки в работу: классификация, ответственный и первый рабочий статус. */
export async function takeServiceDeskTicket(
  id: string,
  payload: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<ServiceDeskTicket> {
  const dto = await request<ServiceDeskTicketDto>(
    `/service-desk/tickets/${encodeURIComponent(id)}/take`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
  );
  return toTicket(dto);
}

/** Переход заявки: код статуса, подпись и обязательные поля. */
export interface ServiceDeskTransition {
  code: string;
  title: string;
  requires_comment?: boolean;
  requires_ticket?: boolean;
}

/** Допустимые переходы заявки для текущего пользователя. */
export async function fetchServiceDeskTransitions(
  id: string,
  signal?: AbortSignal,
): Promise<ServiceDeskTransition[]> {
  const dto = await request<{ items: ServiceDeskTransition[] }>(
    `/service-desk/tickets/${encodeURIComponent(id)}/transitions`,
    { signal },
  );
  return dto.items ?? [];
}

/** Смена статуса заявки. */
export async function changeServiceDeskStatus(
  id: string,
  payload: { status_code: string; comment?: string | null; duplicate_ticket_id?: string | null },
  signal?: AbortSignal,
): Promise<ServiceDeskTicket> {
  const dto = await request<ServiceDeskTicketDto>(
    `/service-desk/tickets/${encodeURIComponent(id)}/status`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
  );
  return toTicket(dto);
}

/** Смена планового срока вручную: причина обязательна. */
export async function changeServiceDeskTicketDue(
  id: string,
  payload: { planned_due_at: string; reason: string },
  signal?: AbortSignal,
): Promise<ServiceDeskTicket> {
  const dto = await request<ServiceDeskTicketDto>(
    `/service-desk/tickets/${encodeURIComponent(id)}/due`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
  );
  return toTicket(dto);
}

/** Колонка канбана заявок. */
export interface ServiceDeskBoardColumn {
  statusCode: string;
  title: string;
  items: ServiceDeskTicket[];
}

/** Канбан заявок: колонки по статусам выбранного типа. */
export async function fetchServiceDeskBoard(
  filters: ServiceDeskTicketFilters,
  signal?: AbortSignal,
): Promise<ServiceDeskBoardColumn[]> {
  const dto = await request<{
    columns: { status_code: string; title: string; items: ServiceDeskTicketDto[] }[];
  }>(`/service-desk/board?${ticketParams(filters).toString()}`, { signal });
  return (dto.columns ?? []).map((column) => ({
    statusCode: column.status_code,
    title: column.title,
    items: (column.items ?? []).map(toTicket),
  }));
}

/** Ответ сервера -> подзадача. */
function toSubtask(dto: ServiceDeskSubtaskDto): ServiceDeskSubtask {
  return {
    id: dto.id,
    ticketId: dto.ticket_id,
    title: dto.title,
    description: dto.description ?? '',
    responsibleUserId: dto.responsible_user_id,
    responsibleFullName: dto.responsible_full_name,
    status: dto.status,
    statusTitle: dto.status_title,
    plannedDueAt: dto.planned_due_at ?? null,
    closedAt: dto.closed_at ?? null,
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
  };
}

/** Подзадачи заявки: вместе с признаком права на изменение. */
export async function fetchServiceDeskSubtasks(
  ticketId: string,
  signal?: AbortSignal,
): Promise<{ items: ServiceDeskSubtask[]; canManage: boolean }> {
  const dto = await request<{ items: ServiceDeskSubtaskDto[]; can_manage: boolean }>(
    `/service-desk/tickets/${encodeURIComponent(ticketId)}/subtasks`,
    { signal },
  );
  return { items: (dto.items ?? []).map(toSubtask), canManage: dto.can_manage === true };
}

/** Создание подзадачи: тема, описание, ответственный и плановый срок. */
export async function createServiceDeskSubtask(
  ticketId: string,
  payload: {
    title: string;
    description: string;
    responsible_user_id: string;
    planned_due_at: string | null;
  },
  signal?: AbortSignal,
): Promise<ServiceDeskSubtask> {
  const dto = await request<ServiceDeskSubtaskDto>(
    `/service-desk/tickets/${encodeURIComponent(ticketId)}/subtasks`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
  );
  return toSubtask(dto);
}

/** Правка подзадачи и смена её статуса. */
export async function updateServiceDeskSubtask(
  id: string,
  payload: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<ServiceDeskSubtask> {
  const dto = await request<ServiceDeskSubtaskDto>(
    `/service-desk/subtasks/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
  );
  return toSubtask(dto);
}
