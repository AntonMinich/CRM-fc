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
