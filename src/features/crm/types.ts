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

/** Режим НДС вкладки «График»: «Без НДС» или «20%». */
export type DealVatMode = 'none' | '20';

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
  /** Поля вкладки «График»: пока не заполнены — null. */
  lease_term_months: number | null;
  lease_rate_percent: number | null;
  advance_amount: number | null;
  advance_date: string | null;
  vat_mode: string | null;
  /** Стоимость предмета лизинга для графика: «Потенциал» не меняется. */
  lease_value: number | null;
  /** Предмет лизинга: ссылки на справочник марок и моделей, год выпуска и пробег. */
  lease_item_mark_id: string | null;
  lease_item_mark_name: string | null;
  lease_item_model_id: string | null;
  lease_item_model_name: string | null;
  lease_item_year: number | null;
  lease_item_mileage: number | null;
  /** Предмет лизинга неизвестен: поля марки, модели, года и пробега не заполняются. */
  lease_item_unknown: boolean;
  /** Комитет одобрил сделку без предмета лизинга: карточка ждёт перезапуска. */
  awaiting_committee_restart?: boolean;
  /** Стоимость действующего графика: сумма столбца канбана без графика берёт «Потенциал». */
  active_schedule_value: number | null;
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
  /** Срок лизинга, мес: поле вкладки «График». */
  leaseTermMonths: number | null;
  /** Лизинговая ставка, % годовых. */
  leaseRatePercent: number | null;
  /** Аванс, BYN: целое число без копеек. */
  advanceAmount: number | null;
  /** Дата аванса: «ГГГГ-ММ-ДД». */
  advanceDate: string | null;
  /** Ставка НДС графика: по умолчанию «Без НДС». */
  vatMode: DealVatMode;
  /** Стоимость предмета лизинга для графика, BYN. */
  leaseValue: number | null;
  /** Предмет лизинга: марка и модель из справочника, год выпуска и пробег. */
  leaseItemMarkId: string | null;
  leaseItemMarkName: string | null;
  leaseItemModelId: string | null;
  leaseItemModelName: string | null;
  leaseItemYear: number | null;
  leaseItemMileage: number | null;
  /** Предмет лизинга неизвестен: поля марки, модели, года и пробега не заполняются. */
  leaseItemUnknown: boolean;
  /**
   * Комитет одобрил сделку, но предмет лизинга не заполнен: сделка ждёт
   * перезапуска комитета — карточка канбана выделяется жёлтой рамкой.
   */
  awaitingCommitteeRestart: boolean;
  /** Стоимость действующего графика: сумма столбца канбана. */
  activeScheduleValue: number | null;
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
  /** Срок лизинга, мес: строка поля ввода вкладки «График». */
  leaseTerm: string;
  /** Стоимость предмета лизинга, BYN: строка поля ввода вкладки «График». */
  leaseValue: string;
  /** Лизинговая ставка, %: строка поля ввода. */
  leaseRate: string;
  /** Аванс, BYN: строка поля ввода (только цифры). */
  advance: string;
  /** Дата аванса: значение поля ввода типа date. */
  advanceDate: string;
  /** Ставка НДС: «Без НДС» по умолчанию. */
  vatMode: DealVatMode;
  /** Предмет лизинга: марка и модель из справочника, год выпуска и пробег. */
  leaseItemMarkId: string;
  leaseItemModelId: string;
  leaseItemYear: string;
  leaseItemMileage: string;
  /** Предмет лизинга неизвестен: поля марки, модели, года и пробега не заполняются. */
  leaseItemUnknown: boolean;
}

/** Поля вкладки «График» в форме сделки. */
export type DealScheduleFormValues = Pick<
  DealFormValues,
  'leaseValue' | 'leaseTerm' | 'leaseRate' | 'advance' | 'advanceDate' | 'vatMode'
>;

/** Ошибки полей формы сделки. */
export type DealFormErrors = Partial<
  Record<
    | 'title'
    | 'potential'
    | 'clientId'
    | 'managerUserId'
    | 'status'
    | 'supplierId'
    | 'channelValueId'
    | 'lossReasonValueId'
    | 'leaseValue'
    | 'leaseTerm'
    | 'leaseRate'
    | 'advance'
    | 'advanceDate'
    | 'vatMode'
    | 'leaseItemMarkId'
    | 'leaseItemModelId'
    | 'leaseItemYear'
    | 'leaseItemMileage',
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


/** Сформированный график лизинга в ответе сервера: снимок параметров. */
export interface DealScheduleDto {
  id: string;
  deal_id: string;
  number: number;
  created_at: string;
  is_active: boolean;
  value_with_vat: number;
  vat_mode: string;
  lease_term_months: number;
  lease_rate_percent: number;
  advance_amount: number;
  advance_date: string;
  user_full_name: string;
}

/** Список сформированных графиков сделки. */
export interface DealSchedulesPageDto {
  items: DealScheduleDto[];
}

/** Документ сделки в ответе сервера (без содержимого файла). */
export interface DealDocumentDto {
  id: string;
  deal_id: string;
  kind: string;
  name: string;
  version: number;
  file_name: string;
  user_id: string | null;
  user_full_name: string;
  created_at: string;
}

/** Список документов сделки. */
export interface DealDocumentsPageDto {
  items: DealDocumentDto[];
}

/** Документ сделки для интерфейса. */
export interface DealDocument {
  id: string;
  kind: string;
  name: string;
  version: number;
  fileName: string;
  userFullName: string;
  createdAt: string;
}

/** Результат формирования «Договора лизинга» при смене статуса сделки. */
export interface DealLeaseContractResult {
  /** Документ сформирован и сохранён. */
  created: boolean;
  /** Причина, по которой документ не сформирован; null — сформирован. */
  reason: string | null;
  document: DealDocumentDto | null;
}

/** Сформированный график лизинга для интерфейса. */
export interface DealSchedule {
  id: string;
  /** Сквозной номер по системе. */
  number: number;
  createdAt: string;
  /** Действующий график: у сделки он один. */
  isActive: boolean;
  /** Снимок параметров: PDF строится по нему и не меняется. */
  valueWithVat: number;
  vatMode: DealVatMode;
  leaseTermMonths: number;
  leaseRatePercent: number;
  advanceAmount: number;
  advanceDate: string;
  userFullName: string;
}

/** Платёж графика в расчёте сервера: суммы в копейках, дата — ISO. */
export interface DealSchedulePaymentDto {
  number: number;
  date: string;
  period: string;
  days: number;
  balance: number;
  payment: number;
  principal: number;
  interest: number;
  vat: number;
  paymentWithVat: number;
}

/** Расчёт графика по снимку параметров: суммы в копейках. */
export interface DealScheduleCalculationDto {
  valueWithVat: number;
  valueWithoutVat: number;
  vatAmount: number;
  vatMode: DealVatMode;
  vatModeLabel: string;
  advanceWithVat: number;
  advanceWithoutVat: number;
  advanceDate: string;
  termMonths: number;
  ratePercent: number;
  advance: { date: string; balance: number };
  payments: DealSchedulePaymentDto[];
  totals: {
    payment: number;
    principal: number;
    interest: number;
    vat: number;
    paymentWithVat: number;
  };
  closingBalance: number;
}

/** Ответ сервера: снимок графика с расчётом. */
export interface DealScheduleDetailsDto extends DealScheduleDto {
  calculation: DealScheduleCalculationDto;
}

/** Снимок графика с расчётом для раскрытой строки таблицы. */
export interface DealScheduleDetails extends DealSchedule {
  calculation: DealScheduleCalculationDto;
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
