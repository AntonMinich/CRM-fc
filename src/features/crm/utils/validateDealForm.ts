/**
 * Клиентская проверка карточки сделки.
 * Правила и сообщения совпадают с серверной проверкой server/dealsValidation.mjs.
 */

import { DEALS_LOSS_STATUS } from '../config/crmType';
import type { DealFormErrors, DealFormValues } from '../types';
import { validateDealLeaseItemForm } from './validateDealLeaseItemForm';
import { validateDealScheduleForm } from './validateDealScheduleForm';

/** Лимиты длины: те же значения в форме, API и базе. */
export const DEAL_LIMITS = {
  title: 30,
  comment: 500,
} as const;

/** Наименование: буквы, цифры и пробелы. Совпадает с серверной проверкой. */
export const DEAL_TITLE_PATTERN = /^[\p{L}\p{N} ]+$/u;

/** Сообщения об ошибках полей. */
export const DEAL_FIELD_MESSAGES = {
  titleRequired: 'Укажите наименование',
  titleLength: `Наименование не длиннее ${DEAL_LIMITS.title} символов`,
  titleSymbols: 'Только буквы и цифры',
  client: 'Выберите клиента',
  manager: 'Выберите менеджера',
  lossReason: 'Выберите причину проигрыша',
  potential: 'Укажите потенциал',
  potentialFormat: 'Потенциал: число не меньше нуля, до двух знаков после запятой',
} as const;

/** Потенциал: неотрицательное число, до двух знаков после запятой. */
export const DEAL_POTENTIAL_PATTERN = /^\d+(?:[.,]\d{1,2})?$/;

/** Порядок полей формы: перевод фокуса к первому некорректному. */
export const DEAL_FIELD_ORDER = [
  'title',
  'potential',
  'clientId',
  'managerUserId',
  // Статус проверяется сервером: переход на этап «Комитет» требует графика.
  'status',
  'supplierId',
  'channelValueId',
  'lossReasonValueId',
  // Поля вкладки «Предмет лизинга»: проверяются с этапа «Коммерческое предложение».
  // Идут раньше графика, чтобы незаполненный предмет лизинга открывался первым.
  'leaseItemMarkId',
  'leaseItemModelId',
  'leaseItemYear',
  'leaseItemMileage',
  // Поля вкладки «График»: проверяются с этапа «Коммерческое предложение».
  'leaseValue',
  'leaseTerm',
  'leaseRate',
  'advance',
  'advanceDate',
  'vatMode',
] as const;

/** Соответствие полей формы и полей запроса. */
export const DEAL_API_FIELD_NAMES: Record<keyof DealFormValues, string> = {
  title: 'title',
  potential: 'potential',
  clientId: 'client_id',
  managerUserId: 'manager_user_id',
  status: 'status',
  supplierId: 'supplier_id',
  channelValueId: 'channel_value_id',
  lossReasonValueId: 'loss_reason_value_id',
  leaseValue: 'lease_value',
  leaseTerm: 'lease_term_months',
  leaseRate: 'lease_rate_percent',
  advance: 'advance_amount',
  advanceDate: 'advance_date',
  vatMode: 'vat_mode',
  leaseItemMarkId: 'lease_item_mark_id',
  leaseItemModelId: 'lease_item_model_id',
  leaseItemYear: 'lease_item_year',
  leaseItemMileage: 'lease_item_mileage',
  leaseItemUnknown: 'lease_item_unknown',
};

/** Значение потенциала для запроса: число, округлённое до копеек. */
export function toDealPotential(value: string): number {
  const number = Number(value.trim().replace(',', '.'));
  return Number.isFinite(number) && number >= 0 ? Math.round(number * 100) / 100 : 0;
}

/** Потенциал записи для поля формы: ноль и пустое значение показываются пустым полем. */
export function toDealPotentialValue(potential: number): string {
  return potential === 0 ? '' : String(potential);
}

/**
 * Потенциал: первая цифра — больше нуля, поэтому ведущий ноль полем не
 * принимается («0» и «0,5» не вводятся), как и ведущий разделитель дробной
 * части. Проверка выполняется до сохранения, поэтому поле остаётся пустым.
 */
export function normalizeDealPotentialInput(value: string): string {
  if (value.startsWith('0') || value.startsWith(',') || value.startsWith('.')) return '';
  return value;
}

/**
 * Проверяет значения формы сделки. Обязательны наименование, клиент, менеджер,
 * а с этапа «Коммерческое предложение» — ещё и поля вкладки «График».
 *
 * @param values значения формы
 * @param options.scheduleRequired поля вкладки «График» обязательны
 * @param options.leaseItemRequired поля вкладки «Предмет лизинга» обязательны
 * @param options.modelBelongsToMark модель принадлежит выбранной марке
 */
export function validateDealForm(
  values: DealFormValues,
  options: {
    scheduleRequired?: boolean;
    leaseItemRequired?: boolean;
    /** «Предмет лизинга неизвестен»: поля марки, модели, года и пробега не проверяются. */
    leaseItemUnknown?: boolean;
    modelBelongsToMark?: (modelId: string, markId: string) => boolean;
  } = {},
): DealFormErrors {
  const errors: DealFormErrors = {};

  const title = values.title.trim();
  if (title === '') {
    errors.title = DEAL_FIELD_MESSAGES.titleRequired;
  } else if (title.length > DEAL_LIMITS.title) {
    errors.title = DEAL_FIELD_MESSAGES.titleLength;
  } else if (!DEAL_TITLE_PATTERN.test(title)) {
    errors.title = DEAL_FIELD_MESSAGES.titleSymbols;
  }

  // Потенциал обязателен: число не меньше нуля, до двух знаков после запятой.
  const potential = values.potential.trim();
  if (potential === '') {
    errors.potential = DEAL_FIELD_MESSAGES.potential;
  } else if (!DEAL_POTENTIAL_PATTERN.test(potential)) {
    errors.potential = DEAL_FIELD_MESSAGES.potentialFormat;
  }

  if (values.clientId.trim() === '') {
    errors.clientId = DEAL_FIELD_MESSAGES.client;
  }
  if (values.managerUserId.trim() === '') {
    errors.managerUserId = DEAL_FIELD_MESSAGES.manager;
  }

  // Причина проигрыша обязательна только для статуса «Проиграна».
  if (values.status === DEALS_LOSS_STATUS && values.lossReasonValueId.trim() === '') {
    errors.lossReasonValueId = DEAL_FIELD_MESSAGES.lossReason;
  }

  // Поля вкладки «График» проверяются, когда вкладка доступна.
  if (options.scheduleRequired) {
    Object.assign(errors, validateDealScheduleForm(values));
  }

  // Поля вкладки «Предмет лизинга» проверяются всегда: обязательность —
  // с этапа «Коммерческое предложение» и позже, кроме «Проиграна».
  Object.assign(
    errors,
    validateDealLeaseItemForm(values, {
      required: options.leaseItemRequired === true,
      unknown: options.leaseItemUnknown === true,
      modelBelongsToMark: options.modelBelongsToMark,
    }),
  );

  return errors;
}

/** Ошибки полей ответа сервера в формате формы. */
export function mapDealServerFieldErrors(fieldErrors: Record<string, string>): DealFormErrors {
  const mapped: DealFormErrors = {};
  for (const field of DEAL_FIELD_ORDER) {
    const message = fieldErrors[DEAL_API_FIELD_NAMES[field]];
    if (message) mapped[field] = message;
  }
  return mapped;
}
