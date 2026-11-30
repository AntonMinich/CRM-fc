/** Проверка значения справочника: текст обязателен, длина ограничена. */

export const DICTIONARY_VALUE_LIMIT = 100;

export const DICTIONARY_VALUE_MESSAGES = {
  required: 'Укажите значение',
  length: `Значение не длиннее ${DICTIONARY_VALUE_LIMIT} символов`,
};

/**
 * @param {unknown} payload тело запроса
 * @returns {{ ok: true, data: { value: string } } | { ok: false, fieldErrors: Record<string, string> }}
 */
export function validateDictionaryValue(payload) {
  const body = payload && typeof payload === 'object' ? payload : {};
  const raw = body.value;
  const text = typeof raw === 'string' ? raw.trim() : '';

  if (text === '') {
    return { ok: false, fieldErrors: { value: DICTIONARY_VALUE_MESSAGES.required } };
  }
  if (text.length > DICTIONARY_VALUE_LIMIT) {
    return { ok: false, fieldErrors: { value: DICTIONARY_VALUE_MESSAGES.length } };
  }
  return { ok: true, data: { value: text } };
}
