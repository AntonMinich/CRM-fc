/**
 * SLA и статусы типов запросов Service Desk.
 */

import { randomUUID } from 'node:crypto';

import { getDb } from './db.mjs';
import { addWorkingTime } from './serviceDeskCalendar.mjs';
import { insertDictionaryLog, insertRequestHistory } from './serviceDeskRepository.mjs';

/** Роли статуса. */
export const STATUS_ROLES = ['initial', 'intermediate', 'acceptance', 'final'];

/** Строка статуса -> объект для API. */
function toStatus(row) {
  let next = [];
  try {
    next = JSON.parse(row.next_status_ids || '[]');
  } catch {
    next = [];
  }
  return {
    id: row.id,
    request_type_id: row.request_type_id,
    title: row.title,
    sort_order: row.sort_order,
    is_active: row.is_active === 1,
    sla_running: row.sla_running === 1,
    role: row.role,
    requires_comment: row.requires_comment === 1,
    next_status_ids: Array.isArray(next) ? next : [],
  };
}

/** Статусы типа: активные сверху, деактивированные — внизу. */
export function listStatuses(typeId, { includeInactive = false } = {}) {
  const where = includeInactive ? '' : 'AND is_active = 1';
  return getDb()
    .prepare(
      `SELECT * FROM sd_statuses WHERE request_type_id = ? ${where}
        ORDER BY is_active DESC, sort_order, title, id`,
    )
    .all(typeId)
    .map(toStatus);
}

/** Статус по идентификатору. */
export function getStatus(id) {
  const row = getDb().prepare('SELECT * FROM sd_statuses WHERE id = ?').get(id);
  return row ? toStatus(row) : null;
}

/** Название статуса занято другим статусом этого типа. */
export function statusTitleTaken(typeId, title, excludeId = null) {
  const normalized = String(title ?? '').trim().toLocaleLowerCase('ru');
  if (normalized === '') return false;
  return listStatuses(typeId, { includeInactive: true }).some(
    (status) =>
      status.id !== excludeId && status.title.trim().toLocaleLowerCase('ru') === normalized,
  );
}

/** Число заявок в статусе. */
export function statusTicketsCount(id) {
  const row = getDb()
    .prepare('SELECT COUNT(*) AS n FROM sd_requests WHERE request_status_id = ?')
    .get(id);
  return row?.n ?? 0;
}

/** Ссылается ли на статус хотя бы один другой статус в «Следующих». */
export function statusReferenced(id) {
  const current = getStatus(id);
  if (!current) return false;
  return listStatuses(current.request_type_id, { includeInactive: true }).some(
    (status) => status.id !== id && status.next_status_ids.includes(id),
  );
}

/** Создание статуса. */
export function createStatus(typeId, payload, userId) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = randomUUID();
  const next = db
    .prepare(
      'SELECT COALESCE(MAX(sort_order), 0) + 1 AS position FROM sd_statuses WHERE request_type_id = ?',
    )
    .get(typeId);
  db.prepare(
    `INSERT INTO sd_statuses
       (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    typeId,
    payload.title,
    next.position,
    payload.slaRunning ? 1 : 0,
    payload.role,
    payload.requiresComment ? 1 : 0,
    JSON.stringify(payload.nextStatusIds ?? []),
    now,
    now,
  );
  insertDictionaryLog(db, {
    entity: 'status',
    entityId: id,
    userId,
    action: 'create',
    description: `Создан статус «${payload.title}»`,
  });
  return getStatus(id);
}

/** Правка статуса. */
export function updateStatus(id, patch, userId) {
  const current = getStatus(id);
  if (!current) return { status: 'not_found' };
  const db = getDb();
  const now = new Date().toISOString();
  const role = patch.role ?? current.role;
  const statuses = listStatuses(current.request_type_id, { includeInactive: true });
  // Нельзя убрать последний начальный или завершающий статус.
  if (current.role === 'initial' && role !== 'initial') {
    if (statuses.filter((s) => s.role === 'initial').length <= 1) return { status: 'last_initial' };
  }
  if (current.role === 'final' && role !== 'final') {
    if (statuses.filter((s) => s.role === 'final').length <= 1) return { status: 'last_final' };
  }
  const next = patch.nextStatusIds ?? current.next_status_ids;
  db.prepare(
    `UPDATE sd_statuses
        SET title = ?, is_active = ?, sla_running = ?, role = ?, requires_comment = ?, next_status_ids = ?, updated_at = ?
      WHERE id = ?`,
  ).run(
    patch.title ?? current.title,
    patch.isActive === undefined ? (current.is_active ? 1 : 0) : patch.isActive ? 1 : 0,
    patch.slaRunning === undefined ? (current.sla_running ? 1 : 0) : patch.slaRunning ? 1 : 0,
    role,
    patch.requiresComment === undefined
      ? current.requires_comment
        ? 1
        : 0
      : patch.requiresComment
        ? 1
        : 0,
    JSON.stringify(next),
    now,
    id,
  );
  insertDictionaryLog(db, {
    entity: 'status',
    entityId: id,
    userId,
    action: 'update',
    description: `Изменён статус «${getStatus(id).title}»`,
  });
  return { status: 'ok', item: getStatus(id) };
}

/** Удаление статуса: только если нет заявок и ссылок в «Следующих». */
export function deleteStatus(id, userId) {
  const current = getStatus(id);
  if (!current) return { status: 'not_found' };
  if (statusTicketsCount(id) > 0) return { status: 'in_use' };
  if (statusReferenced(id)) return { status: 'referenced' };
  const statuses = listStatuses(current.request_type_id, { includeInactive: true });
  if (current.role === 'initial' && statuses.filter((s) => s.role === 'initial').length <= 1) {
    return { status: 'last_initial' };
  }
  if (current.role === 'final' && statuses.filter((s) => s.role === 'final').length <= 1) {
    return { status: 'last_final' };
  }
  const db = getDb();
  db.prepare('DELETE FROM sd_statuses WHERE id = ?').run(id);
  for (const status of statuses) {
    if (status.next_status_ids.includes(id)) {
      db.prepare('UPDATE sd_statuses SET next_status_ids = ? WHERE id = ?').run(
        JSON.stringify(status.next_status_ids.filter((value) => value !== id)),
        status.id,
      );
    }
  }
  insertDictionaryLog(db, {
    entity: 'status',
    entityId: id,
    userId,
    action: 'delete',
    description: `Удалён статус «${current.title}»`,
  });
  return { status: 'ok' };
}

/** Новый порядок статусов типа. */
export function reorderStatuses(typeId, ids, userId) {
  const db = getDb();
  const now = new Date().toISOString();
  const update = db.prepare(
    'UPDATE sd_statuses SET sort_order = ?, updated_at = ? WHERE id = ? AND request_type_id = ?',
  );
  ids.forEach((id, index) => update.run(index + 1, now, id, typeId));
  insertDictionaryLog(db, {
    entity: 'status',
    entityId: typeId,
    userId,
    action: 'reorder',
    description: 'Изменён порядок статусов типа',
  });
  return listStatuses(typeId, { includeInactive: true });
}

/** SLA типа запроса. */
export function getTypeSla(typeId) {
  const row = getDb().prepare('SELECT * FROM sd_request_types WHERE id = ?').get(typeId);
  if (!row) return null;
  return {
    reaction_value: row.reaction_value ?? null,
    reaction_unit: row.reaction_unit ?? null,
    resolution_value: row.resolution_value ?? null,
    resolution_unit: row.resolution_unit ?? null,
    auto_close_days: row.auto_close_days ?? null,
  };
}

/** Правка SLA типа запроса (полная замена полей). */
export function updateTypeSla(typeId, patch, userId) {
  const db = getDb();
  if (!db.prepare('SELECT id FROM sd_request_types WHERE id = ?').get(typeId)) {
    return { status: 'not_found' };
  }
  db.prepare(
    `UPDATE sd_request_types
        SET reaction_value = ?, reaction_unit = ?, resolution_value = ?, resolution_unit = ?, auto_close_days = ?, updated_at = ?
      WHERE id = ?`,
  ).run(
    patch.reactionValue ?? null,
    patch.reactionUnit ?? null,
    patch.resolutionValue ?? null,
    patch.resolutionUnit ?? null,
    patch.autoCloseDays ?? null,
    new Date().toISOString(),
    typeId,
  );
  insertDictionaryLog(db, {
    entity: 'request_type',
    entityId: typeId,
    userId,
    action: 'update',
    description: 'Изменены SLA типа запроса',
  });
  return { status: 'ok', sla: getTypeSla(typeId) };
}

/** Доступные переходы статуса заявки: только активные «Следующие» статусы. */
export function requestStatusView(requestId) {
  const row = getDb()
    .prepare('SELECT request_type_id, request_status_id FROM sd_requests WHERE id = ?')
    .get(requestId);
  if (!row || !row.request_status_id) return { next_statuses: [] };
  const current = getStatus(row.request_status_id);
  if (!current) return { next_statuses: [] };
  const all = listStatuses(current.request_type_id, { includeInactive: true });
  const next = current.next_status_ids
    .map((id) => all.find((status) => status.id === id))
    .filter((status) => status && status.is_active)
    .map((status) => ({
      id: status.id,
      title: status.title,
      requires_comment: status.requires_comment,
    }));
  return { next_statuses: next };
}

/** Смена статуса заявки: переход только по «Следующим» статусам текущего. */
export function changeRequestStatus(requestId, statusId, comment, userId) {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT request_type_id, request_status_id, reaction_at, sla_paused_ms, sla_paused_at
         FROM sd_requests WHERE id = ?`,
    )
    .get(requestId);
  if (!row) return { status: 'not_found' };
  const target = getStatus(statusId);
  if (!target || target.request_type_id !== row.request_type_id) {
    return { status: 'invalid_target' };
  }
  const current = row.request_status_id ? getStatus(row.request_status_id) : null;
  if (!current || !current.next_status_ids.includes(statusId)) {
    return { status: 'invalid_transition' };
  }
  const text = String(comment ?? '').trim();
  if (target.requires_comment && text === '') return { status: 'comment_required' };

  const now = new Date();
  const nowIso = now.toISOString();

  // Фактическое время реакции: первый выход из начального статуса («Новая»).
  const reactionAt = row.reaction_at ?? (current.role === 'initial' ? nowIso : null);

  // Пауза SLA: уход из пауза-статуса закрывает текущую паузу, вход в пауза-статус
  // открывает новую. Пройденное время паузы сдвигает срок решения заявки.
  let pausedMs = row.sla_paused_ms ?? 0;
  let pausedAt = row.sla_paused_at ?? null;
  if (current.sla_running === false && pausedAt) {
    pausedMs += Math.max(0, now.getTime() - new Date(pausedAt).getTime());
    pausedAt = null;
  }
  if (target.sla_running === false) pausedAt = nowIso;

  db.prepare(
    `UPDATE sd_requests
        SET request_status_id = ?, status_code = ?, reaction_at = ?, sla_paused_ms = ?, sla_paused_at = ?
      WHERE id = ?`,
  ).run(
    statusId,
    target.role === 'initial' ? 'new' : 'in_work',
    reactionAt,
    pausedMs,
    pausedAt,
    requestId,
  );
  insertRequestHistory(db, {
    requestId,
    userId,
    action: 'status',
    description: `Сменил статус на «${target.title}»${text ? `: ${text}` : ''}`,
  });
  // Комментарий к смене статуса дублируется в чат заявки от имени пользователя.
  if (text) {
    db.prepare(
      'INSERT INTO sd_request_messages (id, request_id, user_id, text, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(randomUUID(), requestId, userId, text, new Date().toISOString());
  }
  return { status: 'ok' };
}
export function applyRequestSla(requestId) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM sd_requests WHERE id = ?').get(requestId);
  if (!row || !row.request_type_id) return;
  const type = db.prepare('SELECT * FROM sd_request_types WHERE id = ?').get(row.request_type_id);
  if (!type) return;
  const initial = listStatuses(row.request_type_id, { includeInactive: true }).find(
    (status) => status.role === 'initial',
  );
  const reactionDue = type.reaction_value
    ? addWorkingTime(
        row.created_at,
        type.reaction_value,
        type.reaction_unit === 'days' ? 'days' : 'hours',
      )
    : null;
  const resolutionDue = type.resolution_value
    ? addWorkingTime(
        row.created_at,
        type.resolution_value,
        type.resolution_unit === 'days' ? 'days' : 'hours',
      )
    : null;
  db.prepare(
    `UPDATE sd_requests
        SET request_status_id = ?, sla_reaction_value = ?, sla_reaction_unit = ?,
            sla_resolution_value = ?, sla_resolution_unit = ?, reaction_due_at = ?, resolution_due_at = ?,
            reaction_at = NULL, sla_paused_ms = 0, sla_paused_at = NULL
      WHERE id = ?`,
  ).run(
    initial?.id ?? null,
    type.reaction_value ?? null,
    type.reaction_unit ?? null,
    type.resolution_value ?? null,
    type.resolution_unit ?? null,
    reactionDue,
    resolutionDue,
    requestId,
  );
}

/**
 * Смена типа заявки: возвращает заявку на начальный статус нового типа и
 * пересчитывает сроки SLA, если прежний статус к новому типу не относится.
 * Без этого набор переходов нового типа недоступен и блок статусов пуст.
 */
export function syncRequestStatusWithType(requestId) {
  const db = getDb();
  const row = db
    .prepare('SELECT request_type_id, request_status_id FROM sd_requests WHERE id = ?')
    .get(requestId);
  if (!row) return;
  const current = row.request_status_id ? getStatus(row.request_status_id) : null;
  // Статус уже принадлежит новому типу — набор переходов менять не нужно.
  if (current && current.request_type_id === row.request_type_id) return;
  if (row.request_type_id) {
    applyRequestSla(requestId);
    return;
  }
  // Тип убран: статуса и сроков SLA больше нет.
  db.prepare(
    `UPDATE sd_requests
        SET request_status_id = NULL, sla_reaction_value = NULL, sla_reaction_unit = NULL,
            sla_resolution_value = NULL, sla_resolution_unit = NULL,
            reaction_due_at = NULL, resolution_due_at = NULL,
            reaction_at = NULL, sla_paused_ms = 0, sla_paused_at = NULL
      WHERE id = ?`,
  ).run(requestId);
}
