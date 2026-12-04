/**
 * Service Desk, первый этап: модели интерфейса и ответы сервера.
 * Контракт как в остальных разделах: сервер — snake_case, интерфейс — camelCase.
 */

/** Шаблон направления; системный «Иное» приходит с `system: true` и без id. */
export interface ServiceDeskTemplate {
  id: string | null;
  directionId: string | null;
  title: string;
  sortOrder: number;
  isActive: boolean;
  system: boolean;
  /** Тип запроса шаблона: пусто — «не выбран». */
  requestTypeId: string | null;
}

/** Ответ сервера: шаблон. */
export interface ServiceDeskTemplateDto {
  id: string | null;
  direction_id: string | null;
  title: string;
  sort_order: number;
  is_active: boolean;
  system: boolean;
  request_type_id?: string | null;
}

/** Тип запроса: справочник настроек Service Desk. */
export interface ServiceDeskRequestType {
  id: string;
  title: string;
  sortOrder: number;
  isActive: boolean;
  /** Сколько шаблонов используют тип. */
  templateCount: number;
  /** Шаблоны, использующие тип: для справки в форме типа. */
  templates: ServiceDeskRequestTypeTemplate[];
}

/** Ответ сервера: тип запроса. */
export interface ServiceDeskRequestTypeDto {
  id: string;
  title: string;
  sort_order: number;
  is_active: boolean;
  template_count: number;
  templates?: {
    id: string;
    title: string;
    direction_id: string;
    direction_title: string;
  }[];
}

/** Шаблон, использующий тип запроса: для справки в форме типа. */
export interface ServiceDeskRequestTypeTemplate {
  id: string;
  title: string;
  directionId: string;
  directionTitle: string;
}

/** Направление с шаблонами. */
export interface ServiceDeskDirection {
  id: string;
  title: string;
  description: string;
  icon: string;
  sortOrder: number;
  isActive: boolean;
  templateCount: number;
  templates: ServiceDeskTemplate[];
}

/** Ответ сервера: направление. */
export interface ServiceDeskDirectionDto {
  id: string;
  title: string;
  description: string;
  icon: string;
  sort_order: number;
  is_active: boolean;
  template_count: number;
  templates: ServiceDeskTemplateDto[];
}

/** Вложение заявки. */
export interface ServiceDeskFile {
  id: string;
  requestId: string;
  fileName: string;
  mimeType: string;
  size: number;
  createdAt: string;
  /** Сообщение чата, в котором отправлен файл; null — вложение карточки. */
  messageId: string | null;
  /** Автор вложения (кто добавил файл). */
  userId: string | null;
  userFullName: string;
}

/** Сообщение чата заявки. */
export interface ServiceDeskMessage {
  id: string;
  requestId: string;
  /** Автор сообщения; null — системная запись. */
  userId: string | null;
  userFullName: string;
  text: string;
  createdAt: string;
  /** Вложения сообщения: показываются и во вкладке «Файлы». */
  files: ServiceDeskFile[];
}

/** Запись истории заявки: дата, пользователь и действие. */
export interface ServiceDeskRequestHistoryEntry {
  id: string;
  action: string;
  description: string;
  createdAt: string;
  userFullName: string;
}

/** Заявка Service Desk. */
export interface ServiceDeskRequest {
  id: string;
  number: number;
  numberLabel: string;
  title: string;
  description: string;
  directionId: string;
  directionTitle: string;
  directionIcon: string;
  /** Тип запроса: подставляется системой из шаблона; иначе пусто. */
  requestTypeId: string | null;
  requestTypeTitle: string;
  /** Проект заявки: задаётся вручную; пусто — заявка без проекта. */
  projectId: string | null;
  projectTitle: string;
  statusCode: string;
  statusTitle: string;
  statusRole: string | null;
  statusSlaRunning: boolean;
  /** Снимок SLA и плановые сроки; пусто — SLA не задан. */
  slaReactionValue: number | null;
  slaReactionUnit: string | null;
  slaResolutionValue: number | null;
  slaResolutionUnit: string | null;
  reactionDueAt: string | null;
  resolutionDueAt: string | null;
  /** Фактическое время реакции: null — реакции ещё не было (заявка в «Новая»). */
  reactionAt: string | null;
  /** Пройденные паузы SLA: сдвигают плановый срок решения. */
  resolutionPausedMs: number;
  initiatorUserId: string;
  initiatorFullName: string;
  /** Исполнитель («кто взял в работу»); пусто — не назначен. */
  assigneeUserId: string | null;
  assigneeFullName: string;
  /** Наблюдатели заявки. */
  observers: ServiceDeskObserver[];
  /** Доступные переходы статуса: «Следующие» статусы текущего. */
  nextStatuses: ServiceDeskStatusOption[];
  createdAt: string;
  files: ServiceDeskFile[];
  /** История действий: приходит только в карточке заявки. */
  history?: ServiceDeskRequestHistoryEntry[];
}

/** Наблюдатель заявки: пользователь и его ФИО. */
export interface ServiceDeskObserver {
  userId: string;
  fullName: string;
}

/** Возможный переход статуса заявки. */
export interface ServiceDeskStatusOption {
  id: string;
  title: string;
  requiresComment: boolean;
}

/** Файл, подготовленный к отправке: содержимое в base64. */
export interface ServiceDeskUploadFile {
  fileName: string;
  mimeType: string;
  dataBase64: string;
}

/** Ответ сервера: вложение заявки. */
export interface ServiceDeskFileDto {
  id: string;
  request_id: string;
  file_name: string;
  mime_type: string;
  size: number;
  created_at: string;
  message_id?: string | null;
  user_id?: string | null;
  user_full_name?: string;
}

/** Ответ сервера: сообщение чата заявки. */
export interface ServiceDeskMessageDto {
  id: string;
  request_id: string;
  user_id: string | null;
  user_full_name: string;
  text: string;
  created_at: string;
  files?: ServiceDeskFileDto[];
}

/** Ответ сервера: заявка. */
export interface ServiceDeskRequestDto {
  id: string;
  number: number;
  number_label: string;
  title: string;
  description: string;
  direction_id: string;
  direction_title: string;
  direction_icon: string;
  request_type_id?: string | null;
  request_type_title?: string;
  project_id?: string | null;
  project_title?: string;
  status_code: string;
  status_title: string;
  status_role?: string | null;
  status_sla_running?: boolean;
  sla_reaction_value?: number | null;
  sla_reaction_unit?: string | null;
  sla_resolution_value?: number | null;
  sla_resolution_unit?: string | null;
  reaction_due_at?: string | null;
  resolution_due_at?: string | null;
  reaction_at?: string | null;
  resolution_paused_ms?: number;
  initiator_user_id: string;
  initiator_full_name: string;
  assignee_user_id?: string | null;
  assignee_full_name?: string;
  observers?: {
    user_id: string;
    full_name: string;
  }[];
  next_statuses?: {
    id: string;
    title: string;
    requires_comment: boolean;
  }[];
  created_at: string;
  files?: ServiceDeskFileDto[];
  history?: {
    id: string;
    action: string;
    description: string;
    created_at: string;
    user_full_name: string;
  }[];
}

/** Проект Service Desk: справочник для отнесения заявок к проекту. */
export interface ServiceDeskProject {
  id: string;
  title: string;
  /** Автор проекта (кто создал); пусто — автор не определён. */
  authorFullName: string;
  createdAt: string;
  /** Число заявок проекта: для счётчика «Заявок: N». */
  requestCount: number;
}

/** Ответ сервера: проект. */
export interface ServiceDeskProjectDto {
  id: string;
  title: string;
  author_id?: string | null;
  author_full_name?: string;
  created_at: string;
  request_count?: number;
}

/** Фильтры списка заявок. */
export interface ServiceDeskRequestFilters {
  search: string;
  /** Выбранные направления; пусто — без отбора по направлению. */
  directions: string[];
  /** Выбранные статусы (названия); пусто — без отбора по статусу. */
  statuses: string[];
  /** Дата создания «с» (YYYY-MM-DD); пусто — без нижней границы. */
  dateFrom: string;
  /** Дата создания «по» (YYYY-MM-DD); пусто — без верхней границы. */
  dateTo: string;
}

/** Роль статуса типа запроса. */
export type ServiceDeskStatusRole = 'initial' | 'intermediate' | 'acceptance' | 'final';

/** Статус типа запроса. */
export interface ServiceDeskStatus {
  id: string;
  requestTypeId: string;
  title: string;
  sortOrder: number;
  isActive: boolean;
  slaRunning: boolean;
  role: ServiceDeskStatusRole;
  requiresComment: boolean;
  nextStatusIds: string[];
}

/** Ответ сервера: статус. */
export interface ServiceDeskStatusDto {
  id: string;
  request_type_id: string;
  title: string;
  sort_order: number;
  is_active: boolean;
  sla_running: boolean;
  role: string;
  requires_comment: boolean;
  next_status_ids: string[];
}

/** SLA типа запроса. */
export interface ServiceDeskTypeSla {
  reactionValue: number | null;
  reactionUnit: 'hours' | 'days' | null;
  resolutionValue: number | null;
  resolutionUnit: 'hours' | 'days' | null;
  autoCloseDays: number | null;
}

/** Ответ сервера: SLA типа. */
export interface ServiceDeskTypeSlaDto {
  reaction_value: number | null;
  reaction_unit: string | null;
  resolution_value: number | null;
  resolution_unit: string | null;
  auto_close_days: number | null;
}

/** Настройки рабочего времени календаря. */
export interface ServiceDeskCalendarSettings {
  workdays: number[];
  dayStart: string;
  dayEnd: string;
  timezone: string;
}

/** Исключение рабочего календаря. */
export interface ServiceDeskCalendarException {
  id: string;
  date: string;
  kind: 'holiday' | 'workday';
  title: string;
  isSystem: boolean;
  isActive: boolean;
  /** Сгенерировано правилом (не хранится в базе). */
  generated: boolean;
}

/** Ответ сервера: календарь года. */
export interface ServiceDeskCalendarDto {
  settings: { workdays: string; day_start: string; day_end: string; timezone: string };
  year: number;
  seeded: boolean;
  items: {
    id: string;
    date: string;
    kind: string;
    title: string;
    is_system: boolean;
    is_active: boolean;
    generated: boolean;
  }[];
}
