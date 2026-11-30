/**
 * Проверка полей вкладки «График» карточки сделки и подготовка данных.
 * Правила совпадают с клиентской проверкой
 * src/features/crm/utils/validateDealScheduleForm.ts.
 *
 * Поля обязательны с этапа «Коммерческое предложение» и позже: до этого этапа
 * вкладки нет, поэтому пустые значения сохраняются как NULL.
 */

import { DEAL_SCHEDULE_VAT_MODES, DEAL_SCHEDULE_VAT_NONE } from './dealSchedule.mjs';

/** Предел срока лизинга: защита от графика на тысячи строк. */
export const DEAL_SCHEDULE_LIMITS = {
  termMonths: 600,
};

/** Срок лизинга: целое число месяцев, первая цифра не 0. */
export const DEAL_SCHEDULE_TERM_PATTERN = /^[1-9]\d*$/;

/** Лизинговая ставка: число больше нуля, до двух знаков после запятой. */
export const DEAL_SCHEDULE_RATE_PATTERN = /^\d+(?:[.,]\d{1,2})?$/;

/** Аванс: целое число без копеек, ноль допустим. */
export const DEAL_SCHEDULE_ADVANCE_PATTERN = /^\d+$/;

/** Сообщения об ошибках полей вкладки «График». */
export const DEAL_SCHEDULE_MESSAGES = {
  valueRequired: 'Заполните поле',
  valueFormat: 'Введите сумму больше 0',
  termRequired: 'Заполните поле',
  termFormat: 'Введите целое число без ведущего нуля',
  termRange: `Срок: не больше ${DEAL_SCHEDULE_LIMITS.termMonths} месяцев`,
  rateRequired: 'Заполните поле',
  rateFormat: 'Введите ставку больше 0',
  advanceRequired: 'Заполните поле',
  advanceFormat: 'Введите целое число, 0 допустимо',
  advanceOverValue: 'Аванс не больше стоимости',
  advanceDateRequired: 'Заполните поле',
  advanceDateFormat: 'Введите дату',
  vatRequired: 'Выберите ставку НДС',
};

function asText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return null;
}

/** Стоимость предмета лизинга: число больше нуля, до двух знаков. */
function validateValue(value) {
  const text = asText(value);
  if (text === null) return { error: true };
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') return { empty: true };
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return { format: true };
  const amount = Number(trimmed);
  if (!Number.isFinite(amount) || amount <= 0) return { format: true };
  return { value: Math.round(amount * 100) / 100 };
}

/** Срок лизинга: целое число месяцев без ведущего нуля. */
function validateTerm(value) {
  const text = asText(value);
  if (text === null) return { error: true };
  const trimmed = text.trim();
  if (trimmed === '') return { empty: true };
  if (!DEAL_SCHEDULE_TERM_PATTERN.test(trimmed)) return { format: true };
  const months = Number(trimmed);
  if (months > DEAL_SCHEDULE_LIMITS.termMonths) return { range: true };
  return { value: months };
}

/** Лизинговая ставка: число больше нуля, до двух знаков после запятой. */
function validateRate(value) {
  const text = asText(value);
  if (text === null) return { error: true };
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') return { empty: true };
  if (!DEAL_SCHEDULE_RATE_PATTERN.test(trimmed)) return { format: true };
  const percent = Number(trimmed);
  if (!Number.isFinite(percent) || percent <= 0) return { format: true };
  return { value: Math.round(percent * 100) / 100 };
}

/** Аванс: целое число без копеек, ноль допустим. */
function validateAdvance(value) {
  const text = asText(value);
  if (text === null) return { error: true };
  const trimmed = text.trim();
  if (trimmed === '') return { empty: true };
  if (!DEAL_SCHEDULE_ADVANCE_PATTERN.test(trimmed)) return { format: true };
  return { value: Number(trimmed) };
}

/** Дата аванса: существующая дата в формате «ГГГГ-ММ-ДД». */
function validateAdvanceDate(value) {
  const text = asText(value);
  if (text === null) return { error: true };
  const trimmed = text.trim();
  if (trimmed === '') return { empty: true };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return { format: true };
  const [year, month, day] = trimmed.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return { format: true };
  }
  return { value: trimmed };
}


/**
 * Заполнено ли хотя бы одно из обязательных полей вкладки «График». Пустые
 * значения на этапе «Коммерческое предложение» сохраняются как NULL: сделки,
 * созданные до появления вкладки, остаются редактируемыми. Если пользователь
 * начал заполнять параметры, обязательны все поля.
 */
export function dealScheduleStarted(body) {
  const source = body && typeof body === 'object' ? body : {};
  return ['lease_term_months', 'lease_rate_percent', 'advance_amount', 'advance_date'].some(
    (key) => {
      const text = asText(source[key]);
      return text !== null && text.trim() !== '';
    },
  );
}

/**
 * Проверяет поля вкладки «График» и собирает значения для сохранения.
 *
 * @param {unknown} body тело запроса или сохранённая сделка
 * @param {Record<string, string>} fieldErrors накопитель ошибок полей
 * @param {{ required?: boolean }} [options] required — поля обязательны
 *   (этап «Коммерческое предложение» и позже)
 * @returns {object} значения полей вкладки для сохранения
 */
export function validateDealScheduleFields(body, fieldErrors, options = {}) {
  const source = body && typeof body === 'object' ? body : {};
  const required = options.required === true;

  // Стоимость предмета лизинга: поле сделки, снимок графика или «Потенциал».
  // Без обязательности пустое значение сохраняется как незаполненное.
  const explicitValue = asText(source.lease_value ?? source.value_with_vat);
  const hasExplicitValue = explicitValue !== null && explicitValue.trim() !== '';
  const value = hasExplicitValue
    ? validateValue(explicitValue)
    : required
      ? validateValue(source.potential)
      : { empty: true };
  if (value.error || (required && value.empty)) {
    fieldErrors.lease_value = DEAL_SCHEDULE_MESSAGES.valueRequired;
  } else if (value.format) {
    fieldErrors.lease_value = DEAL_SCHEDULE_MESSAGES.valueFormat;
  }
  const valueWithVat = typeof value.value === 'number' ? value.value : 0;

  const term = validateTerm(source.lease_term_months);
  if (term.error || (required && term.empty)) {
    fieldErrors.lease_term_months = DEAL_SCHEDULE_MESSAGES.termRequired;
  } else if (term.format) {
    fieldErrors.lease_term_months = DEAL_SCHEDULE_MESSAGES.termFormat;
  } else if (term.range) {
    fieldErrors.lease_term_months = DEAL_SCHEDULE_MESSAGES.termRange;
  }

  const rate = validateRate(source.lease_rate_percent);
  if (rate.error || (required && rate.empty)) {
    fieldErrors.lease_rate_percent = DEAL_SCHEDULE_MESSAGES.rateRequired;
  } else if (rate.format) {
    fieldErrors.lease_rate_percent = DEAL_SCHEDULE_MESSAGES.rateFormat;
  }

  const advance = validateAdvance(source.advance_amount);
  if (advance.error || (required && advance.empty)) {
    fieldErrors.advance_amount = DEAL_SCHEDULE_MESSAGES.advanceRequired;
  } else if (advance.format) {
    fieldErrors.advance_amount = DEAL_SCHEDULE_MESSAGES.advanceFormat;
  } else if (typeof advance.value === 'number' && advance.value * 100 > valueWithVat * 100) {
    // Аванс не больше стоимости предмета лизинга с НДС (сравнение в копейках).
    fieldErrors.advance_amount = DEAL_SCHEDULE_MESSAGES.advanceOverValue;
  }

  const advanceDate = validateAdvanceDate(source.advance_date);
  if (advanceDate.error || (required && advanceDate.empty)) {
    fieldErrors.advance_date = DEAL_SCHEDULE_MESSAGES.advanceDateRequired;
  } else if (advanceDate.format) {
    fieldErrors.advance_date = DEAL_SCHEDULE_MESSAGES.advanceDateFormat;
  }

  // НДС по умолчанию «Без НДС»: пустое значение допустимо всегда.
  const vatText = asText(source.vat_mode);
  let vatMode = vatText === null ? '' : vatText.trim();
  if (vatMode === '') {
    vatMode = DEAL_SCHEDULE_VAT_NONE;
  } else if (!DEAL_SCHEDULE_VAT_MODES.includes(vatMode)) {
    fieldErrors.vat_mode = DEAL_SCHEDULE_MESSAGES.vatRequired;
  }

  return {
    lease_value: typeof value.value === 'number' ? value.value : null,
    lease_term_months: typeof term.value === 'number' ? term.value : null,
    lease_rate_percent: typeof rate.value === 'number' ? rate.value : null,
    advance_amount: typeof advance.value === 'number' ? advance.value : null,
    advance_date: typeof advanceDate.value === 'string' ? advanceDate.value : null,
    vat_mode: vatMode,
  };
}
