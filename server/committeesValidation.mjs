/**
 * Проверка полей модуля «Комитет»: участники, голос и сообщение чата.
 * Правила и сообщения совпадают с клиентской проверкой
 * src/features/committees/utils/validateCommitteeForms.ts.
 */

import {
  COMMITTEE_CHATS,
  COMMITTEE_CONDITIONS,
  COMMITTEE_DECISIONS,
  COMMITTEE_MESSAGE_LIMIT,
  COMMITTEE_STATUS_CONDITIONS,
} from './committeesRepository.mjs';

/** Сообщения об ошибках полей. */
export const COMMITTEE_FIELD_MESSAGES = {
  user: 'Выберите пользователя',
  momentFormat: 'Введите дату и время',
  periodOrder: '«По» не раньше «С»',
  decision: 'Выберите решение',
  conditionUnknown: 'Неизвестное условие',
  conditions: 'Отметьте хотя бы одно условие',
  chat: 'Неизвестный чат',
  message: 'Введите сообщение',
  messageLength: `Не более ${COMMITTEE_MESSAGE_LIMIT} символов`,
  replacedUser: 'Выберите заменяемого участника',
  substituteUser: 'Выберите заменяющего пользователя',
  sameUser: 'Заменяющий должен отличаться от заменяемого',
};

function asText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return null;
}

/** Момент периода: пустое значение -> null (без ограничения), иначе ISO-строка. */
function validateMoment(value) {
  const text = asText(value);
  if (text === null) return { error: true };
  const trimmed = text.trim();
  if (trimmed === '') return { value: null };
  const time = Date.parse(trimmed);
  if (!Number.isFinite(time)) return { format: true };
  return { value: new Date(time).toISOString() };
}

/**
 * Проверяет тело запроса участника комитета: пользователь обязателен при
 * добавлении, период необязателен, но «по» не раньше «с».
 */
export function validateCommitteeMemberPayload(payload, { partial = false } = {}) {
  const body = payload && typeof payload === 'object' ? payload : {};
  const fieldErrors = {};
  const data = {};

  if (!partial) {
    const userRaw = asText(body.user_id);
    const userId = userRaw === null ? '' : userRaw.trim();
    if (userId === '') fieldErrors.user_id = COMMITTEE_FIELD_MESSAGES.user;
    else data.user_id = userId;
  }

  const from = validateMoment(body.starts_at);
  if (from.error || from.format) fieldErrors.starts_at = COMMITTEE_FIELD_MESSAGES.momentFormat;
  else data.starts_at = from.value;

  const to = validateMoment(body.ends_at);
  if (to.error || to.format) fieldErrors.ends_at = COMMITTEE_FIELD_MESSAGES.momentFormat;
  else data.ends_at = to.value;

  if (data.starts_at && data.ends_at && data.ends_at < data.starts_at) {
    fieldErrors.ends_at = COMMITTEE_FIELD_MESSAGES.periodOrder;
  }

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, data };
}

/**
 * Проверяет голос участника: одно решение из списка, а для решения «Одобрено с
 * доп. условиями» — хотя бы одно отмеченное условие.
 */
export function validateCommitteeVotePayload(payload) {
  const body = payload && typeof payload === 'object' ? payload : {};
  const fieldErrors = {};

  const decisionRaw = asText(body.decision);
  const decision = decisionRaw === null ? '' : decisionRaw.trim();
  if (!COMMITTEE_DECISIONS.includes(decision)) {
    fieldErrors.decision = COMMITTEE_FIELD_MESSAGES.decision;
  }

  const raw = Array.isArray(body.conditions) ? body.conditions : [];
  const conditions = [
    ...new Set(
      raw
        .map((item) => asText(item))
        .filter((item) => typeof item === 'string' && COMMITTEE_CONDITIONS.includes(item)),
    ),
  ];
  if (raw.length > 0 && conditions.length === 0) {
    fieldErrors.conditions = COMMITTEE_FIELD_MESSAGES.conditionUnknown;
  }
  // Условия относятся только к решению «Одобрено с доп. условиями».
  const withConditions = decision === COMMITTEE_STATUS_CONDITIONS;
  if (withConditions && conditions.length === 0) {
    fieldErrors.conditions = COMMITTEE_FIELD_MESSAGES.conditions;
  }

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, data: { decision, conditions: withConditions ? conditions : [] } };
}

/**
 * Проверяет тело запроса замены участника: заменяемый и замещающий обязательны
 * и различны, срок необязателен, «по» не раньше «с».
 */
export function validateCommitteeSubstitutionPayload(payload, { partial = false } = {}) {
  const body = payload && typeof payload === 'object' ? payload : {};
  const fieldErrors = {};
  const data = {};

  const replacedRaw = asText(body.replaced_user_id);
  const replacedId = replacedRaw === null ? '' : replacedRaw.trim();
  if (!partial) {
    if (replacedId === '') fieldErrors.replaced_user_id = COMMITTEE_FIELD_MESSAGES.replacedUser;
    else data.replaced_user_id = replacedId;
  }

  const substituteRaw = asText(body.substitute_user_id);
  const substituteId = substituteRaw === null ? '' : substituteRaw.trim();
  if (substituteId === '') {
    fieldErrors.substitute_user_id = COMMITTEE_FIELD_MESSAGES.substituteUser;
  } else {
    data.substitute_user_id = substituteId;
  }

  // Заменяющий и заменяемый — разные пользователи.
  if (
    replacedId !== '' &&
    substituteId !== '' &&
    !fieldErrors.replaced_user_id &&
    !fieldErrors.substitute_user_id &&
    replacedId === substituteId
  ) {
    fieldErrors.substitute_user_id = COMMITTEE_FIELD_MESSAGES.sameUser;
  }

  const from = validateMoment(body.starts_at);
  if (from.error || from.format) fieldErrors.starts_at = COMMITTEE_FIELD_MESSAGES.momentFormat;
  else data.starts_at = from.value;

  const to = validateMoment(body.ends_at);
  if (to.error || to.format) fieldErrors.ends_at = COMMITTEE_FIELD_MESSAGES.momentFormat;
  else data.ends_at = to.value;

  if (data.starts_at && data.ends_at && data.ends_at < data.starts_at) {
    fieldErrors.ends_at = COMMITTEE_FIELD_MESSAGES.periodOrder;
  }

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, data };
}

/** Проверяет сообщение чата: известный чат и непустой текст. */
export function validateCommitteeMessagePayload(payload) {
  const body = payload && typeof payload === 'object' ? payload : {};
  const fieldErrors = {};

  const chatRaw = asText(body.chat);
  const chat = chatRaw === null ? '' : chatRaw.trim();
  if (!COMMITTEE_CHATS.includes(chat)) fieldErrors.chat = COMMITTEE_FIELD_MESSAGES.chat;

  const bodyRaw = asText(body.body);
  const text = bodyRaw === null ? '' : bodyRaw.trim();
  if (text === '') fieldErrors.body = COMMITTEE_FIELD_MESSAGES.message;
  else if (text.length > COMMITTEE_MESSAGE_LIMIT) {
    fieldErrors.body = COMMITTEE_FIELD_MESSAGES.messageLength;
  }

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, data: { chat, body: text } };
}
