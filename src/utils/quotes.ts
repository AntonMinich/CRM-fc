/** Замена кавычек на «лапки» при вводе и вставке текста в любом поле. */

const QUOTE_CHARS = new Set(['"', '“', '”', '„', '‟']);

/** Перед кавычкой стоит открывающий контекст: начало, пробел или скобка. */
function isOpeningContext(before: string): boolean {
  return before === '' || /\s$/.test(before) || /[([{]$/.test(before);
}

/**
 * Заменяет кавычки на «лапки»: открывающая или закрывающая определяется по
 * тексту перед кавычкой. Уже стоящие « и » не меняются.
 */
export function normalizeQuotes(text: string): string {
  if (text === '') return text;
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

/** Значение до курсора в поле ввода. */
function textBeforeCaret(target: Element): string {
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    const start = target.selectionStart ?? target.value.length;
    return target.value.slice(0, start);
  }
  if (target instanceof HTMLElement && target.isContentEditable) {
    const selection = window.getSelection();
    const node = selection?.anchorNode;
    if (!node) return '';
    const text = node.textContent ?? '';
    return text.slice(0, selection?.anchorOffset ?? text.length);
  }
  return '';
}

/** Поле принимает текст: пароли, числа и даты не трогаем. */
function isTextEditable(target: EventTarget | null): target is HTMLElement {
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) {
    const skip = new Set([
      'button',
      'checkbox',
      'radio',
      'file',
      'submit',
      'reset',
      'range',
      'color',
      'date',
      'datetime-local',
      'month',
      'week',
      'time',
      'number',
      'password',
    ]);
    return !skip.has(target.type);
  }
  return target instanceof HTMLElement && target.isContentEditable;
}

/** Вставка текста с уведомлением React о новом значении. */
function insertText(target: HTMLElement, text: string): void {
  if (document.execCommand?.('insertText', false, text)) return;

  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    const start = target.selectionStart ?? target.value.length;
    const end = target.selectionEnd ?? start;
    const proto =
      target instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    setter?.call(target, target.value.slice(0, start) + text + target.value.slice(end));
    target.selectionStart = start + text.length;
    target.selectionEnd = start + text.length;
    target.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

/** Кавычки в тексте, который пользователь печатает. */
function handleBeforeInput(event: InputEvent): void {
  const target = event.target;
  if (event.inputType !== 'insertText' || !event.data || !isTextEditable(target)) return;
  if (![...event.data].some((char) => QUOTE_CHARS.has(char))) return;
  event.preventDefault();
  const before = textBeforeCaret(target);
  insertText(target, normalizeQuotes(before + event.data).slice(before.length));
}

/** Вставка из буфера: кавычки вставляемого текста заменяются на «лапки». */
function handlePaste(event: ClipboardEvent): void {
  const target = event.target;
  if (!isTextEditable(target)) return;
  const text = event.clipboardData?.getData('text/plain') ?? '';
  if (![...text].some((char) => QUOTE_CHARS.has(char))) return;
  event.preventDefault();
  const before = textBeforeCaret(target);
  insertText(target, normalizeQuotes(before + text).slice(before.length));
}

/** Подписка на ввод и вставку: вызывается один раз при старте приложения. */
export function installQuoteNormalization(): void {
  document.addEventListener('beforeinput', handleBeforeInput as EventListener, true);
  document.addEventListener('paste', handlePaste as EventListener, true);
}