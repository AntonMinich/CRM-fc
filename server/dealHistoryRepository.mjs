/**
 * Журнал изменений сделки (deal_history): запись действий и чтение истории.
 *
 * Записи создаёт сервер в той же транзакции, что и само изменение, поэтому
 * неудачное сохранение следов в истории не оставляет. Значения полей хранятся
 * уже в читаемом виде на момент действия: переименование клиента, поставщика
 * или значения справочника историю задним числом не меняет.
 */

import { randomUUID } from 'node:crypto';

import { getDb } from './db.mjs';

/** Сколько записей отдаётся за один запрос истории. */
export const DEAL_HISTORY_PAGE_SIZE = 50;

/** Максимум записей за один запрос — защита от больших выборок. */
export const DEAL_HISTORY_MAX_PAGE_SIZE = 100;

/** Пустое значение поля показывается прочерком. */
export const EMPTY_HISTORY_VALUE = '—';

/** Неразрывный пробел: разделяет разряды и число с кодом валюты. */
const NBSP = '\u00A0';

/** Сумма в формате проекта: `0 BYN`, `12 500 BYN`, `1 500,50 BYN`. */
export function formatHistoryMoney(value) {
  const minorUnits = Math.round(Number(value ?? 0) * 100);
  const sign = minorUnits < 0 ? '-' : '';
  const absolute = Math.abs(minorUnits);
  const whole = Math.floor(absolute / 100);
  const fraction = absolute % 100;
  const fractionText = fraction === 0 ? '' : `,${String(fraction).padStart(2, '0')}`;
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return `${sign}${grouped}${fractionText}${NBSP}BYN`;
}

/** Дата и время в формате проекта: дд.мм.гггг чч:мм (часовой пояс пользователя). */
export function formatHistoryDateTime(value) {
  if (!value) return EMPTY_HISTORY_VALUE;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return EMPTY_HISTORY_VALUE;
  const pad = (part) => String(part).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

/** Читаемый текст значения: пустое и незаполненное — прочерк. */
function text(value) {
  if (value === null || value === undefined) return EMPTY_HISTORY_VALUE;
  const result = String(value).trim();
  return result === '' ? EMPTY_HISTORY_VALUE : result;
}

/** Названия столбцов канбана: в базе статус хранится идентификатором столбца. */
const DEAL_STATUS_LABELS = {
  'auto-1': 'Новая',
  'auto-2': 'Коммерческое предложение',
  'auto-3': 'Столбец 3',
  'auto-4': 'Столбец 4',
  'auto-5-win': 'Выиграна',
  'auto-5-loss': 'Проиграна',
  'other-1': 'Столбец 1',
  'other-2': 'Столбец 2',
  'other-3': 'Столбец 3',
  'other-4': 'Столбец 4',
};

/**
 * Поля сделки для журнала: название в истории и читаемое значение из карточки
 * (клиент, менеджер, поставщик и справочники — именами, а не идентификаторами).
 */
const DEAL_HISTORY_FIELDS = [
  { label: 'Наименование', value: (deal) => text(deal.title) },
  { label: 'Клиент', value: (deal) => text(deal.client_full_name) },
  { label: 'Менеджер', value: (deal) => text(deal.manager_full_name) },
  { label: 'Статус', value: (deal) => text(DEAL_STATUS_LABELS[deal.status] ?? deal.status) },
  { label: 'Потенциал', value: (deal) => formatHistoryMoney(deal.potential) },
  { label: 'Поставщик', value: (deal) => text(deal.supplier_name) },
  { label: 'Канал', value: (deal) => text(deal.channel_value) },
  { label: 'Причина проигрыша', value: (deal) => text(deal.loss_reason_value) },
  { label: 'Комментарий', value: (deal) => text(deal.comment) },
];

/**
 * Изменения между двумя состояниями сделки: только те поля, значения которых
 * действительно отличаются. Пустой список — фактических изменений не было.
 */
export function dealFieldChanges(before, after) {
  const changes = [];
  for (const field of DEAL_HISTORY_FIELDS) {
    const from = field.value(before);
    const to = field.value(after);
    if (from !== to) changes.push({ field: field.label, before: from, after: to });
  }
  return changes;
}

/** Короткое описание действия по набору изменений. */
export function dealUpdateDescription(changes) {
  if (changes.length === 1 && changes[0].field === 'Статус') return 'Сменил статус';
  return changes.length === 1 ? 'Изменил поле' : 'Изменил поля сделки';
}

/** Тип действия для набора изменений: отдельно выделяем смену статуса. */
export function dealUpdateAction(changes) {
  return changes.length === 1 && changes[0].field === 'Статус' ? 'status' : 'update';
}

/**
 * Запись действия в журнал сделки. Без сделки (взаимодействие без предмета)
 * запись не создаётся. Вызывается только внутри транзакции изменения.
 */
export function insertDealHistory(
  db,
  { dealId, userId = null, action, description, changes = [] },
  createdAt,
) {
  if (!dealId) return;
  db.prepare(
    `INSERT INTO deal_history (id, deal_id, user_id, created_at, action, description, changes_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    randomUUID(),
    dealId,
    userId ?? null,
    createdAt ?? new Date().toISOString(),
    action,
    description,
    JSON.stringify(changes),
  );
}

/** ФИО из частей: незаполненные части пропускаются. */
function fullName(lastName, firstName, middleName) {
  return [lastName, firstName, middleName]
    .map((part) => (part ?? '').trim())
    .filter((part) => part !== '')
    .join(' ');
}

/** Строка базы -> запись истории для API. */
function toHistoryResponse(row) {
  let changes = [];
  try {
    const parsed = JSON.parse(row.changes_json ?? '[]');
    if (Array.isArray(parsed)) changes = parsed;
  } catch {
    changes = [];
  }

  const userName = fullName(row.last_name, row.first_name, row.middle_name);
  return {
    id: row.id,
    action: row.action,
    description: row.description,
    // Системные действия (без пользователя) подписываются «Система».
    user_full_name: userName === '' ? 'Система' : userName,
    created_at: row.created_at,
    changes,
  };
}

/**
 * История сделки: от новых к старым, страницами.
 * @returns {{ items: object[], total: number, hasMore: boolean }}
 */
export function listDealHistory(dealId, { limit = DEAL_HISTORY_PAGE_SIZE, offset = 0 } = {}) {
  const db = getDb();
  const size = Math.min(
    Math.max(Number(limit) || DEAL_HISTORY_PAGE_SIZE, 1),
    DEAL_HISTORY_MAX_PAGE_SIZE,
  );
  const from = Math.max(Number(offset) || 0, 0);
  const rows = db
    .prepare(
      `SELECT h.id, h.action, h.description, h.created_at, h.changes_json,
              u.last_name, u.first_name, u.middle_name
         FROM deal_history h
         LEFT JOIN users u ON u.id = h.user_id
        WHERE h.deal_id = ?
        ORDER BY h.created_at DESC, h.rowid DESC
        LIMIT ? OFFSET ?`,
    )
    .all(dealId, size, from);
  const total = db
    .prepare('SELECT COUNT(*) AS count FROM deal_history WHERE deal_id = ?')
    .get(dealId).count;

  return { items: rows.map(toHistoryResponse), total, hasMore: from + rows.length < total };
}


