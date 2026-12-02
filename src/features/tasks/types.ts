/**
 * Задачи: модели интерфейса и ответы сервера.
 * Контракт повторяет остальные разделы: сервер — snake_case, интерфейс — camelCase.
 */

/** Статус задачи для показа: «В работе», «Просрочена», «Выполнена», «Отменена». */
export type TaskStatusView = 'open' | 'overdue' | 'done' | 'cancelled';

/** Колонка канбана по сроку задачи. */
export type TaskColumn = 'today' | 'tomorrow' | 'week' | 'later' | 'done';

/** Тип элемента раздела «Мои задачи». */
export type AgendaKind = 'task' | 'interaction' | 'service-desk';

/** Статус элемента раздела: задачи и взаимодействия вместе. */
export type AgendaStatusView = TaskStatusView | 'planned' | 'in_progress';

/** Ответ сервера: задача. */
export interface TaskDto {
  id: string;
  title: string;
  description: string | null;
  due_at: string;
  status: 'open' | 'done' | 'cancelled';
  status_view: TaskStatusView;
  column: TaskColumn;
  responsible_user_id: string;
  responsible_full_name: string;
  completed_at: string | null;
  /** Просрочка выполнения: задача закрыта позже срока. */
  late: boolean;
  /** Длительность просрочки в минутах; 0 — просрочки нет. */
  late_minutes: number;
  interaction_id: string | null;
  client_id: string | null;
  supplier_id: string | null;
  /** Комитет, по которому поставлена задача: null у обычных задач. */
  committee_id: string | null;
  counterparty_type: 'client' | 'supplier' | null;
  counterparty_id: string | null;
  counterparty_name: string | null;
  /** Предмет взаимодействия задачи: связанная сделка. */
  deal_id: string | null;
  deal_title: string | null;
  created_at: string;
  updated_at: string;
}

/** Ответ сервера: элемент раздела. */
export interface AgendaItemDto
  extends Omit<TaskDto, 'status_view' | 'late' | 'late_minutes'> {
  kind: AgendaKind;
  status_view: AgendaStatusView;
  /** Просрочка есть только у задач: у взаимодействий поля нет. */
  late?: boolean;
  late_minutes?: number;
  /** Заявка Service Desk: карточка открывается по номеру заявки. */
  ticket_id?: string | null;
  is_subtask?: boolean;
  number_label?: string | null;
}

/** Ответ сервера: страница раздела. */
export interface AgendaPageDto {
  items: AgendaItemDto[];
  total: number;
  page?: number;
  pageSize?: number;
  hasMore?: boolean;
  counts?: Partial<Record<TaskColumn, number>>;
}

/** Задача для интерфейса. */
export interface Task {
  id: string;
  title: string;
  description: string | null;
  dueAt: string;
  status: 'open' | 'done' | 'cancelled';
  statusView: TaskStatusView;
  column: TaskColumn;
  responsibleUserId: string;
  responsibleFullName: string;
  completedAt: string | null;
  /** Просрочка выполнения: задача закрыта позже срока. */
  late: boolean;
  /** Длительность просрочки в минутах; 0 — просрочки нет. */
  lateMinutes: number;
  interactionId: string | null;
  /** Комитет, по которому поставлена задача: даёт тег «Комитет». */
  committeeId: string | null;
  counterpartyType: 'client' | 'supplier' | null;
  counterpartyId: string | null;
  counterpartyName: string | null;
  /** Предмет взаимодействия задачи: связанная сделка. */
  dealId: string | null;
  dealTitle: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Элемент раздела «Мои задачи»: задача или взаимодействие (только для чтения). */
export interface AgendaItem {
  id: string;
  kind: AgendaKind;
  title: string;
  description: string | null;
  dueAt: string | null;
  statusView: AgendaStatusView;
  column: TaskColumn;
  /** Просрочка выполнения: есть только у задач, закрытых позже срока. */
  late: boolean;
  /** Длительность просрочки в минутах; 0 — просрочки нет. */
  lateMinutes: number;
  responsibleUserId: string;
  responsibleFullName: string;
  counterpartyName: string | null;
  counterpartyType: 'client' | 'supplier' | null;
  counterpartyId: string | null;
  /** Предмет взаимодействия задачи: связанная сделка. */
  dealId: string | null;
  dealTitle: string | null;
  interactionId: string | null;
  /** Комитет, по которому поставлена задача: даёт тег «Комитет». */
  committeeId: string | null;
  /** Заявка Service Desk: карточка открывается по номеру заявки. */
  ticketId: string | null;
  /** Подзадача Service Desk: запись раздела открывает родительскую заявку. */
  isSubtask: boolean;
  /** Номер заявки Service Desk: SD-0001. */
  numberLabel: string | null;
  isDone: boolean;
}

/** Страница раздела «Мои задачи» с числами по колонкам. */
export interface AgendaPage {
  items: AgendaItem[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  counts: Record<TaskColumn, number>;
}

/** Изменение поля в записи журнала задачи: «было» и «стало» уже в читаемом виде. */
export interface TaskHistoryChange {
  field: string;
  before: string;
  after: string;
}

/** Ответ сервера: запись журнала работы с задачей. */
export interface TaskHistoryEntryDto {
  id: string;
  action: string;
  description: string;
  user_full_name: string;
  created_at: string;
  changes: TaskHistoryChange[];
}

/** Запись журнала работы с задачей для интерфейса. */
export interface TaskHistoryEntry {
  id: string;
  action: string;
  description: string;
  userFullName: string;
  createdAt: string;
  changes: TaskHistoryChange[];
}
