/** Кавычки, которые заменяются на «лапки»: “ ” „ ‟ и прямая ". */
const QUOTE_CHARS = new Set(['"', '“', '”', '„', '‟']);

/** Перед кавычкой стоит открывающий контекст: начало, пробел или скобка. */
function isOpeningContext(before) {
  return before === '' || /\s$/.test(before) || /[([{]$/.test(before);
}

/**
 * Заменяет кавычки на «лапки»: открывающая или закрывающая определяется по
 * тексту перед кавычкой. Уже стоящие « и » не меняются.
 */
export function normalizeQuotes(text) {
  if (typeof text !== 'string' || text === '') return text;
  let result = '';
  for (const char of text) {
    if (QUOTE_CHARS.has(char)) {
      result += isOpeningContext(result) ? '«' : '»';
      continue;
    }
    result += char;
  }
  return result;
}