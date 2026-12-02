/**
 * Service Desk: модели интерфейса и ответы сервера.
 * Контракт повторяет остальные разделы: сервер — snake_case, интерфейс — camelCase.
 */

/** Признак «Service Desk» пользователя. */
export type ServiceDeskRole = 'none' | 'it' | 'full';

/** Пользователь в настройках Service Desk. */
export interface ServiceDeskUser {
  id: string;
  fullName: string;
  sdRole: ServiceDeskRole;
}

/** Ответ сервера: пользователь с признаком «Service Desk». */
export interface ServiceDeskUserDto {
  id: string;
  full_name: string;
  sd_role: ServiceDeskRole;
}

/** Коды справочников Service Desk. */
export type ServiceDeskCatalogKind =
  | 'ticket_type'
  | 'status'
  | 'platform'
  | 'section'
  | 'equipment_kind'
  | 'work_kind';

/** Значение справочника Service Desk. */
export interface ServiceDeskCatalogItem {
  id: string;
  kind: ServiceDeskCatalogKind;
  code: string;
  title: string;
  sortOrder: number;
  isActive: boolean;
  /** Цвет статуса: только у справочника «Статусы». */
  color: string | null;
  /** Платформа раздела или модуля: только у справочника «Разделы и модули». */
  platformId: string | null;
  /** Группа статуса: начало, работа, пауза или итог. */
  group: string | null;
  /** Влияние статуса на SLA: идёт, пауза или стоп. */
  sla: string | null;
}

/** Ответ сервера: значение справочника. */
export interface ServiceDeskCatalogItemDto {
  id: string;
  kind: ServiceDeskCatalogKind;
  code: string;
  title: string;
  sort_order: number;
  is_active: boolean;
  color: string | null;
  platform_id: string | null;
  group: string | null;
  sla: string | null;
}

/** Цель SLA: реакция (общая) или решение по типу заявки. */
export interface ServiceDeskSlaGoal {
  id: string;
  scope: 'reaction' | 'solution';
  ticketTypeCode: string | null;
  hours: number;
}

/** Цепочка рабочих статусов типа заявки. */
export interface ServiceDeskChain {
  ticketTypeCode: string;
  statusCodes: string[];
}

/** Настройки рабочего календаря и SLA. */
export interface ServiceDeskSettings {
  workday: { start: string; end: string } | null;
  weekdays: number[] | null;
  timezone: string | null;
  riskThreshold: number;
}

/** Ответ сервера: справочники, цели SLA, настройки и цепочки. */
export interface ServiceDeskCatalogsDto {
  ticket_types: ServiceDeskCatalogItemDto[];
  statuses: ServiceDeskCatalogItemDto[];
  platforms: ServiceDeskCatalogItemDto[];
  sections: ServiceDeskCatalogItemDto[];
  equipment_kinds: ServiceDeskCatalogItemDto[];
  work_kinds: ServiceDeskCatalogItemDto[];
  sla_goals: { id: string; scope: 'reaction' | 'solution'; ticket_type_code: string | null; hours: number }[];
  settings: {
    workday: { start: string; end: string } | null;
    weekdays: number[] | null;
    timezone: string | null;
    risk_threshold: number;
  };
  chains: { ticket_type_code: string; status_codes: string[] }[];
}

/** Справочники Service Desk для интерфейса. */
export interface ServiceDeskCatalogs {
  ticketTypes: ServiceDeskCatalogItem[];
  statuses: ServiceDeskCatalogItem[];
  platforms: ServiceDeskCatalogItem[];
  sections: ServiceDeskCatalogItem[];
  equipmentKinds: ServiceDeskCatalogItem[];
  workKinds: ServiceDeskCatalogItem[];
  slaGoals: ServiceDeskSlaGoal[];
  settings: ServiceDeskSettings;
  chains: ServiceDeskChain[];
}

/** Исключение рабочего календаря. */
export interface ServiceDeskCalendarException {
  id: string;
  date: string;
  kind: 'off' | 'work';
  startTime: string | null;
  endTime: string | null;
  title: string;
  source: string;
}

/** Ответ сервера: исключение календаря. */
export interface ServiceDeskCalendarExceptionDto {
  id: string;
  date: string;
  kind: 'off' | 'work';
  start_time: string | null;
  end_time: string | null;
  title: string;
  source: string;
}

/** Тело запроса исключения рабочего календаря. */
export interface ServiceDeskCalendarPayload {
  date: string;
  kind: 'off' | 'work';
  start_time: string | null;
  end_time: string | null;
  title: string;
}

/** Запись журнала изменений настроек Service Desk. */
export interface ServiceDeskJournalEntry {
  id: string;
  entity: string;
  action: string;
  description: string;
  userFullName: string;
  createdAt: string;
  changes: { field: string; before: string; after: string }[];
}

/** Вложение заявки или комментария. */
export interface ServiceDeskAttachment {
  id: string;
  ticketId: string;
  commentId: string | null;
  fileName: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

/** Ответ сервера: вложение. */
export interface ServiceDeskAttachmentDto {
  id: string;
  ticket_id: string;
  comment_id: string | null;
  file_name: string;
  mime_type: string;
  size: number;
  created_at: string;
}

/** Файл, подготовленный к отправке: содержимое в base64. */
export interface ServiceDeskUploadFile {
  fileName: string;
  mimeType: string;
  dataBase64: string;
}

/** Состояние индикатора SLA. */
export type ServiceDeskSlaState =
  | 'run'
  | 'risk'
  | 'pause'
  | 'violated'
  | 'met'
  | 'met_late'
  | 'none';

/** Индикатор одной цели SLA: реакция или решение. */
export interface ServiceDeskSlaIndicator {
  state: ServiceDeskSlaState;
  goalHours: number | null;
  dueAt: string | null;
  remainingHours: number | null;
  overdueHours: number;
}

/** SLA заявки: индикаторы реакции и решения и номер цикла. */
export interface ServiceDeskSla {
  reaction: ServiceDeskSlaIndicator;
  solution: ServiceDeskSlaIndicator;
  cycle: number;
}

/** Ответ сервера: SLA заявки. */
export interface ServiceDeskSlaDto {
  reaction: {
    state: ServiceDeskSlaState;
    goal_hours: number | null;
    due_at: string | null;
    remaining_hours: number | null;
    overdue_hours: number;
  };
  solution: {
    state: ServiceDeskSlaState;
    goal_hours: number | null;
    due_at: string | null;
    remaining_hours: number | null;
    overdue_hours: number;
  };
  cycle: number;
}

/** Заявка Service Desk. */
export interface ServiceDeskTicket {
  id: string;
  number: number;
  numberLabel: string;
  title: string;
  description: string;
  initiatorUserId: string;
  initiatorFullName: string;
  statusCode: string;
  statusTitle: string;
  statusGroup: string;
  statusColor: string | null;
  responsibleUserId: string | null;
  responsibleFullName: string | null;
  projectId: string | null;
  projectTitle: string | null;
  ticketTypeCode: string | null;
  ticketTypeTitle: string | null;
  platformCode: string | null;
  platformTitle: string | null;
  sectionCode: string | null;
  sectionTitle: string | null;
  equipmentKindCode: string | null;
  equipmentKindTitle: string | null;
  workKindCode: string | null;
  workKindTitle: string | null;
  location: string | null;
  inventoryNumber: string | null;
  subjectType: string | null;
  subjectId: string | null;
  plannedDueAt: string | null;
  plannedDueManual: boolean;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Сколько дней заявка в работе: приходит только в списке. */
  ageDays: number;
  /** Вложения заявки: приходят в карточке. */
  attachments: ServiceDeskAttachment[];
  /** Индикаторы SLA: реакция и решение. */
  sla: ServiceDeskSla;
}

/** Ответ сервера: заявка. */
export interface ServiceDeskTicketDto {
  id: string;
  number: number;
  number_label: string;
  title: string;
  description: string;
  initiator_user_id: string;
  initiator_full_name: string;
  status_code: string;
  status_title: string;
  status_group: string;
  status_color: string | null;
  responsible_user_id: string | null;
  responsible_full_name: string | null;
  project_id: string | null;
  project_title: string | null;
  ticket_type_code: string | null;
  ticket_type_title: string | null;
  platform_code: string | null;
  platform_title: string | null;
  section_code: string | null;
  section_title: string | null;
  equipment_kind_code: string | null;
  equipment_kind_title: string | null;
  work_kind_code: string | null;
  work_kind_title: string | null;
  location: string | null;
  inventory_number: string | null;
  subject_type: string | null;
  subject_id: string | null;
  planned_due_at: string | null;
  planned_due_manual: boolean;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
  age_days?: number;
  /** Вложения заявки: приходят в карточке. */
  attachments?: ServiceDeskAttachmentDto[];
  /** SLA заявки: индикаторы реакции и решения. */
  sla?: ServiceDeskSlaDto;
}

/** Комментарий заявки. */
export interface ServiceDeskComment {
  id: string;
  ticketId: string;
  authorUserId: string;
  authorFullName: string;
  text: string;
  edited: boolean;
  createdAt: string;
  attachments: ServiceDeskAttachment[];
  mentions: { userId: string; fullName: string }[];
}

/** Запись истории заявки. */
export interface ServiceDeskTicketHistoryEntry {
  id: string;
  action: string;
  description: string;
  userFullName: string;
  createdAt: string;
  changes: { field: string; before: string; after: string }[];
}

/** Наблюдатель заявки. */
export interface ServiceDeskTicketObserver {
  userId: string;
  fullName: string;
  createdAt: string;
}

/** Проект Service Desk. */
export interface ServiceDeskProject {
  id: string;
  title: string;
  code: string;
  description: string;
  state: 'active' | 'archived';
  createdAt: string;
  updatedAt: string;
}

/** Статус подзадачи заявки. */
export type ServiceDeskSubtaskStatus = 'new' | 'in_progress' | 'done' | 'cancelled';

/** Подзадача заявки. */
export interface ServiceDeskSubtask {
  id: string;
  ticketId: string;
  title: string;
  description: string;
  responsibleUserId: string;
  responsibleFullName: string;
  status: ServiceDeskSubtaskStatus;
  statusTitle: string;
  plannedDueAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Ответ сервера: подзадача. */
export interface ServiceDeskSubtaskDto {
  id: string;
  ticket_id: string;
  title: string;
  description: string;
  responsible_user_id: string;
  responsible_full_name: string;
  status: ServiceDeskSubtaskStatus;
  status_title: string;
  planned_due_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Фильтры списка заявок. */
export interface ServiceDeskTicketFilters {
  search: string;
  project: string;
  type: string;
  platform: string;
  status: string;
  responsible: string;
  initiator: string;
  dateFrom: string;
  dateTo: string;
  /** Быстрый фильтр «Новые без ответственного». */
  unassigned: boolean;
}
