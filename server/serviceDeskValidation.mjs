/**
 * Проверка полей Service Desk: направления, шаблоны и новая заявка.
 * Ответ как в остальных разделах: `{ ok, fieldErrors }` или `{ ok, data }`.
 */

function asText(value) {
  return typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value);
}

const MAX_DIRECTION_TITLE = 100;
const MAX_DIRECTION_DESCRIPTION = 300;
const MAX_TEMPLATE_TITLE = 100;
const MAX_REQUEST_TYPE_TITLE = 100;
const MAX_REQUEST_TITLE = 200;
const MAX_REQUEST_DESCRIPTION = 800;

/** Рабочие дни недели: 1 — понедельник, 7 — воскресенье. */
const WORKDAY_NUMBERS = [1, 2, 3, 4, 5, 6, 7];
const TIME_PATTERN = /^\d{2}:\d{2}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CALENDAR_KINDS = ['holiday', 'workday'];

/** Настройки рабочего времени: хотя бы один день, конец позже начала. */
export function validateCalendarSettingsPayload(body) {
  const fieldErrors = {};
  const workdays = Array.isArray(body.workdays)
    ? body.workdays
        .map((value) => Number.parseInt(value, 10))
        .filter((value) => WORKDAY_NUMBERS.includes(value))
    : [];
  if (workdays.length === 0) fieldErrors.workdays = 'Выберите хотя бы один рабочий день';
  const dayStart = asText(body.day_start).trim();
  const dayEnd = asText(body.day_end).trim();
  if (!TIME_PATTERN.test(dayStart)) fieldErrors.day_start = 'Укажите время';
  if (!TIME_PATTERN.test(dayEnd)) fieldErrors.day_end = 'Укажите время';
  if (!fieldErrors.day_start && !fieldErrors.day_end && dayEnd <= dayStart) {
    fieldErrors.day_end = 'Конец должен быть позже начала';
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, data: { workdays, dayStart, dayEnd } };
}

/** Новое исключение календаря: период, тип, название. */
export function validateCalendarExceptionPayload(body) {
  const fieldErrors = {};
  const dateFrom = asText(body.date_from).trim();
  const dateTo = asText(body.date_to).trim() || dateFrom;
  if (!DATE_PATTERN.test(dateFrom)) fieldErrors.date_from = 'Укажите дату';
  if (!DATE_PATTERN.test(dateTo)) fieldErrors.date_to = 'Укажите дату';
  const kind = asText(body.kind).trim();
  if (!CALENDAR_KINDS.includes(kind)) fieldErrors.kind = 'Выберите тип';
  const title = asText(body.title).trim();
  if (title === '') fieldErrors.title = 'Укажите название';
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  if (dateTo < dateFrom) return { ok: false, fieldErrors: { date_to: 'Конец раньше начала' } };
  return { ok: true, data: { dateFrom, dateTo, kind, title } };
}

/** Правка исключения календаря. */
export function validateCalendarExceptionPatch(body) {
  const fieldErrors = {};
  const data = {};
  if (body.kind !== undefined) {
    const kind = asText(body.kind).trim();
    if (!CALENDAR_KINDS.includes(kind)) fieldErrors.kind = 'Выберите тип';
    else data.kind = kind;
  }
  if (body.title !== undefined) {
    const title = asText(body.title).trim();
    if (title === '') fieldErrors.title = 'Укажите название';
    else data.title = title;
  }
  if (body.is_active !== undefined) data.isActive = body.is_active === true;
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, data };
}

/** Направление: название обязательно, уникальность проверяет вызывающая сторона. */
export function validateDirectionPayload(body, { partial = false } = {}) {
  const fieldErrors = {};
  const data = {};
  if (!partial || body.title !== undefined) {
    const title = asText(body.title).trim();
    if (title === '') fieldErrors.title = 'Введите название';
    else if (title.length > MAX_DIRECTION_TITLE) {
      fieldErrors.title = `Не более ${MAX_DIRECTION_TITLE} символов`;
    } else data.title = title;
  }
  if (body.description !== undefined) {
    const description = asText(body.description).trim();
    if (description.length > MAX_DIRECTION_DESCRIPTION) {
      fieldErrors.description = `Не более ${MAX_DIRECTION_DESCRIPTION} символов`;
    } else data.description = description;
  }
  if (body.icon !== undefined) {
    const icon = asText(body.icon).trim();
    if (icon === '') fieldErrors.icon = 'Выберите иконку';
    else data.icon = icon;
  }
  if (body.is_active !== undefined) data.isActive = body.is_active === true;
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, data };
}

/** Шаблон: название обязательно, уникальность внутри направления. */
export function validateTemplatePayload(body, { partial = false } = {}) {
  const fieldErrors = {};
  const data = {};
  if (!partial || body.title !== undefined) {
    const title = asText(body.title).trim();
    if (title === '') fieldErrors.title = 'Введите название';
    else if (title.length > MAX_TEMPLATE_TITLE) {
      fieldErrors.title = `Не более ${MAX_TEMPLATE_TITLE} символов`;
    } else data.title = title;
  }
  if (body.is_active !== undefined) data.isActive = body.is_active === true;
  // Тип запроса: пустое значение снимает выбор; иначе — идентификатор типа.
  if (body.request_type_id !== undefined) {
    const requestTypeId = asText(body.request_type_id).trim();
    data.requestTypeId = requestTypeId === '' ? null : requestTypeId;
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, data };
}

/** Тип запроса: название обязательно, уникальность проверяет вызывающая сторона. */
export function validateRequestTypePayload(body, { partial = false } = {}) {
  const fieldErrors = {};
  const data = {};
  if (!partial || body.title !== undefined) {
    const title = asText(body.title).trim();
    if (title === '') fieldErrors.title = 'Укажите название';
    else if (title.length > MAX_REQUEST_TYPE_TITLE) {
      fieldErrors.title = `Не более ${MAX_REQUEST_TYPE_TITLE} символов`;
    } else data.title = title;
  }
  if (body.is_active !== undefined) data.isActive = body.is_active === true;
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, data };
}

/** Вложения заявки: имя, тип и содержимое в base64; лимитов нет. */
function normalizeFiles(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      fileName: asText(item.file_name).trim() || 'файл',
      mimeType: asText(item.mime_type).trim() || 'application/octet-stream',
      dataBase64: asText(item.data_base64),
    }))
    .filter((file) => file.dataBase64 !== '');
}

/** Новая заявка: направление, наименование и описание обязательны. */
export function validateRequestPayload(body) {
  const fieldErrors = {};
  const directionId = asText(body.direction_id).trim();
  if (directionId === '') fieldErrors.direction_id = 'Выберите направление';

  const title = asText(body.title).trim();
  if (title === '') fieldErrors.title = 'Укажите наименование';
  else if (title.length > MAX_REQUEST_TITLE) {
    fieldErrors.title = `Не более ${MAX_REQUEST_TITLE} символов`;
  }

  const description = asText(body.description).trim();
  if (description === '') fieldErrors.description = 'Опишите проблему';
  else if (description.length > MAX_REQUEST_DESCRIPTION) {
    fieldErrors.description = `Не более ${MAX_REQUEST_DESCRIPTION} символов`;
  }

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return {
    ok: true,
    data: {
      directionId,
      title,
      description,
      /** Инициатор: по умолчанию им становится создающий заявку. */
      initiatorUserId: asText(body.initiator_user_id).trim() || null,
      /** Тип запроса: задают только руководители Service Desk. */
      requestTypeId: asText(body.request_type_id).trim() || null,
      files: normalizeFiles(body.files),
    },
  };
}
