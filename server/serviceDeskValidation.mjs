/**
 * Проверка полей настроек Service Desk: справочники, цели SLA и календарь.
 * Общий вид ответа как в остальных разделах: `{ ok, fieldErrors }` или `{ ok, data }`.
 */

const MAX_TITLE = 100;

function asText(value) {
  return typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value);
}

/** Название значения справочника: обязательно, до 100 символов, уникально внутри справочника. */
export function validateCatalogTitle(title, { titleTaken = false } = {}) {
  const value = asText(title).trim();
  if (value === '') return { ok: false, fieldErrors: { title: 'Введите название' } };
  if (value.length > MAX_TITLE) {
    return { ok: false, fieldErrors: { title: `Не более ${MAX_TITLE} символов` } };
  }
  if (titleTaken) {
    return { ok: false, fieldErrors: { title: 'Такое название уже есть в справочнике' } };
  }
  return { ok: true, data: value };
}

/** Цель SLA в часах: положительное число не больше года рабочих часов. */
export function validateSlaHours(hours) {
  const value = typeof hours === 'number' ? hours : Number.parseFloat(asText(hours).replace(',', '.'));
  if (!Number.isFinite(value) || value <= 0) {
    return { ok: false, fieldErrors: { hours: 'Укажите положительное число часов' } };
  }
  if (value > 3000) return { ok: false, fieldErrors: { hours: 'Слишком большое значение' } };
  return { ok: true, data: value };
}

/** Порог риска нарушения SLA: доля от 0 до 1. */
export function validateRiskThreshold(value) {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(asText(value).replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
    return { ok: false, fieldErrors: { risk_threshold: 'Укажите долю от 0 до 1' } };
  }
  return { ok: true, data: parsed };
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^\d{2}:\d{2}$/;

/** Исключение рабочего календаря: дата, тип и необязательное нестандартное время. */
export function validateCalendarException(body) {
  const fieldErrors = {};
  const date = asText(body.date).trim();
  if (!DATE_PATTERN.test(date)) fieldErrors.date = 'Укажите дату';
  const kind = asText(body.kind).trim() === 'work' ? 'work' : asText(body.kind).trim() === 'off' ? 'off' : '';
  if (kind === '') fieldErrors.kind = 'Выберите тип дня';

  let startTime = asText(body.start_time).trim() || null;
  let endTime = asText(body.end_time).trim() || null;
  if (startTime && !TIME_PATTERN.test(startTime)) fieldErrors.start_time = 'Формат времени ЧЧ:ММ';
  if (endTime && !TIME_PATTERN.test(endTime)) fieldErrors.end_time = 'Формат времени ЧЧ:ММ';
  if (!fieldErrors.start_time && !fieldErrors.end_time && startTime && endTime) {
    if (startTime >= endTime) fieldErrors.end_time = 'Конец должен быть позже начала';
  }
  if (kind === 'off') {
    startTime = null;
    endTime = null;
  }

  const title = asText(body.title).trim();
  if (title.length > MAX_TITLE) fieldErrors.title = `Не более ${MAX_TITLE} символов`;

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, data: { date, kind, startTime, endTime, title } };
}
