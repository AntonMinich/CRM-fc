/**
 * Серверная проверка карточки сделки и подготовка данных.
 * Правила совпадают с клиентской проверкой src/features/crm/utils/validateDealForm.ts.
 */

import {
  DEAL_CRM_COLUMNS,
  DEAL_CRM_TYPES,
  DEAL_LOSS_STATUS,
  DEAL_SCHEDULE_STAGE,
  dealLeaseItemRequired,
  dealScheduleAvailable,
} from './dealsColumns.mjs';
import { validateDealScheduleFields, dealScheduleStarted } from './dealScheduleValidation.mjs';
import { validateDealLeaseItemFields } from './leaseItemValidation.mjs';

/** Лимиты длины: те же значения в форме, API и базе. */
export const DEAL_LIMITS = {
  title: 30,
  comment: 500,
};

/** Статус по умолчанию — первый столбец выбранной CRM («Новая» для «Авто»). */
export function defaultDealStatus(crmType) {
  return DEAL_CRM_COLUMNS[crmType]?.[0] ?? null;
}

export {
  DEAL_CRM_COLUMNS,
  DEAL_CRM_TYPES,
  DEAL_LOSS_STATUS,
  DEAL_SCHEDULE_STAGE,
  dealLeaseItemRequired,
  dealScheduleAvailable,
};

/** Коды справочников карточки сделки. */
export const DEAL_CHANNEL_DICTIONARY = 'channels';
export const DEAL_LOSS_REASON_DICTIONARY = 'loss_reasons';

/** Наименование: буквы, цифры и пробелы. */
export const DEAL_TITLE_PATTERN = /^[\p{L}\p{N} ]+$/u;

/** Сообщения об ошибках полей. */
export const DEAL_FIELD_MESSAGES = {
  titleRequired: 'Укажите наименование',
  titleLength: `Наименование не длиннее ${DEAL_LIMITS.title} символов`,
  titleSymbols: 'Только буквы и цифры',
  client: 'Выберите клиента',
  manager: 'Выберите менеджера',
  crmType: 'Неизвестный тип CRM',
  status: 'Неизвестный статус сделки',
  comment: `Комментарий не должен превышать ${DEAL_LIMITS.comment} символов`,
  supplier: 'Поставщик не найден',
  channel: 'Канал не найден',
  lossReason: 'Выберите причину проигрыша',
  potential: 'Укажите потенциал',
  potentialFormat: 'Потенциал: число не меньше нуля, до двух знаков после запятой',
};

/** Потенциал: обязательное неотрицательное число, до двух знаков после запятой. */
function validatePotential(value) {
  const text = asText(value);
  if (text === null) return { error: true };
  const trimmed = text.trim();
  if (trimmed === '') return { empty: true };
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return { format: true };
  const number = Number(trimmed);
  if (!Number.isFinite(number) || number < 0) return { format: true };
  return { value: Math.round(number * 100) / 100 };
}

function asText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return null;
}

/** Необязательный текст: внешние пробелы убираются, пустое значение -> null. */
function optionalText(value) {
  const text = asText(value);
  if (text === null) return { error: true };
  const trimmed = text.trim();
  return { value: trimmed === '' ? null : trimmed };
}

/**
 * Общие поля карточки: наименование, клиент, менеджер, статус и комментарий.
 * Статус проверяется по столбцам переданной CRM; ошибки складываются в fieldErrors.
 */
function collectDealFields(body, deps, crmType, fieldErrors) {
  const titleRaw = asText(body.title);
  const title = titleRaw === null ? '' : titleRaw.trim();
  if (title === '') {
    fieldErrors.title = DEAL_FIELD_MESSAGES.titleRequired;
  } else if (title.length > DEAL_LIMITS.title) {
    fieldErrors.title = DEAL_FIELD_MESSAGES.titleLength;
  } else if (!DEAL_TITLE_PATTERN.test(title)) {
    fieldErrors.title = DEAL_FIELD_MESSAGES.titleSymbols;
  }

  const clientRaw = asText(body.client_id);
  const clientId = clientRaw === null ? '' : clientRaw.trim();
  if (clientId === '' || !deps.clientExists(clientId)) {
    fieldErrors.client_id = DEAL_FIELD_MESSAGES.client;
  }

  // Менеджер по умолчанию — пользователь, создающий сделку.
  const managerRaw = asText(body.manager_user_id);
  let managerId = managerRaw === null ? '' : managerRaw.trim();
  if (managerId === '' && deps.currentUserId) managerId = deps.currentUserId;
  if (managerId === '' || !deps.isManagerSelectable(managerId)) {
    fieldErrors.manager_user_id = DEAL_FIELD_MESSAGES.manager;
  }

  // Статус необязателен: по умолчанию — первый столбец выбранной CRM.
  const statusRaw = asText(body.status);
  let status = statusRaw === null ? '' : statusRaw.trim();
  if (DEAL_CRM_TYPES.includes(crmType)) {
    if (status === '') {
      status = defaultDealStatus(crmType);
    } else if (!DEAL_CRM_COLUMNS[crmType].includes(status)) {
      fieldErrors.status = DEAL_FIELD_MESSAGES.status;
    }
  }

  // Комментарий необязателен: проверяется только длина после удаления пробелов
  // по краям. Переводы строк внутри допустимы.
  const comment = optionalText(body.comment);
  if (comment.error || (comment.value && comment.value.length > DEAL_LIMITS.comment)) {
    fieldErrors.comment = DEAL_FIELD_MESSAGES.comment;
  }

  // Потенциал обязателен: неотрицательное число до двух знаков после запятой.
  const potential = validatePotential(body.potential);
  if (potential.error || potential.empty) {
    fieldErrors.potential = DEAL_FIELD_MESSAGES.potential;
  } else if (potential.format) {
    fieldErrors.potential = DEAL_FIELD_MESSAGES.potentialFormat;
  }

  // Поставщик и канал необязательны: пустое значение сохраняется как NULL.
  const supplierRaw = asText(body.supplier_id);
  const supplierId = supplierRaw === null ? '' : supplierRaw.trim();
  if (supplierId !== '' && !deps.supplierExists(supplierId)) {
    fieldErrors.supplier_id = DEAL_FIELD_MESSAGES.supplier;
  }

  const channelRaw = asText(body.channel_value_id);
  const channelId = channelRaw === null ? '' : channelRaw.trim();
  if (channelId !== '' && !deps.dictionaryValueBelongsTo(channelId, DEAL_CHANNEL_DICTIONARY)) {
    fieldErrors.channel_value_id = DEAL_FIELD_MESSAGES.channel;
  }

  // Причина проигрыша обязательна только для статуса «Проиграна»; при другом
  // статусе значение очищается.
  const lossRaw = asText(body.loss_reason_value_id);
  let lossReasonId = lossRaw === null ? '' : lossRaw.trim();
  if (status === DEAL_LOSS_STATUS) {
    if (
      lossReasonId === '' ||
      !deps.dictionaryValueBelongsTo(lossReasonId, DEAL_LOSS_REASON_DICTIONARY)
    ) {
      fieldErrors.loss_reason_value_id = DEAL_FIELD_MESSAGES.lossReason;
    }
  } else {
    lossReasonId = '';
  }

  // «Предмет лизинга неизвестен»: поля марки, модели, года и пробега не нужны.
  const leaseItemUnknown = body.lease_item_unknown === true;

  return {
    title,
    client_id: clientId,
    manager_user_id: managerId,
    status,
    comment: comment.value,
    potential: typeof potential.value === 'number' ? potential.value : 0,
    supplier_id: supplierId === '' ? null : supplierId,
    channel_value_id: channelId === '' ? null : channelId,
    loss_reason_value_id: lossReasonId === '' ? null : lossReasonId,
    lease_item_unknown: leaseItemUnknown,
    // Поля вкладки «График»: формат проверяется всегда, обязательность — на
    // этапе «Коммерческое предложение» и позже, если поля уже заполняются.
    ...validateDealScheduleFields(body, fieldErrors, {
      required: dealScheduleAvailable(crmType, status) && dealScheduleStarted(body),
      valueWithVat: typeof potential.value === 'number' ? potential.value : 0,
    }),
    // Поля вкладки «Предмет лизинга»: обязательны с этапа «Коммерческое
    // предложение» и позже, кроме статуса «Проиграна».
    ...validateDealLeaseItemFields(body, fieldErrors, {
      required: dealLeaseItemRequired(crmType, status),
      unknown: leaseItemUnknown,
      markExists: deps.markExists,
      modelBelongsToMark: deps.modelBelongsToMark,
    }),
  };
}

/**
 * Проверяет тело запроса создания сделки: тип CRM приходит от клиента.
 * @param {unknown} payload тело запроса
 * @param {{
 *   clientExists: (id: string) => boolean,
 *   isManagerSelectable: (id: string) => boolean,
 *   currentUserId: string|null,
 *   supplierExists: (id: string) => boolean,
 *   dictionaryValueBelongsTo: (id: string, code: string) => boolean,
 * }} deps
 * @returns {{ ok: true, data: object } | { ok: false, fieldErrors: Record<string, string> }}
 */
export function validateDealPayload(payload, deps) {
  const body = payload && typeof payload === 'object' ? payload : {};
  const fieldErrors = {};

  const crmRaw = asText(body.crm_type);
  const crmType = crmRaw === null ? '' : crmRaw.trim();
  if (!DEAL_CRM_TYPES.includes(crmType)) {
    fieldErrors.crm_type = DEAL_FIELD_MESSAGES.crmType;
  }

  const fields = collectDealFields(body, deps, crmType, fieldErrors);

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors };
  }
  return { ok: true, data: { ...fields, crm_type: crmType } };
}

/**
 * Проверяет тело запроса обновления сделки. Тип CRM не меняется: статус
 * проверяется по столбцам уже выбранной CRM.
 * @param {unknown} payload тело запроса
 * @param {{ clientExists: (id: string) => boolean, isManagerSelectable: (id: string) => boolean, currentUserId: string|null, supplierExists: (id: string) => boolean, dictionaryValueBelongsTo: (id: string, code: string) => boolean }} deps
 * @param {string} crmType тип CRM существующей сделки
 * @returns {{ ok: true, data: object } | { ok: false, fieldErrors: Record<string, string> }}
 */
export function validateDealUpdatePayload(payload, deps, crmType) {
  const body = payload && typeof payload === 'object' ? payload : {};
  const fieldErrors = {};
  const fields = collectDealFields(body, deps, crmType, fieldErrors);

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors };
  }
  return { ok: true, data: fields };
}
