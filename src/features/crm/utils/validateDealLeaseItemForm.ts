/**
 * Клиентская проверка полей вкладки «Предмет лизинга» карточки сделки.
 * Правила и сообщения совпадают с серверной проверкой server/leaseItemValidation.mjs.
 */

import type { DealFormErrors, DealFormValues } from '../types';

/** Нижняя граница года выпуска. */
export const LEASE_ITEM_YEAR_MIN = 1990;

/** Сообщения об ошибках полей вкладки «Предмет лизинга». */
export const LEASE_ITEM_MESSAGES = {
  mark: 'Выберите марку',
  model: 'Выберите модель',
  modelMismatch: 'Модель не принадлежит выбранной марке',
  yearRequired: 'Заполните поле',
  yearFormat: 'Год: четыре цифры',
  mileageRequired: 'Заполните поле',
  mileageFormat: 'Пробег: целое число не меньше нуля',
} as const;

/** Верхняя граница года выпуска: текущий год + 1. */
export function leaseItemYearMax(now = new Date()): number {
  return now.getFullYear() + 1;
}

/** Поля вкладки «Предмет лизинга» в форме сделки. */
export type DealLeaseItemFormValues = Pick<
  DealFormValues,
  'leaseItemMarkId' | 'leaseItemModelId' | 'leaseItemYear' | 'leaseItemMileage'
>;

/**
 * Проверяет поля вкладки «Предмет лизинга».
 *
 * @param values значения формы
 * @param options.required поля обязательны (этап «Коммерческое предложение» и
 *   позже, кроме статуса «Проиграна»)
 * @param options.modelBelongsToMark модель принадлежит выбранной марке
 */
export function validateDealLeaseItemForm(
  values: DealLeaseItemFormValues,
  options: {
    required?: boolean;
    /** «Предмет лизинга неизвестен»: поля марки, модели, года и пробега не проверяются. */
    unknown?: boolean;
    modelBelongsToMark?: (modelId: string, markId: string) => boolean;
  } = {},
): DealFormErrors {
  const errors: DealFormErrors = {};
  // «Предмет лизинга неизвестен»: поля не заполняются и не проверяются.
  if (options.unknown === true) return errors;
  const required = options.required === true;
  const belongs = options.modelBelongsToMark ?? (() => true);

  const markId = values.leaseItemMarkId.trim();
  if (markId === '' && required) {
    errors.leaseItemMarkId = LEASE_ITEM_MESSAGES.mark;
  }

  const modelId = values.leaseItemModelId.trim();
  if (modelId === '') {
    if (required) errors.leaseItemModelId = LEASE_ITEM_MESSAGES.model;
  } else if (markId === '') {
    errors.leaseItemMarkId = LEASE_ITEM_MESSAGES.mark;
  } else if (!belongs(modelId, markId)) {
    errors.leaseItemModelId = LEASE_ITEM_MESSAGES.modelMismatch;
  }

  const year = values.leaseItemYear.trim();
  if (year === '') {
    if (required) errors.leaseItemYear = LEASE_ITEM_MESSAGES.yearRequired;
  } else if (!/^\d{4}$/.test(year)) {
    errors.leaseItemYear = LEASE_ITEM_MESSAGES.yearFormat;
  } else {
    const number = Number(year);
    if (number < LEASE_ITEM_YEAR_MIN || number > leaseItemYearMax()) {
      errors.leaseItemYear = LEASE_ITEM_MESSAGES.yearFormat;
    }
  }

  const mileage = values.leaseItemMileage.trim();
  if (mileage === '') {
    if (required) errors.leaseItemMileage = LEASE_ITEM_MESSAGES.mileageRequired;
  } else if (!/^\d+$/.test(mileage)) {
    errors.leaseItemMileage = LEASE_ITEM_MESSAGES.mileageFormat;
  }

  return errors;
}

/** Значение года для запроса: целое число или null. */
export function toLeaseItemYear(value: string): number | null {
  const trimmed = value.trim();
  return /^\d{4}$/.test(trimmed) ? Number(trimmed) : null;
}

/** Значение пробега для запроса: целое число или null. */
export function toLeaseItemMileage(value: string): number | null {
  const trimmed = value.trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null;
}

/** Число из сделки для поля формы: пустое значение показывается пустым полем. */
export function toLeaseItemNumberValue(value: number | null): string {
  return value === null || value === undefined ? '' : String(value);
}
