/**
 * Проверка полей вкладки «Предмет лизинга» карточки сделки и подготовка данных.
 * Правила совпадают с клиентской проверкой
 * src/features/crm/utils/validateDealLeaseItemForm.ts.
 *
 * Поля обязательны с этапа «Коммерческое предложение» и позже, кроме статуса
 * «Проиграна»; до этого этапа пустые значения сохраняются как NULL.
 */

import { DICTIONARY_VALUE_LIMIT } from './dictionariesValidation.mjs';

/** Нижняя граница года выпуска. */
export const LEASE_ITEM_YEAR_MIN = 1990;

/** Сообщения проверки наименования марки или модели. */
export const LEASE_ITEM_NAME_MESSAGES = {
  required: 'Укажите наименование',
  length: `Наименование не длиннее ${DICTIONARY_VALUE_LIMIT} символов`,
};

/**
 * Проверка наименования марки или модели: текст обязателен, длина ограничена.
 * @param {unknown} payload тело запроса
 * @returns {{ ok: true, data: { name: string } } | { ok: false, fieldErrors: Record<string, string> }}
 */
export function validateVehicleName(payload) {
  const body = payload && typeof payload === 'object' ? payload : {};
  const raw = body.name;
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text === '') {
    return { ok: false, fieldErrors: { name: LEASE_ITEM_NAME_MESSAGES.required } };
  }
  if (text.length > DICTIONARY_VALUE_LIMIT) {
    return { ok: false, fieldErrors: { name: LEASE_ITEM_NAME_MESSAGES.length } };
  }
  return { ok: true, data: { name: text } };
}

/** Сообщения об ошибках полей вкладки «Предмет лизинга». */
export const LEASE_ITEM_MESSAGES = {
  mark: 'Выберите марку',
  model: 'Выберите модель',
  modelMismatch: 'Модель не принадлежит выбранной марке',
  yearRequired: 'Заполните поле',
  yearFormat: 'Год: четыре цифры',
  mileageRequired: 'Заполните поле',
  mileageFormat: 'Пробег: целое число не меньше нуля',
};

/** Верхняя граница года выпуска: текущий год + 1. */
export function leaseItemYearMax(now = new Date()) {
  return now.getFullYear() + 1;
}

function asText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return null;
}

/** Год выпуска: целое число из четырёх цифр в допустимом диапазоне. */
function validateYear(value, now) {
  const text = asText(value);
  if (text === null) return { error: true };
  const trimmed = text.trim();
  if (trimmed === '') return { empty: true };
  if (!/^\d{4}$/.test(trimmed)) return { format: true };
  const year = Number(trimmed);
  if (year < LEASE_ITEM_YEAR_MIN || year > leaseItemYearMax(now)) return { format: true };
  return { value: year };
}

/** Пробег: целое неотрицательное число. */
function validateMileage(value) {
  const text = asText(value);
  if (text === null) return { error: true };
  const trimmed = text.trim();
  if (trimmed === '') return { empty: true };
  if (!/^\d+$/.test(trimmed)) return { format: true };
  return { value: Number(trimmed) };
}

/**
 * Проверяет поля вкладки «Предмет лизинга» и собирает значения для сохранения.
 *
 * @param {unknown} body тело запроса или сохранённая сделка
 * @param {Record<string, string>} fieldErrors накопитель ошибок полей
 * @param {{
 *   required?: boolean,
 *   markExists: (id: string) => boolean,
 *   modelBelongsToMark: (modelId: string, markId: string) => boolean,
 *   now?: Date,
 * }} options
 * @returns {object} значения полей вкладки для сохранения
 */
export function validateDealLeaseItemFields(body, fieldErrors, options) {
  const source = body && typeof body === 'object' ? body : {};
  const required = options.required === true;
  const now = options.now ?? new Date();

  // «Предмет лизинга неизвестен»: поля скрываются и не проверяются — предмет
  // считается неуказанным, и переход на «Подготовку документов» не выполняется.
  if (options.unknown === true) {
    return {
      lease_item_mark_id: null,
      lease_item_model_id: null,
      lease_item_year: null,
      lease_item_mileage: null,
    };
  }

  const markRaw = asText(source.lease_item_mark_id);
  const markId = markRaw === null ? '' : markRaw.trim();
  const markValid = markId !== '' && options.markExists(markId);
  if (markId === '') {
    if (required) fieldErrors.lease_item_mark_id = LEASE_ITEM_MESSAGES.mark;
  } else if (!markValid) {
    fieldErrors.lease_item_mark_id = LEASE_ITEM_MESSAGES.mark;
  }

  const modelRaw = asText(source.lease_item_model_id);
  const modelId = modelRaw === null ? '' : modelRaw.trim();
  if (modelId === '') {
    if (required) fieldErrors.lease_item_model_id = LEASE_ITEM_MESSAGES.model;
  } else if (!markValid) {
    // Модель без марки не сохраняется: сначала выбирается марка.
    fieldErrors.lease_item_mark_id = LEASE_ITEM_MESSAGES.mark;
  } else if (!options.modelBelongsToMark(modelId, markId)) {
    fieldErrors.lease_item_model_id = LEASE_ITEM_MESSAGES.modelMismatch;
  }

  const year = validateYear(source.lease_item_year, now);
  if (year.error || (required && year.empty)) {
    fieldErrors.lease_item_year = LEASE_ITEM_MESSAGES.yearRequired;
  } else if (year.format) {
    fieldErrors.lease_item_year = LEASE_ITEM_MESSAGES.yearFormat;
  }

  const mileage = validateMileage(source.lease_item_mileage);
  if (mileage.error || (required && mileage.empty)) {
    fieldErrors.lease_item_mileage = LEASE_ITEM_MESSAGES.mileageRequired;
  } else if (mileage.format) {
    fieldErrors.lease_item_mileage = LEASE_ITEM_MESSAGES.mileageFormat;
  }

  const markError = fieldErrors.lease_item_mark_id;
  const modelError = fieldErrors.lease_item_model_id;
  return {
    lease_item_mark_id: markValid && !markError ? markId : null,
    lease_item_model_id: modelId !== '' && !modelError && !markError ? modelId : null,
    lease_item_year: typeof year.value === 'number' ? year.value : null,
    lease_item_mileage: typeof mileage.value === 'number' ? mileage.value : null,
  };
}
