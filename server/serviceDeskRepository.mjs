/**
 * Запросы раздела Service Desk.
 *
 * Этап 1: пользователи и признак «Service Desk».
 * Этап 2: справочники, цели SLA, настройки, рабочий календарь и журнал.
 */

import { randomUUID } from 'node:crypto';

import { getDb } from './db.mjs';
import { listUsers } from './repository.mjs';

/** Значения признака «Service Desk». */
export const SERVICE_DESK_ROLES = ['none', 'it', 'full'];

/** Коды справочников Service Desk. */
export const SD_CATALOG_KINDS = [
  'ticket_type',
  'status',
  'platform',
  'section',
  'equipment_kind',
  'work_kind',
];

/** Справочники, значения которых добавляются пользователем. */
export const SD_EDITABLE_CATALOG_KINDS = ['section'];

/** Ключи настроек раздела. */
export const SD_SETTING_WORKDAY = 'workday';
export const SD_SETTING_WEEKDAYS = 'weekdays';
export const SD_SETTING_TIMEZONE = 'timezone';
export const SD_SETTING_RISK_THRESHOLD = 'risk_threshold';

/** Пользователи системы с признаком «Service Desk». */
export function listServiceDeskUsers() {
  return listUsers({ onlySelectable: false }).map((user) => ({
    id: user.id,
    full_name: user.full_name,
    sd_role: user.sd_role,
  }));
}

/** Смена признака «Service Desk» пользователя. */
export function setServiceDeskRole(userId, role) {
  const result = getDb().prepare('UPDATE users SET sd_role = ? WHERE id = ?').run(role, userId);
  if (result.changes === 0) return null;
  return listServiceDeskUsers().find((user) => user.id === userId) ?? null;
}

/** Значения справочника: неактивные остаются в списке настроек. */
export function listCatalogItems(kind, { includeInactive = true } = {}) {
  const where = includeInactive ? '' : 'AND is_active = 1';
  return getDb()
    .prepare(
      `SELECT id, kind, code, title, sort_order, is_active, meta_json
         FROM sd_catalog_items
        WHERE kind = ? ${where}
        ORDER BY sort_order, title, id`,
    )
    .all(kind)
    .map(toCatalogItemResponse);
}

/** Строка справочника -> объект для API. */
function toCatalogItemResponse(row) {
  let meta = {};
  try {
    const parsed = JSON.parse(row.meta_json ?? '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) meta = parsed;
  } catch {
    meta = {};
  }
  return {
    id: row.id,
    kind: row.kind,
    code: row.code,
    title: row.title,
    sort_order: row.sort_order,
    is_active: row.is_active === 1,
    meta,
    platform_id: meta.platform_id ?? null,
    group: meta.group ?? null,
    color: meta.color ?? null,
    sla: meta.sla ?? null,
  };
}

/** Значение справочника по идентификатору. */
export function getCatalogItem(kind, id) {
  const row = getDb()
    .prepare(
      `SELECT id, kind, code, title, sort_order, is_active, meta_json
         FROM sd_catalog_items
        WHERE kind = ? AND id = ?`,
    )
    .get(kind, id);
  return row ? toCatalogItemResponse(row) : null;
}

/** Название занято другим значением этого же справочника (без учёта регистра). */
export function catalogTitleTaken(kind, title, excludeId = null) {
  const normalized = String(title ?? '').trim().toLocaleLowerCase('ru');
  if (normalized === '') return false;
  return listCatalogItems(kind).some(
    (item) => item.id !== excludeId && item.title.trim().toLocaleLowerCase('ru') === normalized,
  );
}

/** Запись в журнал изменений справочников, календаря и проектов. */
export function insertJournal(db, { entity, entityId = null, userId = null, action, description, changes = [] }, createdAt) {
  db.prepare(
    `INSERT INTO sd_journal (id, entity, entity_id, user_id, action, description, changes_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    randomUUID(),
    entity,
    entityId,
    userId,
    action,
    description,
    JSON.stringify(changes),
    createdAt ?? new Date().toISOString(),
  );
}

/** Журнал изменений: от новых к старым. */
export function listServiceDeskJournal(limit = 100) {
  const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 500) : 100;
  return getDb()
    .prepare(
      `SELECT j.id, j.entity, j.entity_id, j.action, j.description, j.changes_json, j.created_at,
              u.last_name, u.first_name, u.middle_name
         FROM sd_journal j
         LEFT JOIN users u ON u.id = j.user_id
        ORDER BY j.created_at DESC, j.rowid DESC
        LIMIT ?`,
    )
    .all(safeLimit)
    .map((row) => {
      let changes = [];
      try {
        const parsed = JSON.parse(row.changes_json ?? '[]');
        if (Array.isArray(parsed)) changes = parsed;
      } catch {
        changes = [];
      }
      return {
        id: row.id,
        entity: row.entity,
        entity_id: row.entity_id ?? null,
        action: row.action,
        description: row.description,
        user_full_name:
          [row.last_name, row.first_name, row.middle_name]
            .map((part) => (part ?? '').trim())
            .filter((part) => part !== '')
            .join(' ') || 'Система',
        created_at: row.created_at,
        changes,
      };
    });
}

/** Столбец заявки, в котором хранится код значения справочника. */
const TICKET_CATALOG_COLUMNS = {
  ticket_type: 'ticket_type_code',
  status: 'status_code',
  platform: 'platform_code',
  section: 'section_code',
  equipment_kind: 'equipment_kind_code',
  work_kind: 'work_kind_code',
};

/** Значение справочника используется в открытой заявке: деактивация запрещена. */
export function catalogItemUsedInOpenTicket(kind, id) {
  const db = getDb();
  // Заявки появляются на этапе «Заявки»: до этого деактивировать нечего.
  const table = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sd_tickets'")
    .get();
  if (!table) return false;
  const column = TICKET_CATALOG_COLUMNS[kind];
  if (!column) return false;
  const item = getCatalogItem(kind, id);
  if (!item) return false;
  const row = db
    .prepare(
      `SELECT 1 AS ok
         FROM sd_tickets t
        WHERE t.${column} = ?
          AND t.status_code NOT IN (
                SELECT code FROM sd_catalog_items
                 WHERE kind = 'status' AND meta_json LIKE '%"group":"final"%'
              )
        LIMIT 1`,
    )
    .get(item.code);
  return Boolean(row);
}

/** Добавление значения справочника: новые типы заявок не добавляются. */
export function createCatalogItem(kind, { title, platformId = null }) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = randomUUID();
  const next = db
    .prepare(
      'SELECT COALESCE(MAX(sort_order), 0) + 1 AS position FROM sd_catalog_items WHERE kind = ?',
    )
    .get(kind);
  db.prepare(
    `INSERT INTO sd_catalog_items (id, kind, code, title, sort_order, is_active, meta_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`,
  ).run(
    id,
    kind,
    `${kind}-${id}`,
    title,
    next.position,
    JSON.stringify(platformId ? { platform_id: platformId } : {}),
    now,
    now,
  );
  return getCatalogItem(kind, id);
}

/** Правка значения справочника: название, порядок, активность, цвет и платформа. */
export function updateCatalogItem(kind, id, patch) {
  const current = getCatalogItem(kind, id);
  if (!current) return null;
  const meta = { ...current.meta };
  if (patch.platformId !== undefined) {
    if (patch.platformId === null) delete meta.platform_id;
    else meta.platform_id = patch.platformId;
  }
  if (patch.color !== undefined) meta.color = patch.color;
  if (patch.group !== undefined) meta.group = patch.group;
  if (patch.sla !== undefined) meta.sla = patch.sla;
  getDb()
    .prepare(
      `UPDATE sd_catalog_items
          SET title = ?, sort_order = ?, is_active = ?, meta_json = ?, updated_at = ?
        WHERE kind = ? AND id = ?`,
    )
    .run(
      patch.title ?? current.title,
      patch.sortOrder ?? current.sort_order,
      patch.isActive === undefined ? (current.is_active ? 1 : 0) : patch.isActive ? 1 : 0,
      JSON.stringify(meta),
      new Date().toISOString(),
      kind,
      id,
    );
  return getCatalogItem(kind, id);
}

/** Новый порядок отображения значений справочника (перетаскивание). */
export function reorderCatalogItems(kind, ids) {
  const db = getDb();
  const now = new Date().toISOString();
  const update = db.prepare(
    'UPDATE sd_catalog_items SET sort_order = ?, updated_at = ? WHERE kind = ? AND id = ?',
  );
  ids.forEach((id, index) => update.run(index + 1, now, kind, id));
  return listCatalogItems(kind);
}

/** Цепочки рабочих статусов по типам заявок: задаются данными. */
export function listStatusChains() {
  const rows = getDb()
    .prepare('SELECT ticket_type_code, status_code FROM sd_status_chains ORDER BY ticket_type_code, position')
    .all();
  const chains = new Map();
  for (const row of rows) {
    if (!chains.has(row.ticket_type_code)) chains.set(row.ticket_type_code, []);
    chains.get(row.ticket_type_code).push(row.status_code);
  }
  return [...chains.entries()].map(([ticket_type_code, status_codes]) => ({
    ticket_type_code,
    status_codes,
  }));
}

/**
 * Пересчёт плановых сроков и SLA открытых заявок после изменения календаря.
 * Заявки появляются на следующем этапе: до этого пересчитывать нечего.
 * @returns {number} число заявок, у которых срок пересчитан
 */
export function recalculateTicketsForCalendarChange() {
  const db = getDb();
  const table = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sd_tickets'")
    .get();
  if (!table) return 0;
  return 0;
}

/** Цели SLA: реакция (общая) и решения по типам заявок. */
export function listSlaGoals() {
  return getDb()
    .prepare(
      'SELECT id, scope, ticket_type_code, hours FROM sd_sla_goals ORDER BY scope, ticket_type_code',
    )
    .all()
    .map((row) => ({
      id: row.id,
      scope: row.scope,
      ticket_type_code: row.ticket_type_code ?? null,
      hours: row.hours,
    }));
}

/** Правка цели SLA в часах. */
export function updateSlaGoal(id, hours) {
  const result = getDb()
    .prepare('UPDATE sd_sla_goals SET hours = ?, updated_at = ? WHERE id = ?')
    .run(hours, new Date().toISOString(), id);
  if (result.changes === 0) return null;
  return listSlaGoals().find((goal) => goal.id === id) ?? null;
}

/** Настройка раздела по ключу. */
export function readSetting(key) {
  const row = getDb().prepare('SELECT value_json FROM sd_settings WHERE key = ?').get(key);
  if (!row) return null;
  try {
    return JSON.parse(row.value_json);
  } catch {
    return null;
  }
}

/** Запись настройки раздела. */
export function writeSetting(key, value) {
  getDb()
    .prepare(
      `INSERT INTO sd_settings (key, value_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    )
    .run(key, JSON.stringify(value), new Date().toISOString());
  return readSetting(key);
}

/** Порог риска нарушения SLA (доля оставшегося времени). */
export function slaRiskThreshold() {
  const value = readSetting(SD_SETTING_RISK_THRESHOLD);
  return typeof value === 'number' && value >= 0 && value <= 1 ? value : 0.2;
}

/** Исключения рабочего календаря по датам. */
export function listCalendarExceptions() {
  return getDb()
    .prepare(
      `SELECT id, date, kind, start_time, end_time, title, source, created_at, updated_at
         FROM sd_calendar_exceptions
        ORDER BY date`,
    )
    .all()
    .map((row) => ({
      id: row.id,
      date: row.date,
      kind: row.kind,
      start_time: row.start_time ?? null,
      end_time: row.end_time ?? null,
      title: row.title ?? '',
      source: row.source,
      created_at: row.created_at,
      updated_at: row.updated_at,
    }));
}

/** Исключение календаря по идентификатору. */
export function getCalendarException(id) {
  return listCalendarExceptions().find((item) => item.id === id) ?? null;
}

/** Исключение календаря на дату (одно на дату). */
export function findCalendarExceptionByDate(date) {
  return listCalendarExceptions().find((item) => item.date === date) ?? null;
}

/** Добавление исключения календаря. */
export function createCalendarException(data) {
  const now = new Date().toISOString();
  const id = randomUUID();
  getDb()
    .prepare(
      `INSERT INTO sd_calendar_exceptions
         (id, date, kind, start_time, end_time, title, source, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      data.date,
      data.kind,
      data.startTime,
      data.endTime,
      data.title ?? '',
      data.source,
      now,
      now,
    );
  return getCalendarException(id);
}

/** Правка исключения календаря. */
export function updateCalendarException(id, data) {
  const result = getDb()
    .prepare(
      `UPDATE sd_calendar_exceptions
          SET date = ?, kind = ?, start_time = ?, end_time = ?, title = ?, source = ?, updated_at = ?
        WHERE id = ?`,
    )
    .run(
      data.date,
      data.kind,
      data.startTime,
      data.endTime,
      data.title ?? '',
      data.source,
      new Date().toISOString(),
      id,
    );
  if (result.changes === 0) return null;
  return getCalendarException(id);
}

/** Отмена исключения календаря: день возвращается к обычному расписанию. */
export function deleteCalendarException(id) {
  const result = getDb().prepare('DELETE FROM sd_calendar_exceptions WHERE id = ?').run(id);
  return result.changes > 0;
}



