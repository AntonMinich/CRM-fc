/** Валидация стикеров и карточек бэклога раздела «Мои заметки». */

import { sanitizeStickerContent } from './notesSanitize.mjs';

export const STICKER_LIMITS = {
  text: 2000,
  content: 8000,
  minFontSize: 12,
  maxFontSize: 24,
  minWidth: 180,
  maxWidth: 480,
  minHeight: 140,
  maxHeight: 480,
};

/** Палитра стикеров: идентификаторы, значения цветов задаёт интерфейс. */
export const STICKER_COLORS = [
  'yellow',
  'green',
  'blue',
  'purple',
  'pink',
  'orange',
  'teal',
  'grey',
];

export const BACKLOG_TYPES = ['idea', 'perspective'];

/** Стили оформления стикера: приглушённая «пастель» и яркий «неон». */
export const STICKER_STYLES = ['pastel', 'neon'];

const MESSAGES = {
  text: 'Не более 2000 символов',
  fontSize: 'Размер шрифта — от 12 до 24 px',
  color: 'Неизвестный цвет',
  style: 'Неизвестный стиль',
  width: 'Ширина — от 180 до 480 px',
  height: 'Высота — от 140 до 480 px',
  position: 'Некорректное положение',
  title: 'Введите название',
  titleLong: 'Не более 200 символов',
  description: 'Не более 1000 символов',
  type: 'Выберите тип карточки',
  task: 'Задача не найдена',
};

function asText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  return String(value);
}

function asInteger(value) {
  const number = typeof value === 'number' ? value : Number(asText(value));
  return Number.isInteger(number) ? number : null;
}

/** Проверяет частичное обновление стикера; меняются только переданные поля. */
export function validateStickerPatch(payload) {
  const body = payload && typeof payload === 'object' ? payload : {};
  const fieldErrors = {};
  const data = {};

  if ('content' in body) {
    // HTML стикера: санитайзер оставляет B/I и размер фрагмента, text — производный.
    const html = asText(body.content);
    if (html.length > STICKER_LIMITS.content) fieldErrors.text = MESSAGES.text;
    else {
      const sanitized = sanitizeStickerContent(html);
      if (sanitized.plain.length > STICKER_LIMITS.text) fieldErrors.text = MESSAGES.text;
      else {
        data.content = sanitized.html;
        data.text = sanitized.plain;
      }
    }
  } else if ('text' in body) {
    const text = asText(body.text);
    if (text.length > STICKER_LIMITS.text) fieldErrors.text = MESSAGES.text;
    else {
      data.text = text;
      data.content = null;
    }
  }

  if ('font_size' in body) {
    const value = asInteger(body.font_size);
    if (value === null || value < STICKER_LIMITS.minFontSize || value > STICKER_LIMITS.maxFontSize) {
      fieldErrors.font_size = MESSAGES.fontSize;
    } else data.font_size = value;
  }

  if ('color' in body) {
    if (!STICKER_COLORS.includes(body.color)) fieldErrors.color = MESSAGES.color;
    else data.color = body.color;
  }

  if ('style' in body) {
    if (!STICKER_STYLES.includes(body.style)) fieldErrors.style = MESSAGES.style;
    else data.style = body.style;
  }

  if ('width' in body) {
    const value = asInteger(body.width);
    if (value === null || value < STICKER_LIMITS.minWidth || value > STICKER_LIMITS.maxWidth) {
      fieldErrors.width = MESSAGES.width;
    } else data.width = value;
  }

  if ('height' in body) {
    const value = asInteger(body.height);
    if (value === null || value < STICKER_LIMITS.minHeight || value > STICKER_LIMITS.maxHeight) {
      fieldErrors.height = MESSAGES.height;
    } else data.height = value;
  }

  for (const axis of ['x', 'y']) {
    if (axis in body) {
      const value = Number(body[axis]);
      if (!Number.isFinite(value) || value < 0) fieldErrors[axis] = MESSAGES.position;
      else data[axis] = value;
    }
  }

  if ('hidden' in body) data.hidden = body.hidden === true || body.hidden === 'true';

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, data };
}

/** Проверяет карточку бэклога: создание целиком, правка — частично. */
export function validateBacklogPayload(payload, { partial = false } = {}) {
  const body = payload && typeof payload === 'object' ? payload : {};
  const fieldErrors = {};
  const data = {};

  if (!partial || 'title' in body) {
    const title = asText(body.title).trim();
    if (title === '') fieldErrors.title = MESSAGES.title;
    else if (title.length > 200) fieldErrors.title = MESSAGES.titleLong;
    else data.title = title;
  }

  if (!partial || 'description' in body) {
    const description = asText(body.description).trim();
    if (description.length > 1000) fieldErrors.description = MESSAGES.description;
    else data.description = description === '' ? null : description;
  }

  if (!partial || 'type' in body) {
    const type = asText(body.type);
    if (!partial && type === '') data.type = 'idea';
    else if (!BACKLOG_TYPES.includes(type)) fieldErrors.type = MESSAGES.type;
    else data.type = type;
  }

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, data };
}

/** Проверяет перевод в задачу: идентификатор обязателен. */
export function validateConvertPayload(payload) {
  const body = payload && typeof payload === 'object' ? payload : {};
  const taskId = asText(body.task_id).trim();
  if (taskId === '') return { ok: false, fieldErrors: { task_id: MESSAGES.task } };
  return { ok: true, data: { task_id: taskId } };
}