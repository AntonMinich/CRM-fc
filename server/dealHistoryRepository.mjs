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
import { DEAL_SCHEDULE_VAT_LABELS } from './dealSchedule.mjs';
import { DEAL_STATUS_LABELS } from './dealsColumns.mjs';

/** Сколько записей отдаётся за один запрос истории. */
export const DEAL_HISTORY_PAGE_SIZE = 50;

/** Максимум записей за один запрос — защита от больших выборок. */
export const DEAL_HISTORY_MAX_PAGE_SIZE = 100;

/** Пустое значение поля показывается прочерком. */
export const EMPTY_HISTORY_VALUE = '—';

/**
 * Подписи системных действий без пользователя: решение комитета пишется от
 * имени «Комитет», остальные системные записи — «Система».
 */
const SYSTEM_ACTOR_LABELS = { committee_decision: 'Комитет' };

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

/** Дата в формате проекта: дд.мм.гггг (значение хранится как «ГГГГ-ММ-ДД»). */
export function formatHistoryDate(value) {
  if (!value) return EMPTY_HISTORY_VALUE;
  const text = String(value).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return text === '' ? EMPTY_HISTORY_VALUE : text;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

/** Процент в формате проекта: `34,50 %`, `20 %`. */
export function formatHistoryPercent(value) {
  const minorUnits = Math.round(Number(value ?? 0) * 100);
  const whole = Math.floor(minorUnits / 100);
  const fraction = minorUnits % 100;
  const fractionText = fraction === 0 ? '' : `,${String(fraction).padStart(2, '0')}`;
  return `${whole}${fractionText}${NBSP}%`;
}

/** Читаемый текст значения: пустое и незаполненное — прочерк. */
function text(value) {
  if (value === null || value === undefined) return EMPTY_HISTORY_VALUE;
  const result = String(value).trim();
  return result === '' ? EMPTY_HISTORY_VALUE : result;
}

/** Названия столбцов канбана: берутся из общего конфига столбцов сделок. */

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
  // Поля вкладки «График».
  {
    label: 'Срок лизинга',
    value: (deal) =>
      deal.lease_term_months === null || deal.lease_term_months === undefined
        ? EMPTY_HISTORY_VALUE
        : `${Number(deal.lease_term_months)} мес`,
  },
  {
    label: 'Лизинговая ставка',
    value: (deal) =>
      deal.lease_rate_percent === null || deal.lease_rate_percent === undefined
        ? EMPTY_HISTORY_VALUE
        : formatHistoryPercent(deal.lease_rate_percent),
  },
  {
    label: 'Аванс',
    value: (deal) =>
      deal.advance_amount === null || deal.advance_amount === undefined
        ? EMPTY_HISTORY_VALUE
        : formatHistoryMoney(deal.advance_amount),
  },
  { label: 'Дата аванса', value: (deal) => formatHistoryDate(deal.advance_date) },
  {
    label: 'НДС',
    value: (deal) =>
      deal.vat_mode === null || deal.vat_mode === undefined || deal.vat_mode === ''
        ? EMPTY_HISTORY_VALUE
        : (DEAL_SCHEDULE_VAT_LABELS[deal.vat_mode] ?? text(deal.vat_mode)),
  },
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
    // Системные действия без пользователя: решение комитета — «Комитет»,
    // остальные — «Система».
    user_full_name:
      userName === '' ? SYSTEM_ACTOR_LABELS[row.action] ?? 'Система' : userName,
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


