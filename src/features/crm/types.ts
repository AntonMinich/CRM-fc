/** Типы канбана сделок на странице CRM. */

import type { DealsCrmType } from './config/crmType';

/** Состояние получения итога по столбцу. */
export type ColumnTotalState = 'ready' | 'loading' | 'error';

/**
 * Итог по столбцу.
 * `totalContractValueBYN` — сумма контрактной стоимости сделок в работе, BYN.
 * `null` означает «значение неизвестно» и не равен нулю.
 */
export interface ColumnTotals {
  totalContractValueBYN: number | null;
  state: ColumnTotalState;
}

/** Конфигурация столбца. Логика не привязана к названию «Столбец N». */
export interface KanbanColumnConfig {
  /** Стабильный технический идентификатор. */
  id: string;
  /** Отображаемое название. */
  title: string;
  /** Порядок в доске. */
  order: number;
  /** Цвет шапки. */
  headerColor: string;
  /**
   * Части столбца по высоте (например, «Завершено» делится на «Выиграна» и
   * «Проиграна»). Если части заданы, карточки хранят сами части.
   */
  children?: readonly KanbanColumnConfig[];
}

/** Столбец с итогами и сделками, готовый к отображению. */
export interface KanbanColumn extends KanbanColumnConfig {
  totals: ColumnTotals;
  deals: Deal[];
  children?: KanbanColumn[];
}

/** Ответ сервера: сделка в формате контракта API (snake_case). */
export interface DealDto {
  id: string;
  title: string;
  client_id: string;
  client_full_name: string;
  client_phone: string;
  manager_user_id: string;
  manager_full_name: string;
  crm_type: string;
  status: string;
  comment: string | null;
  potential: number;
  supplier_id: string | null;
  supplier_name: string | null;
  channel_value_id: string | null;
  channel_value: string | null;
  loss_reason_value_id: string | null;
  loss_reason_value: string | null;
  created_at: string;
  updated_at: string;
}

/** Сделка для интерфейса. */
export interface Deal {
  id: string;
  title: string;
  clientId: string;
  clientFullName: string;
  clientPhone: string;
  managerUserId: string;
  managerFullName: string;
  crmType: DealsCrmType;
  status: string;
  comment: string | null;
  /** Потенциал сделки в BYN: сумма показывается в заголовке столбца. */
  potential: number;
  supplierId: string | null;
  supplierName: string | null;
  channelValueId: string | null;
  channelValue: string | null;
  lossReasonValueId: string | null;
  lossReasonValue: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Поля формы создания сделки. */
export interface DealFormValues {
  title: string;
  /** Потенциал в BYN: строка поля ввода. */
  potential: string;
  clientId: string;
  managerUserId: string;
  status: string;
  supplierId: string;
  channelValueId: string;
  lossReasonValueId: string;
}

/** Ошибки полей формы сделки. */
export type DealFormErrors = Partial<
  Record<
    | 'title'
    | 'potential'
    | 'clientId'
    | 'managerUserId'
    | 'supplierId'
    | 'channelValueId'
    | 'lossReasonValueId',
    string
  >
>;

/** Ответ сервера со списком сделок CRM. */
export interface DealsPageDto {
  items: DealDto[];
}

/** Изменение одного поля в записи журнала: «было» и «стало» уже в читаемом виде. */
export interface DealHistoryChangeDto {
  field: string;
  before: string;
  after: string;
}

/** Запись журнала изменений сделки в ответе сервера. */
export interface DealHistoryEntryDto {
  id: string;
  action: string;
  description: string;
  user_full_name: string;
  created_at: string;
  changes: DealHistoryChangeDto[];
}

/** Страница истории изменений сделки. */
export interface DealHistoryPageDto {
  items: DealHistoryEntryDto[];
  total: number;
  hasMore: boolean;
}

/** Изменение поля в записи журнала для интерфейса. */
export interface DealHistoryChange {
  field: string;
  before: string;
  after: string;
}

/** Запись журнала изменений сделки для интерфейса. */
export interface DealHistoryEntry {
  id: string;
  action: string;
  description: string;
  userFullName: string;
  createdAt: string;
  changes: DealHistoryChange[];
}
