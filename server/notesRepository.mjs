/** Стикеры и карточки бэклога раздела «Мои заметки». Все выборки — по владельцу. */

import { randomUUID } from 'node:crypto';

import { getDb } from './db.mjs';

/** Размеры стикера по умолчанию и зазор при поиске свободного места. */
const STICKER_WIDTH = 240;
const STICKER_HEIGHT = 200;
const STICKER_GAP = 16;
const PLACEMENT_COLUMNS = 6;
const PLACEMENT_ROWS = 40;

function nowIso() {
  return new Date().toISOString();
}

function nextTimestamp(previousIso) {
  const now = Date.now();
  const previous = Date.parse(previousIso ?? '');
  return new Date(Number.isFinite(previous) && previous >= now ? previous + 1 : now).toISOString();
}

function stickerResponse(row) {
  return {
    id: row.id,
    text: row.text ?? '',
    content: row.content ?? null,
    font_size: row.font_size,
    color: row.color,
    style: row.style ?? 'pastel',
    width: row.width,
    height: row.height,
    x: row.x,
    y: row.y,
    hidden: row.hidden === 1,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function backlogResponse(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? null,
    type: row.type,
    task_id: row.task_id ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/** Свободное место: обходим сетку, пока новый стикер не пересечётся с существующими. */
function freeStickerPosition(userId) {
  const existing = getDb()
    .prepare('SELECT x, y, width, height FROM stickers WHERE user_id = ?')
    .all(userId);
  for (let row = 0; row < PLACEMENT_ROWS; row += 1) {
    for (let column = 0; column < PLACEMENT_COLUMNS; column += 1) {
      const x = STICKER_GAP + column * (STICKER_WIDTH + STICKER_GAP);
      const y = STICKER_GAP + row * (STICKER_HEIGHT + STICKER_GAP);
      const overlaps = existing.some(
        (item) =>
          x < item.x + item.width &&
          x + STICKER_WIDTH > item.x &&
          y < item.y + item.height &&
          y + STICKER_HEIGHT > item.y,
      );
      if (!overlaps) return { x, y };
    }
  }
  return { x: STICKER_GAP, y: STICKER_GAP };
}

export function listStickers(userId) {
  return getDb()
    .prepare('SELECT * FROM stickers WHERE user_id = ? ORDER BY created_at, id')
    .all(userId)
    .map(stickerResponse);
}

export function getSticker(id, userId) {
  const row = getDb()
    .prepare('SELECT * FROM stickers WHERE id = ? AND user_id = ?')
    .get(id, userId);
  return row ? stickerResponse(row) : null;
}

export function createSticker(userId) {
  const db = getDb();
  const id = randomUUID();
  const now = nowIso();
  const { x, y } = freeStickerPosition(userId);
  db.prepare(
    `INSERT INTO stickers
       (id, user_id, text, font_size, color, style, width, height, x, y, hidden, created_at, updated_at)
     VALUES (?, ?, '', 14, 'yellow', 'pastel', ?, ?, ?, ?, 0, ?, ?)`,
  ).run(id, userId, STICKER_WIDTH, STICKER_HEIGHT, x, y, now, now);
  return getSticker(id, userId);
}

/** Частичное обновление: меняются только переданные поля. */
export function updateSticker(id, userId, data) {
  const current = getDb()
    .prepare('SELECT * FROM stickers WHERE id = ? AND user_id = ?')
    .get(id, userId);
  if (!current) return { status: 'not_found' };

  const columns = [];
  const values = [];
  const push = (column, value) => {
    columns.push(`${column} = ?`);
    values.push(value);
  };
  if (data.text !== undefined) push('text', data.text);
  if (data.content !== undefined) push('content', data.content);
  if (data.font_size !== undefined) push('font_size', data.font_size);
  if (data.color !== undefined) push('color', data.color);
  if (data.style !== undefined) push('style', data.style);
  if (data.width !== undefined) push('width', data.width);
  if (data.height !== undefined) push('height', data.height);
  if (data.x !== undefined) push('x', data.x);
  if (data.y !== undefined) push('y', data.y);
  if (data.hidden !== undefined) push('hidden', data.hidden ? 1 : 0);
  if (columns.length === 0) return { status: 'ok', sticker: stickerResponse(current) };

  push('updated_at', nextTimestamp(current.updated_at));
  values.push(id, userId);
  getDb()
    .prepare(`UPDATE stickers SET ${columns.join(', ')} WHERE id = ? AND user_id = ?`)
    .run(...values);
  return { status: 'ok', sticker: getSticker(id, userId) };
}

export function deleteSticker(id, userId) {
  const result = getDb()
    .prepare('DELETE FROM stickers WHERE id = ? AND user_id = ?')
    .run(id, userId);
  return result.changes > 0 ? { status: 'ok' } : { status: 'not_found' };
}

export function listBacklog(userId, filter = 'active') {
  const where =
    filter === 'converted' ? 'task_id IS NOT NULL' : filter === 'all' ? '1 = 1' : 'task_id IS NULL';
  return getDb()
    .prepare(`SELECT * FROM backlog_cards WHERE user_id = ? AND ${where} ORDER BY created_at DESC, id`)
    .all(userId)
    .map(backlogResponse);
}

export function getBacklogCard(id, userId) {
  const row = getDb()
    .prepare('SELECT * FROM backlog_cards WHERE id = ? AND user_id = ?')
    .get(id, userId);
  return row ? backlogResponse(row) : null;
}

export function createBacklogCard(userId, data) {
  const db = getDb();
  const id = randomUUID();
  const now = nowIso();
  db.prepare(
    `INSERT INTO backlog_cards (id, user_id, title, description, type, task_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`,
  ).run(id, userId, data.title, data.description ?? null, data.type ?? 'idea', now, now);
  return getBacklogCard(id, userId);
}

export function updateBacklogCard(id, userId, data) {
  const current = getDb()
    .prepare('SELECT * FROM backlog_cards WHERE id = ? AND user_id = ?')
    .get(id, userId);
  if (!current) return { status: 'not_found' };

  const columns = [];
  const values = [];
  if (data.title !== undefined) {
    columns.push('title = ?');
    values.push(data.title);
  }
  if (data.description !== undefined) {
    columns.push('description = ?');
    values.push(data.description);
  }
  if (data.type !== undefined) {
    columns.push('type = ?');
    values.push(data.type);
  }
  if (columns.length === 0) return { status: 'ok', card: backlogResponse(current) };

  columns.push('updated_at = ?');
  values.push(nextTimestamp(current.updated_at), id, userId);
  getDb()
    .prepare(`UPDATE backlog_cards SET ${columns.join(', ')} WHERE id = ? AND user_id = ?`)
    .run(...values);
  return { status: 'ok', card: getBacklogCard(id, userId) };
}

export function deleteBacklogCard(id, userId) {
  const result = getDb()
    .prepare('DELETE FROM backlog_cards WHERE id = ? AND user_id = ?')
    .run(id, userId);
  return result.changes > 0 ? { status: 'ok' } : { status: 'not_found' };
}

/** Карточка переводится в задачу: сохраняется ссылка, фильтр «Переведённые». */
export function convertBacklogCard(id, userId, taskId) {
  const current = getDb()
    .prepare('SELECT * FROM backlog_cards WHERE id = ? AND user_id = ?')
    .get(id, userId);
  if (!current) return { status: 'not_found' };

  const task = getDb().prepare('SELECT id, created_by_user_id FROM tasks WHERE id = ?').get(taskId);
  if (!task || task.created_by_user_id !== userId) return { status: 'task_not_found' };

  getDb()
    .prepare('UPDATE backlog_cards SET task_id = ?, updated_at = ? WHERE id = ? AND user_id = ?')
    .run(taskId, nextTimestamp(current.updated_at), id, userId);
  return { status: 'ok', card: getBacklogCard(id, userId) };
}