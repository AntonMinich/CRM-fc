/**
 * Проверка полей вкладки «График» карточки сделки и подготовка данных.
 * Правила совпадают с серверной проверкой server/dealScheduleValidation.mjs.
 */

import type { Deal, DealFormErrors, DealScheduleFormValues, DealVatMode } from '../types';

/** Предел срока лизинга: защита от графика на тысячи строк. */
export const DEAL_SCHEDULE_LIMITS = {
  termMonths: 600,
};

/** Срок лизинга: целое число месяцев, первая цифра не 0. */
export const DEAL_LEASE_TERM_PATTERN = /^[1-9]\d*$/;

/** Лизинговая ставка: число больше нуля, до двух знаков после запятой. */
export const DEAL_LEASE_RATE_PATTERN = /^\d+(?:[.,]\d{1,2})?$/;

/** Аванс: целое число без копеек, ноль допустим. */
export const DEAL_ADVANCE_PATTERN = /^\d+$/;

/** Стоимость предмета лизинга: число больше нуля, до двух знаков после запятой. */
export const DEAL_LEASE_VALUE_PATTERN = /^\d+(?:\.\d{1,2})?$/;

/** Сообщения об ошибках полей вкладки «График». */
export const DEAL_SCHEDULE_MESSAGES = {
  required: 'Заполните поле',
  valueFormat: 'Введите сумму больше 0',
  termFormat: 'Введите целое число без ведущего нуля',
  termRange: `Срок: не больше ${DEAL_SCHEDULE_LIMITS.termMonths} месяцев`,
  rateFormat: 'Введите ставку больше 0',
  advanceFormat: 'Введите целое число, 0 допустимо',
  advanceOverValue: 'Аванс не больше стоимости',
  advanceDateFormat: 'Введите дату',
};

/** Варианты списка «НДС». */
export const DEAL_VAT_MODE_OPTIONS: readonly { value: DealVatMode; label: string }[] = [
  { value: 'none', label: 'Без НДС' },
  { value: '20', label: '20%' },
];

/** Поля вкладки «График»: нужны для перехода на вкладку при ошибке поля. */
export const DEAL_SCHEDULE_FIELDS: readonly (keyof DealFormErrors)[] = [
  'leaseValue',
  'leaseTerm',
  'leaseRate',
  'advance',
  'advanceDate',
  'vatMode',
];

/** Срок лизинга: только цифры, ведущий ноль не вводится. */
export function normalizeDealLeaseTermInput(value: string): string {
  return value.replace(/\D/g, '').replace(/^0+/, '');
}

/** Цифры и запятая: не больше двух знаков после запятой. */
function normalizeDecimalInput(value: string): string {
  const cleaned = value.replace(/[^\d.,]/g, '').replace(/\./g, ',');
  const [whole = '', ...rest] = cleaned.split(',');
  if (rest.length === 0) return whole;
  return `${whole},${rest.join('').replace(/\D/g, '').slice(0, 2)}`;
}

/** Лизинговая ставка: цифры и запятая, не больше двух знаков после запятой. */
export function normalizeDealLeaseRateInput(value: string): string {
  return normalizeDecimalInput(value);
}

/** Стоимость предмета лизинга: цифры и запятая, до двух знаков после запятой. */
export function normalizeDealLeaseValueInput(value: string): string {
  return normalizeDecimalInput(value);
}

/** Аванс: только цифры, ноль допустим; ведущие нули убираются. */
export function normalizeDealAdvanceInput(value: string): string {
  return value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
}

/** Проверяет поля вкладки «График». */
export function validateDealScheduleForm(values: DealScheduleFormValues): DealFormErrors {
  const errors: DealFormErrors = {};

  // Стоимость предмета лизинга: число больше нуля, до двух знаков после запятой.
  const value = values.leaseValue.trim().replace(',', '.');
  if (value === '') {
    errors.leaseValue = DEAL_SCHEDULE_MESSAGES.required;
  } else if (!DEAL_LEASE_VALUE_PATTERN.test(value) || Number(value) <= 0) {
    errors.leaseValue = DEAL_SCHEDULE_MESSAGES.valueFormat;
  }
  const valueWithVat = Number(value) || 0;

  const term = values.leaseTerm.trim();
  if (term === '') {
    errors.leaseTerm = DEAL_SCHEDULE_MESSAGES.required;
  } else if (!DEAL_LEASE_TERM_PATTERN.test(term)) {
    errors.leaseTerm = DEAL_SCHEDULE_MESSAGES.termFormat;
  } else if (Number(term) > DEAL_SCHEDULE_LIMITS.termMonths) {
    errors.leaseTerm = DEAL_SCHEDULE_MESSAGES.termRange;
  }

  const rate = values.leaseRate.trim().replace(',', '.');
  if (rate === '') {
    errors.leaseRate = DEAL_SCHEDULE_MESSAGES.required;
  } else if (!DEAL_LEASE_RATE_PATTERN.test(rate) || Number(rate) <= 0) {
    errors.leaseRate = DEAL_SCHEDULE_MESSAGES.rateFormat;
  }

  const advance = values.advance.trim();
  if (advance === '') {
    errors.advance = DEAL_SCHEDULE_MESSAGES.required;
  } else if (!DEAL_ADVANCE_PATTERN.test(advance)) {
    errors.advance = DEAL_SCHEDULE_MESSAGES.advanceFormat;
  } else if (Number(advance) > valueWithVat) {
    errors.advance = DEAL_SCHEDULE_MESSAGES.advanceOverValue;
  }

  const advanceDate = values.advanceDate.trim();
  if (advanceDate === '') {
    errors.advanceDate = DEAL_SCHEDULE_MESSAGES.required;
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(advanceDate)) {
    errors.advanceDate = DEAL_SCHEDULE_MESSAGES.advanceDateFormat;
  }

  return errors;
}

/** Поля вкладки «График» для запроса к API. */
export function toDealSchedulePayload(values: DealScheduleFormValues) {
  const value = values.leaseValue.trim().replace(',', '.');
  const term = values.leaseTerm.trim();
  const rate = values.leaseRate.trim().replace(',', '.');
  const advance = values.advance.trim();
  const advanceDate = values.advanceDate.trim();
  return {
    lease_value: value === '' ? null : Number(value),
    lease_term_months: term === '' ? null : Number(term),
    lease_rate_percent: rate === '' ? null : Number(rate),
    advance_amount: advance === '' ? null : Number(advance),
    advance_date: advanceDate === '' ? null : advanceDate,
    vat_mode: values.vatMode,
  };
}

/**
 * Значения полей вкладки «График» из сделки: незаполненное — пустое поле.
 * Стоимость нового графика предзаполняется значением «Потенциал».
 */
export function toDealScheduleFormValues(
  deal: Deal | null,
  potential: string,
): DealScheduleFormValues {
  return {
    leaseValue:
      deal?.leaseValue === null || deal?.leaseValue === undefined
        ? potential
        : String(deal.leaseValue).replace('.', ','),
    leaseTerm:
      deal?.leaseTermMonths === null || deal?.leaseTermMonths === undefined
        ? ''
        : String(deal.leaseTermMonths),
    leaseRate:
      deal?.leaseRatePercent === null || deal?.leaseRatePercent === undefined
        ? ''
        : String(deal.leaseRatePercent).replace('.', ','),
    advance:
      deal?.advanceAmount === null || deal?.advanceAmount === undefined
        ? ''
        : String(deal.advanceAmount),
    advanceDate: deal?.advanceDate ?? '',
    vatMode: deal?.vatMode ?? 'none',
  };
}

/** Отпечаток значений: сравнение введённых и сохранённых полей вкладки. */
export function dealScheduleFingerprint(values: DealScheduleFormValues): string {
  const payload = toDealSchedulePayload(values);
  return [
    payload.lease_term_months,
    payload.lease_rate_percent,
    payload.advance_amount,
    payload.advance_date,
    payload.vat_mode,
  ].join('|');
}
