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

const MAX_TICKET_TITLE = 200;
const MAX_DESCRIPTION = 5000;

/** Вложения: имя, тип и содержимое в base64; лимитов размера и типа нет. */
function normalizeAttachments(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      fileName: asText(item.file_name ?? item.fileName).trim() || 'файл',
      mimeType: asText(item.mime_type ?? item.mimeType).trim() || 'application/octet-stream',
      dataBase64: asText(item.data_base64 ?? item.dataBase64),
    }))
    .filter((item) => item.dataBase64 !== '');
}

/** Новая заявка: обязательны наименование и описание проблемы. */
export function validateTicketCreate(body) {
  const fieldErrors = {};
  const title = asText(body.title).trim();
  if (title === '') fieldErrors.title = 'Введите наименование';
  else if (title.length > MAX_TICKET_TITLE) {
    fieldErrors.title = `Не более ${MAX_TICKET_TITLE} символов`;
  }
  const description = asText(body.description).trim();
  if (description === '') fieldErrors.description = 'Опишите проблему';
  else if (description.length > MAX_DESCRIPTION) {
    fieldErrors.description = `Не более ${MAX_DESCRIPTION} символов`;
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return {
    ok: true,
    data: { title, description, attachments: normalizeAttachments(body.attachments) },
  };
}

/** Правка заявки: передаются только изменяемые поля. */
export function validateTicketPatch(body) {
  const fieldErrors = {};
  const data = {};
  const check = (key, max, label) => {
    if (body[key] === undefined) return;
    const value = asText(body[key]).trim();
    if (value.length > max) fieldErrors[key] = `Не более ${max} символов`;
    else data[key] = value === '' ? null : value;
  };
  if (body.title !== undefined) {
    const title = asText(body.title).trim();
    if (title === '') fieldErrors.title = 'Введите наименование';
    else if (title.length > MAX_TICKET_TITLE) {
      fieldErrors.title = `Не более ${MAX_TICKET_TITLE} символов`;
    } else data.title = title;
  }
  if (body.description !== undefined) {
    const description = asText(body.description).trim();
    if (description.length > MAX_DESCRIPTION) {
      fieldErrors.description = `Не более ${MAX_DESCRIPTION} символов`;
    } else data.description = description;
  }
  check('ticket_type_code', 60, 'Тип');
  check('platform_code', 60, 'Платформа');
  check('section_code', 120, 'Раздел или модуль');
  check('equipment_kind_code', 60, 'Вид оборудования');
  check('work_kind_code', 60, 'Вид работ');
  check('location', 200, 'Местонахождение');
  check('inventory_number', 60, 'Инвентарный номер');
  check('project_id', 80, 'Проект');
  if (body.subject_type !== undefined) {
    const type = asText(body.subject_type).trim();
    if (!['', 'deal', 'client', 'committee', 'supplier'].includes(type)) {
      fieldErrors.subject_type = 'Неизвестный предмет взаимодействия';
    } else {
      data.subjectType = type === '' ? null : type;
      data.subjectId = type === '' ? null : asText(body.subject_id).trim() || null;
    }
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, data };
}

/** Комментарий: текст обязателен, вложения и упоминания — необязательны. */
export function validateCommentPayload(body) {
  const text = asText(body.text).trim();
  if (text === '') return { ok: false, fieldErrors: { text: 'Введите текст комментария' } };
  if (text.length > MAX_DESCRIPTION) {
    return { ok: false, fieldErrors: { text: `Не более ${MAX_DESCRIPTION} символов` } };
  }
  const mentionUserIds = Array.isArray(body.mention_user_ids)
    ? body.mention_user_ids.map((id) => asText(id)).filter((id) => id !== '')
    : [];
  return {
    ok: true,
    data: { text, attachments: normalizeAttachments(body.attachments), mentionUserIds },
  };
}

/** Вложение, отправленное отдельным запросом. */
export function validateAttachmentPayload(body) {
  const attachments = normalizeAttachments([body]);
  if (attachments.length === 0) {
    return { ok: false, fieldErrors: { file: 'Выберите файл' } };
  }
  return { ok: true, data: attachments[0] };
}

/** Проект: название обязательно; состояние — активный или архивный. */
export function validateProjectPayload(body, { partial = false } = {}) {
  const fieldErrors = {};
  const data = {};
  if (!partial || body.title !== undefined) {
    const title = asText(body.title).trim();
    if (title === '') fieldErrors.title = 'Введите название';
    else if (title.length > MAX_TICKET_TITLE) {
      fieldErrors.title = `Не более ${MAX_TICKET_TITLE} символов`;
    } else data.title = title;
  }
  if (body.code !== undefined) {
    const code = asText(body.code).trim();
    if (code.length > 50) fieldErrors.code = 'Не более 50 символов';
    else data.code = code;
  }
  if (body.description !== undefined) {
    const description = asText(body.description).trim();
    if (description.length > 2000) fieldErrors.description = 'Не более 2000 символов';
    else data.description = description;
  }
  if (body.state !== undefined) {
    const state = asText(body.state).trim();
    if (state !== 'active' && state !== 'archived') {
      fieldErrors.state = 'Неизвестное состояние проекта';
    } else data.state = state;
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, data };
}

/** Типы заявок, для которых платформа обязательна. */
const PLATFORM_REQUIRED_TYPES = ['new_functionality', 'improvement', 'bug'];

/** Взятие в работу: тип, проект и обязательные поля выбранного типа. */
export function validateTakeToWork(body) {
  const fieldErrors = {};
  const ticketTypeCode = asText(body.ticket_type_code).trim();
  if (ticketTypeCode === '') fieldErrors.ticket_type_code = 'Выберите тип';

  const projectId = asText(body.project_id).trim();
  if (projectId === '') fieldErrors.project_id = 'Выберите проект';

  const platformCode = asText(body.platform_code).trim();
  if (PLATFORM_REQUIRED_TYPES.includes(ticketTypeCode) && platformCode === '') {
    fieldErrors.platform_code = 'Выберите платформу';
  }

  const equipmentKindCode = asText(body.equipment_kind_code).trim();
  const workKindCode = asText(body.work_kind_code).trim();
  if (ticketTypeCode === 'hardware' && equipmentKindCode === '') {
    fieldErrors.equipment_kind_code = 'Выберите вид оборудования';
  }
  if (ticketTypeCode === 'hardware' && workKindCode === '') {
    fieldErrors.work_kind_code = 'Выберите вид работ';
  }

  const responsibleUserId = asText(body.responsible_user_id).trim();
  if (responsibleUserId === '') fieldErrors.responsible_user_id = 'Выберите ответственного';

  const subjectType = asText(body.subject_type).trim();
  if (subjectType !== '' && !['deal', 'client', 'committee', 'supplier'].includes(subjectType)) {
    fieldErrors.subject_type = 'Неизвестный предмет взаимодействия';
  }

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return {
    ok: true,
    data: {
      ticketTypeCode,
      projectId,
      platformCode: platformCode === '' ? null : platformCode,
      sectionCode: asText(body.section_code).trim() || null,
      equipmentKindCode: equipmentKindCode === '' ? null : equipmentKindCode,
      workKindCode: workKindCode === '' ? null : workKindCode,
      location: asText(body.location).trim() || null,
      inventoryNumber: asText(body.inventory_number).trim() || null,
      subjectType: subjectType === '' ? null : subjectType,
      subjectId: subjectType === '' ? null : asText(body.subject_id).trim() || null,
      responsibleUserId,
    },
  };
}

/** Смена статуса: код статуса, комментарий и ссылка на дубликат. */
export function validateStatusPayload(body) {
  const fieldErrors = {};
  const statusCode = asText(body.status_code).trim();
  if (statusCode === '') fieldErrors.status_code = 'Выберите статус';
  const comment = asText(body.comment).trim();
  if (comment.length > MAX_DESCRIPTION) {
    fieldErrors.comment = `Не более ${MAX_DESCRIPTION} символов`;
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return {
    ok: true,
    data: {
      nextCode: statusCode,
      comment: comment === '' ? null : comment,
      duplicateTicketId: asText(body.duplicate_ticket_id).trim() || null,
    },
  };
}

/** Статусы подзадачи. */
const SUBTASK_STATUSES = ['new', 'in_progress', 'done', 'cancelled'];

/** Плановый срок закрытия: дата и обязательная причина. */
export function validateTicketDue(body) {
  const fieldErrors = {};
  const raw = asText(body.planned_due_at).trim();
  const time = Date.parse(raw);
  if (!Number.isFinite(time)) fieldErrors.planned_due_at = 'Укажите плановый срок';
  const reason = asText(body.reason).trim();
  if (reason === '') fieldErrors.reason = 'Укажите причину';
  else if (reason.length > 1000) fieldErrors.reason = 'Не более 1000 символов';
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, data: { plannedDueAt: new Date(time).toISOString(), reason } };
}

/**
 * Подзадача заявки: тема и ответственный обязательны; при правке передаются
 * только изменяемые поля.
 */
export function validateSubtaskPayload(body, { partial = false } = {}) {
  const fieldErrors = {};
  const data = {};

  if (!partial || body.title !== undefined) {
    const title = asText(body.title).trim();
    if (title === '') fieldErrors.title = 'Введите тему';
    else if (title.length > MAX_TICKET_TITLE) {
      fieldErrors.title = `Не более ${MAX_TICKET_TITLE} символов`;
    } else data.title = title;
  }

  if (body.description !== undefined) {
    const description = asText(body.description).trim();
    if (description.length > 2000) fieldErrors.description = 'Не более 2000 символов';
    else data.description = description;
  }

  if (!partial || body.responsible_user_id !== undefined) {
    const responsible = asText(body.responsible_user_id).trim();
    if (responsible === '') fieldErrors.responsible_user_id = 'Выберите ответственного';
    else data.responsibleUserId = responsible;
  }

  if (body.status !== undefined) {
    const status = asText(body.status).trim();
    if (!SUBTASK_STATUSES.includes(status)) fieldErrors.status = 'Неизвестный статус';
    else data.status = status;
  }

  if (body.planned_due_at !== undefined) {
    const raw = asText(body.planned_due_at).trim();
    if (raw === '') {
      data.plannedDueAt = null;
    } else {
      const time = Date.parse(raw);
      if (!Number.isFinite(time)) fieldErrors.planned_due_at = 'Укажите дату и время';
      else data.plannedDueAt = new Date(time).toISOString();
    }
  }

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, data };
}
