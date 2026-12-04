/**
 * Запросы Service Desk первого этапа: направления, шаблоны, заявки, вложения
 * и журнал изменений справочников.
 */

import { randomUUID } from 'node:crypto';

import { getDb } from './db.mjs';
import { canViewTicket } from './serviceDeskAccess.mjs';

/** Единственный статус заявки на этом этапе. */
export const SD_STATUS_NEW = 'new';
export const SD_STATUS_NEW_TITLE = 'Новая';

/** ФИО из частей: незаполненные части пропускаются. */
function fullName(lastName, firstName, middleName) {
  return [lastName, firstName, middleName]
    .map((part) => (part ?? '').trim())
    .filter((part) => part !== '')
    .join(' ');
}

/** Строка направления -> объект для API. */
function toDirection(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    icon: row.icon ?? 'info',
    sort_order: row.sort_order,
    is_active: row.is_active === 1,
    /** Число активных шаблонов направления: системный «Иное» не считается. */
    template_count: row.template_count ?? 0,
  };
}

/** Направления в порядке отображения: активные сверху, деактивированные — внизу. */
export function listDirections({ includeInactive = false } = {}) {
  const where = includeInactive ? '' : 'WHERE d.is_active = 1';
  return getDb()
    .prepare(
      `SELECT d.*,
              (SELECT COUNT(*) FROM sd_templates t
                WHERE t.direction_id = d.id AND t.is_active = 1) AS template_count
         FROM sd_directions d
         ${where}
        ORDER BY d.is_active DESC, d.sort_order, d.title, d.id`,
    )
    .all()
    .map(toDirection);
}

/** Направление по идентификатору. */
export function getDirection(id) {
  const row = getDb()
    .prepare(
      `SELECT d.*,
              (SELECT COUNT(*) FROM sd_templates t
                WHERE t.direction_id = d.id AND t.is_active = 1) AS template_count
         FROM sd_directions d WHERE d.id = ?`,
    )
    .get(id);
  return row ? toDirection(row) : null;
}

/** Название направления занято другим направлением (без учёта регистра). */
export function directionTitleTaken(title, excludeId = null) {
  const normalized = String(title ?? '').trim().toLocaleLowerCase('ru');
  if (normalized === '') return false;
  return listDirections({ includeInactive: true }).some(
    (direction) =>
      direction.id !== excludeId &&
      direction.title.trim().toLocaleLowerCase('ru') === normalized,
  );
}

/** Число заявок направления: деактивация с заявками запрещена. */
export function directionRequestsCount(directionId) {
  const row = getDb()
    .prepare('SELECT COUNT(*) AS n FROM sd_requests WHERE direction_id = ?')
    .get(directionId);
  return row?.n ?? 0;
}

/** Создание направления. */
export function createDirection({ title, description, icon }, userId) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = randomUUID();
  const next = db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS position FROM sd_directions').get();
  db.prepare(
    `INSERT INTO sd_directions (id, title, description, icon, sort_order, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
  ).run(id, title, description ?? '', icon ?? 'info', next.position, now, now);
  insertDictionaryLog(db, {
    entity: 'direction',
    entityId: id,
    userId,
    action: 'create',
    description: `Создано направление «${title}»`,
  });
  return getDirection(id);
}

/** Правка направления: название, описание, иконка и активность. */
export function updateDirection(id, patch, userId) {
  const current = getDirection(id);
  if (!current) return { status: 'not_found' };
  if (patch.isActive === false && current.is_active) {
    const requests = directionRequestsCount(id);
    if (requests > 0) return { status: 'has_requests', requests };
  }
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE sd_directions
        SET title = ?, description = ?, icon = ?, is_active = ?, updated_at = ?
      WHERE id = ?`,
  ).run(
    patch.title ?? current.title,
    patch.description ?? current.description,
    patch.icon ?? current.icon,
    patch.isActive === undefined ? (current.is_active ? 1 : 0) : patch.isActive ? 1 : 0,
    now,
    id,
  );

  const changes = [];
  if (patch.title !== undefined && patch.title !== current.title) {
    changes.push({ field: 'Название', before: current.title, after: patch.title });
  }
  if (patch.description !== undefined && patch.description !== current.description) {
    changes.push({
      field: 'Описание',
      before: current.description || '—',
      after: patch.description || '—',
    });
  }
  if (patch.icon !== undefined && patch.icon !== current.icon) {
    changes.push({ field: 'Иконка', before: current.icon, after: patch.icon });
  }
  if (patch.isActive !== undefined && patch.isActive !== current.is_active) {
    changes.push({
      field: 'Активность',
      before: current.is_active ? 'Активно' : 'Неактивно',
      after: patch.isActive ? 'Активно' : 'Неактивно',
    });
  }
  if (changes.length > 0) {
    insertDictionaryLog(db, {
      entity: 'direction',
      entityId: id,
      userId,
      action: patch.isActive === false ? 'deactivate' : 'update',
      description: `Изменено направление «${getDirection(id).title}»`,
      changes,
    });
  }
  return { status: 'ok', direction: getDirection(id) };
}

/** Удаление направления вместе с его шаблонами: заявки направления запрещают удаление. */
export function deleteDirection(id, userId) {
  const current = getDirection(id);
  if (!current) return { status: 'not_found' };
  const requests = directionRequestsCount(id);
  if (requests > 0) return { status: 'has_requests', requests };

  const db = getDb();
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM sd_templates WHERE direction_id = ?').run(id);
    db.prepare('DELETE FROM sd_directions WHERE id = ?').run(id);
    insertDictionaryLog(db, {
      entity: 'direction',
      entityId: id,
      userId,
      action: 'delete',
      description: `Удалено направление «${current.title}»`,
    });
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return { status: 'ok' };
}

/** Новый порядок направлений: перетаскивание строк в настройках. */
export function reorderDirections(ids, userId) {
  const db = getDb();
  const now = new Date().toISOString();
  const update = db.prepare(
    'UPDATE sd_directions SET sort_order = ?, updated_at = ? WHERE id = ?',
  );
  ids.forEach((id, index) => update.run(index + 1, now, id));
  insertDictionaryLog(db, {
    entity: 'direction',
    userId,
    action: 'reorder',
    description: 'Изменён порядок направлений',
  });
  return listDirections({ includeInactive: true });
}

/** Системный пункт «Иное»: всегда последний, без правки и деактивации. */
export const SD_OTHER_TEMPLATE = {
  id: null,
  direction_id: null,
  title: 'Иное',
  sort_order: 0,
  is_active: true,
  system: true,
};

/** Строка шаблона -> объект для API. */
function toTemplate(row) {
  return {
    id: row.id,
    direction_id: row.direction_id,
    title: row.title,
    sort_order: row.sort_order,
    is_active: row.is_active === 1,
    system: false,
    request_type_id: row.request_type_id ?? null,
  };
}

/** Шаблоны направления: активные сверху, деактивированные — внизу. */
export function listTemplates(directionId, { includeInactive = false } = {}) {
  const where = includeInactive ? '' : 'AND is_active = 1';
  return getDb()
    .prepare(
      `SELECT * FROM sd_templates
        WHERE direction_id = ? ${where}
        ORDER BY is_active DESC, sort_order, title, id`,
    )
    .all(directionId)
    .map(toTemplate);
}

/** Шаблоны для формы заявки: активные и системный «Иное» последним. */
export function listTemplatesForForm(directionId) {
  return [...listTemplates(directionId), SD_OTHER_TEMPLATE];
}

/** Шаблон по идентификатору. */
export function getTemplate(id) {
  const row = getDb().prepare('SELECT * FROM sd_templates WHERE id = ?').get(id);
  return row ? toTemplate(row) : null;
}

/** Название шаблона занято другим шаблоном этого направления. */
export function templateTitleTaken(directionId, title, excludeId = null) {
  const normalized = String(title ?? '').trim().toLocaleLowerCase('ru');
  if (normalized === '') return false;
  return listTemplates(directionId, { includeInactive: true }).some(
    (template) =>
      template.id !== excludeId &&
      template.title.trim().toLocaleLowerCase('ru') === normalized,
  );
}

/** Добавление шаблона направления: тип запроса может быть не задан. */
export function createTemplate(directionId, { title, requestTypeId = null }, userId) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = randomUUID();
  const next = db
    .prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS position FROM sd_templates WHERE direction_id = ?')
    .get(directionId);
  db.prepare(
    `INSERT INTO sd_templates
       (id, direction_id, title, sort_order, is_active, request_type_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?, ?)`,
  ).run(id, directionId, title, next.position, requestTypeId ?? null, now, now);
  insertDictionaryLog(db, {
    entity: 'template',
    entityId: id,
    userId,
    action: 'create',
    description: `Добавлен шаблон «${title}»`,
  });
  return getTemplate(id);
}

/** Правка шаблона: название, активность и тип запроса. */
export function updateTemplate(id, patch, userId) {
  const current = getTemplate(id);
  if (!current) return { status: 'not_found' };
  const db = getDb();
  const now = new Date().toISOString();
  const nextRequestTypeId =
    patch.requestTypeId === undefined ? current.request_type_id : patch.requestTypeId;
  db.prepare(
    `UPDATE sd_templates
        SET title = ?, is_active = ?, request_type_id = ?, updated_at = ?
      WHERE id = ?`,
  ).run(
    patch.title ?? current.title,
    patch.isActive === undefined ? (current.is_active ? 1 : 0) : patch.isActive ? 1 : 0,
    nextRequestTypeId ?? null,
    now,
    id,
  );
  const changes = [];
  if (patch.title !== undefined && patch.title !== current.title) {
    changes.push({ field: 'Название', before: current.title, after: patch.title });
  }
  if (patch.isActive !== undefined && patch.isActive !== current.is_active) {
    changes.push({
      field: 'Активность',
      before: current.is_active ? 'Активно' : 'Неактивно',
      after: patch.isActive ? 'Активно' : 'Неактивно',
    });
  }
  if (patch.requestTypeId !== undefined && nextRequestTypeId !== current.request_type_id) {
    changes.push({
      field: 'Тип запроса',
      before: requestTypeTitleOf(current.request_type_id),
      after: requestTypeTitleOf(nextRequestTypeId),
    });
  }
  if (changes.length > 0) {
    insertDictionaryLog(db, {
      entity: 'template',
      entityId: id,
      userId,
      action: patch.isActive === false ? 'deactivate' : 'update',
      description: `Изменён шаблон «${getTemplate(id).title}»`,
      changes,
    });
  }
  return { status: 'ok', template: getTemplate(id) };
}

/** Удаление шаблона направления: шаблоны в заявках не хранятся, удаление безопасно. */
export function deleteTemplate(id, userId) {
  const current = getTemplate(id);
  if (!current) return { status: 'not_found' };
  const db = getDb();
  db.prepare('DELETE FROM sd_templates WHERE id = ?').run(id);
  insertDictionaryLog(db, {
    entity: 'template',
    entityId: id,
    userId,
    action: 'delete',
    description: `Удалён шаблон «${current.title}»`,
  });
  return { status: 'ok' };
}

/** Новый порядок шаблонов направления. */
export function reorderTemplates(directionId, ids, userId) {
  const db = getDb();
  const now = new Date().toISOString();
  const update = db.prepare(
    'UPDATE sd_templates SET sort_order = ?, updated_at = ? WHERE id = ? AND direction_id = ?',
  );
  ids.forEach((id, index) => update.run(index + 1, now, id, directionId));
  insertDictionaryLog(db, {
    entity: 'template',
    entityId: directionId,
    userId,
    action: 'reorder',
    description: 'Изменён порядок шаблонов направления',
  });
  return listTemplates(directionId, { includeInactive: true });
}

/** Строка типа запроса -> объект для API. */
function toRequestType(row) {
  return {
    id: row.id,
    title: row.title,
    sort_order: row.sort_order,
    is_active: row.is_active === 1,
    /** Число шаблонов, использующих тип. */
    template_count: row.template_count ?? 0,
    /** Шаблоны, использующие тип: для справки в форме типа. */
    templates: listRequestTypeTemplates(row.id),
  };
}

/** Шаблоны, использующие тип запроса: с направлением — для перехода. */
export function listRequestTypeTemplates(typeId) {
  return getDb()
    .prepare(
      `SELECT t.id, t.title, t.direction_id, d.title AS direction_title
         FROM sd_templates t
         JOIN sd_directions d ON d.id = t.direction_id
        WHERE t.request_type_id = ?
        ORDER BY d.title, t.sort_order, t.title`,
    )
    .all(typeId)
    .map((row) => ({
      id: row.id,
      title: row.title,
      direction_id: row.direction_id,
      direction_title: row.direction_title ?? '',
    }));
}

/** Типы запросов в порядке отображения: активные сверху, деактивированные — внизу. */
export function listRequestTypes({ includeInactive = false } = {}) {
  const where = includeInactive ? '' : 'WHERE t.is_active = 1';
  return getDb()
    .prepare(
      `SELECT t.*,
              (SELECT COUNT(*) FROM sd_templates s
                WHERE s.request_type_id = t.id) AS template_count
         FROM sd_request_types t
         ${where}
        ORDER BY t.is_active DESC, t.sort_order, t.title, t.id`,
    )
    .all()
    .map(toRequestType);
}

/** Тип запроса по идентификатору. */
export function getRequestType(id) {
  if (!id) return null;
  const row = getDb()
    .prepare(
      `SELECT t.*,
              (SELECT COUNT(*) FROM sd_templates s
                WHERE s.request_type_id = t.id) AS template_count
         FROM sd_request_types t WHERE t.id = ?`,
    )
    .get(id);
  return row ? toRequestType(row) : null;
}

/** Название типа по идентификатору: пустое значение — «—». */
function requestTypeTitleOf(id) {
  const type = getRequestType(id);
  return type ? type.title : '—';
}

/** Название типа занято другим типом (без учёта регистра и пробелов по краям). */
export function requestTypeTitleTaken(title, excludeId = null) {
  const normalized = String(title ?? '').trim().toLocaleLowerCase('ru');
  if (normalized === '') return false;
  return listRequestTypes({ includeInactive: true }).some(
    (type) =>
      type.id !== excludeId && type.title.trim().toLocaleLowerCase('ru') === normalized,
  );
}

/** Число шаблонов, использующих тип: удаление используемого типа запрещено. */
export function requestTypeTemplatesCount(id) {
  const row = getDb()
    .prepare('SELECT COUNT(*) AS n FROM sd_templates WHERE request_type_id = ?')
    .get(id);
  return row?.n ?? 0;
}

/** Создание типа запроса. */
export function createRequestType({ title }, userId) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = randomUUID();
  const next = db
    .prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS position FROM sd_request_types')
    .get();
  db.prepare(
    `INSERT INTO sd_request_types (id, title, sort_order, is_active, created_at, updated_at)
     VALUES (?, ?, ?, 1, ?, ?)`,
  ).run(id, title, next.position, now, now);
  insertDictionaryLog(db, {
    entity: 'request_type',
    entityId: id,
    userId,
    action: 'create',
    description: `Создан тип запроса «${title}»`,
  });
  return getRequestType(id);
}

/** Правка типа запроса: название и активность. */
export function updateRequestType(id, patch, userId) {
  const current = getRequestType(id);
  if (!current) return { status: 'not_found' };
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare('UPDATE sd_request_types SET title = ?, is_active = ?, updated_at = ? WHERE id = ?').run(
    patch.title ?? current.title,
    patch.isActive === undefined ? (current.is_active ? 1 : 0) : patch.isActive ? 1 : 0,
    now,
    id,
  );
  const changes = [];
  if (patch.title !== undefined && patch.title !== current.title) {
    changes.push({ field: 'Название', before: current.title, after: patch.title });
  }
  if (patch.isActive !== undefined && patch.isActive !== current.is_active) {
    changes.push({
      field: 'Активность',
      before: current.is_active ? 'Активно' : 'Неактивно',
      after: patch.isActive ? 'Активно' : 'Неактивно',
    });
  }
  if (changes.length > 0) {
    insertDictionaryLog(db, {
      entity: 'request_type',
      entityId: id,
      userId,
      action: patch.isActive === false ? 'deactivate' : 'update',
      description: `Изменён тип запроса «${getRequestType(id).title}»`,
      changes,
    });
  }
  return { status: 'ok', requestType: getRequestType(id) };
}

/** Удаление типа запроса: используемый в шаблонах тип удалить нельзя. */
export function deleteRequestType(id, userId) {
  const current = getRequestType(id);
  if (!current) return { status: 'not_found' };
  const templates = requestTypeTemplatesCount(id);
  if (templates > 0) return { status: 'in_use', templates };
  const db = getDb();
  db.prepare('DELETE FROM sd_request_types WHERE id = ?').run(id);
  insertDictionaryLog(db, {
    entity: 'request_type',
    entityId: id,
    userId,
    action: 'delete',
    description: `Удалён тип запроса «${current.title}»`,
  });
  return { status: 'ok' };
}

/** Новый порядок типов запросов: перетаскивание строк в настройках. */
export function reorderRequestTypes(ids, userId) {
  const db = getDb();
  const now = new Date().toISOString();
  const update = db.prepare(
    'UPDATE sd_request_types SET sort_order = ?, updated_at = ? WHERE id = ?',
  );
  ids.forEach((id, index) => update.run(index + 1, now, id));
  insertDictionaryLog(db, {
    entity: 'request_type',
    userId,
    action: 'reorder',
    description: 'Изменён порядок типов запросов',
  });
  return listRequestTypes({ includeInactive: true });
}

/** Запись в журнал изменений справочников Service Desk. */
export function insertDictionaryLog(db, { entity, entityId = null, userId = null, action, description, changes = [] }) {
  db.prepare(
    `INSERT INTO sd_dictionary_log (id, entity, entity_id, user_id, action, description, changes_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    randomUUID(),
    entity,
    entityId,
    userId,
    action,
    description,
    JSON.stringify(changes),
    new Date().toISOString(),
  );
}

/** Строка проекта -> объект для API: автор и число заявок. */
function toProject(row) {
  return {
    id: row.id,
    title: row.title,
    author_id: row.author_id ?? null,
    author_full_name:
      row.author_id == null
        ? ''
        : fullName(row.author_last_name, row.author_first_name, row.author_middle_name),
    created_at: row.created_at,
    /** Число заявок проекта: для счётчика «Заявок: N». */
    request_count: row.request_count ?? 0,
  };
}

const PROJECT_SELECT = `
  SELECT p.*,
         u.last_name AS author_last_name,
         u.first_name AS author_first_name,
         u.middle_name AS author_middle_name,
         (SELECT COUNT(*) FROM sd_requests r WHERE r.project_id = p.id) AS request_count
    FROM sd_projects p
    LEFT JOIN users u ON u.id = p.author_id`;

/** Проекты в алфавитном порядке: с числом заявок каждого. */
export function listProjects() {
  return getDb()
    .prepare(`${PROJECT_SELECT} ORDER BY p.title, p.id`)
    .all()
    .map(toProject);
}

/** Проект по идентификатору. */
export function getProject(id) {
  const row = getDb().prepare(`${PROJECT_SELECT} WHERE p.id = ?`).get(id);
  return row ? toProject(row) : null;
}

/** Наименование занято другим проектом (без учёта регистра и пробелов по краям). */
export function projectTitleTaken(title) {
  const normalized = String(title ?? '').trim().toLocaleLowerCase('ru');
  if (normalized === '') return false;
  return listProjects().some(
    (project) => project.title.trim().toLocaleLowerCase('ru') === normalized,
  );
}

/** Создание проекта: запись пишется в журнал изменений справочников. */
export function createProject({ title }, userId = null) {
  const db = getDb();
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare('INSERT INTO sd_projects (id, title, author_id, created_at) VALUES (?, ?, ?, ?)').run(
    id,
    title,
    userId,
    now,
  );
  insertDictionaryLog(db, {
    entity: 'project',
    entityId: id,
    userId,
    action: 'create',
    description: `Создан проект «${title}»`,
  });
  return getProject(id);
}

/** Заявки проекта: видимость строк определяет canViewTicket, от новых к старым. */
export function listProjectRequests(projectId, user) {
  return getDb()
    .prepare(`${REQUEST_SELECT} WHERE r.project_id = ? ORDER BY r.created_at DESC, r.number DESC`)
    .all(projectId)
    .map((row) => toRequest(row))
    .filter((ticket) => canViewTicket(user, ticket));
}

/** Смена проекта заявки: доступна руководителям Service Desk, пишется в историю. */
export function setRequestProject(id, projectId, userId = null) {
  const current = getRequest(id);
  if (!current) return { status: 'not_found' };
  const db = getDb();
  db.prepare('UPDATE sd_requests SET project_id = ? WHERE id = ?').run(projectId ?? null, id);
  if ((projectId ?? null) !== (current.project_id ?? null)) {
    const project = projectId ? getProject(projectId) : null;
    insertRequestHistory(db, {
      requestId: id,
      userId,
      action: 'project',
      description: `Проект: ${current.project_title || 'не указан'} → ${
        project ? project.title : 'не указан'
      }`,
    });
  }
  return { status: 'ok', request: getRequest(id) };
}

const REQUEST_SELECT = `
  SELECT r.*,
         d.title AS direction_title,
         d.icon AS direction_icon,
         t.title AS request_type_title,
         p.title AS project_title,
         s.title AS status_title,
         s.role AS status_role,
         s.sla_running AS status_sla_running,
         u.last_name AS initiator_last_name,
         u.first_name AS initiator_first_name,
         u.middle_name AS initiator_middle_name,
         a.last_name AS assignee_last_name,
         a.first_name AS assignee_first_name,
         a.middle_name AS assignee_middle_name,
         (SELECT group_concat(o.user_id) FROM sd_request_observers o WHERE o.request_id = r.id) AS observer_ids
    FROM sd_requests r
    JOIN sd_directions d ON d.id = r.direction_id
    LEFT JOIN sd_request_types t ON t.id = r.request_type_id
    LEFT JOIN sd_projects p ON p.id = r.project_id
    LEFT JOIN sd_statuses s ON s.id = r.request_status_id
    JOIN users u ON u.id = r.initiator_user_id
    LEFT JOIN users a ON a.id = r.assignee_user_id`;

/** Номер заявки в читаемом виде: SD-0001. */
export function requestNumberLabel(number) {
  return `SD-${String(number ?? 0).padStart(4, '0')}`;
}

/** Момент времени со сдвигом на указанное число миллисекунд (пусто — пусто). */
function shiftIso(value, ms) {
  if (!value) return null;
  return new Date(new Date(value).getTime() + ms).toISOString();
}

/** Суммарное время пауз SLA заявки: пройденные + текущая незакрытая (мс). */
function totalPausedMs(row) {
  const base = Number(row.sla_paused_ms ?? 0);
  if (!row.sla_paused_at) return base;
  return base + Math.max(0, Date.now() - new Date(row.sla_paused_at).getTime());
}

/** Строка заявки -> объект для API. */
function toRequest(row, files = null) {
  const pausedMs = totalPausedMs(row);
  return {
    id: row.id,
    number: row.number,
    number_label: requestNumberLabel(row.number),
    title: row.title,
    description: row.description ?? '',
    direction_id: row.direction_id,
    direction_title: row.direction_title ?? '',
    direction_icon: row.direction_icon ?? 'info',
    request_type_id: row.request_type_id ?? null,
    request_type_title: row.request_type_title ?? '',
    project_id: row.project_id ?? null,
    project_title: row.project_title ?? '',
    status_code: row.status_code,
    status_title: row.status_title ?? SD_STATUS_NEW_TITLE,
    status_role: row.status_role ?? null,
    status_sla_running:
      row.status_sla_running === null || row.status_sla_running === undefined
        ? true
        : row.status_sla_running === 1,
    sla_reaction_value: row.sla_reaction_value ?? null,
    sla_reaction_unit: row.sla_reaction_unit ?? null,
    sla_resolution_value: row.sla_resolution_value ?? null,
    sla_resolution_unit: row.sla_resolution_unit ?? null,
    reaction_due_at: row.reaction_due_at ?? null,
    resolution_due_at: shiftIso(row.resolution_due_at, pausedMs),
    /** Фактическое время реакции: null — реакции ещё не было. */
    reaction_at: row.reaction_at ?? null,
    /** Пройденные паузы SLA: сдвигают срок решения. */
    resolution_paused_ms: pausedMs,
    initiator_user_id: row.initiator_user_id,
    initiator_full_name: fullName(
      row.initiator_last_name,
      row.initiator_first_name,
      row.initiator_middle_name,
    ),
    assignee_user_id: row.assignee_user_id ?? null,
    assignee_full_name: row.assignee_user_id
      ? fullName(row.assignee_last_name, row.assignee_first_name, row.assignee_middle_name)
      : '',
    observer_user_ids: row.observer_ids ? String(row.observer_ids).split(',') : [],
    created_at: row.created_at,
    ...(files === null ? {} : { files }),
  };
}

/** Строка вложения -> объект для API (автор файла и время добавления). */
function fileToApi(row) {
  return {
    id: row.id,
    request_id: row.request_id,
    file_name: row.file_name,
    mime_type: row.mime_type,
    size: row.size,
    created_at: row.created_at,
    message_id: row.message_id ?? null,
    user_id: row.user_id ?? null,
    user_full_name:
      row.user_id == null ? '' : fullName(row.last_name, row.first_name, row.middle_name),
  };
}

/** Вставка вложений заявки: общий код для карточки, создания и чата. */
function insertRequestFiles(db, requestId, files, { now, messageId = null, userId = null }) {
  const insert = db.prepare(
    `INSERT INTO sd_request_files (id, request_id, file_name, mime_type, size, content, created_at, message_id, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const file of files) {
    const content = Buffer.from(String(file.dataBase64 ?? ''), 'base64');
    insert.run(
      randomUUID(),
      requestId,
      file.fileName || 'файл',
      file.mimeType || 'application/octet-stream',
      content.length,
      content,
      now,
      messageId,
      userId,
    );
  }
}

/** Вложения заявки: без содержимого файлов, с автором каждого файла. */
export function listRequestFiles(requestId) {
  return getDb()
    .prepare(
      `SELECT f.id, f.request_id, f.file_name, f.mime_type, f.size, f.created_at,
              f.message_id, f.user_id, u.last_name, u.first_name, u.middle_name
         FROM sd_request_files f
         LEFT JOIN users u ON u.id = f.user_id
        WHERE f.request_id = ? ORDER BY f.created_at, f.rowid`,
    )
    .all(requestId)
    .map(fileToApi);
}

/** Запись в историю заявки. */
export function insertRequestHistory(db, { requestId, userId = null, action, description }) {
  db.prepare(
    `INSERT INTO sd_request_history (id, request_id, user_id, action, description, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(randomUUID(), requestId, userId, action, description, new Date().toISOString());
}

/** История заявки: от новых к старым, с ФИО пользователя («Система» без автора). */
export function listRequestHistory(requestId) {
  return getDb()
    .prepare(
      `SELECT h.*, u.last_name, u.first_name, u.middle_name
         FROM sd_request_history h
         LEFT JOIN users u ON u.id = h.user_id
        WHERE h.request_id = ?
        ORDER BY h.created_at DESC, h.rowid DESC`,
    )
    .all(requestId)
    .map((row) => ({
      id: row.id,
      action: row.action,
      description: row.description,
      created_at: row.created_at,
      user_full_name:
        fullName(row.last_name, row.first_name, row.middle_name) || 'Система',
    }));
}

/** Заявка по идентификатору: с вложениями и историей. */
export function getRequest(id) {
  const row = getDb().prepare(`${REQUEST_SELECT} WHERE r.id = ?`).get(id);
  return row
    ? {
        ...toRequest(row, listRequestFiles(id)),
        observers: listRequestObservers(id),
        history: listRequestHistory(id),
      }
    : null;
}

/** Список заявок: видимость строк определяет canViewTicket. */
export function listRequests(
  { search = '', directions = [], statuses = [], dateFrom = '', dateTo = '' } = {},
  user,
) {
  const query = String(search ?? '').trim().toLocaleLowerCase('ru');
  const dirs = (Array.isArray(directions) ? directions : []).filter(Boolean);
  const stats = (Array.isArray(statuses) ? statuses : []).filter(Boolean);
  const from = String(dateFrom ?? '').trim();
  const to = String(dateTo ?? '').trim();
  return getDb()
    .prepare(`${REQUEST_SELECT} ORDER BY r.created_at DESC, r.number DESC`)
    .all()
    .map((row) => toRequest(row))
    .filter((ticket) => canViewTicket(user, ticket))
    .filter((ticket) => {
      if (dirs.length > 0 && !dirs.includes(ticket.direction_id)) return false;
      if (stats.length > 0 && !stats.includes(ticket.status_title)) return false;
      const day = String(ticket.created_at).slice(0, 10);
      if (from !== '' && day < from) return false;
      if (to !== '' && day > to) return false;
      if (query === '') return true;
      const haystack = `${ticket.number_label} ${ticket.title}`.toLocaleLowerCase('ru');
      return haystack.includes(query);
    });
}

/** Названия активных статусов заявок для отбора: без повторов, по порядку статусов. */
export function listFilterStatuses() {
  return getDb()
    .prepare(
      `SELECT title, MIN(sort_order) AS ord FROM sd_statuses
        WHERE is_active = 1
        GROUP BY title
        ORDER BY ord, title`,
    )
    .all()
    .map((row) => row.title);
}

/** Число новых заявок, видимых пользователю: статус «Новая». */
export function countNewRequests(user) {
  return getDb()
    .prepare(`${REQUEST_SELECT} WHERE r.status_code = ?`)
    .all(SD_STATUS_NEW)
    .map((row) => toRequest(row))
    .filter((ticket) => canViewTicket(user, ticket)).length;
}

/** Смена типа запроса у заявки: доступна руководителям Service Desk. */
export function setRequestTicketType(id, requestTypeId, userId = null) {
  const current = getRequest(id);
  if (!current) return { status: 'not_found' };
  const db = getDb();
  db.prepare('UPDATE sd_requests SET request_type_id = ? WHERE id = ?').run(
    requestTypeId ?? null,
    id,
  );
  if ((requestTypeId ?? null) !== (current.request_type_id ?? null)) {
    const type = requestTypeId ? getRequestType(requestTypeId) : null;
    insertRequestHistory(db, {
      requestId: id,
      userId,
      action: 'type',
      description: `Изменил тип запроса на «${type?.title ?? 'не выбран'}»`,
    });
  }
  return { status: 'ok', request: getRequest(id) };
}
/** ФИО пользователя по идентификатору: пусто, если пользователя нет. */
function userNameById(userId) {
  if (!userId) return '';
  const row = getDb()
    .prepare('SELECT last_name, first_name, middle_name FROM users WHERE id = ?')
    .get(userId);
  return row ? fullName(row.last_name, row.first_name, row.middle_name) : '';
}

/** Наблюдатели заявки: пользователь и его ФИО. */
export function listRequestObservers(requestId) {
  return getDb()
    .prepare(
      `SELECT o.user_id, u.last_name, u.first_name, u.middle_name
         FROM sd_request_observers o
         LEFT JOIN users u ON u.id = o.user_id
        WHERE o.request_id = ?
        ORDER BY o.created_at, o.user_id`,
    )
    .all(requestId)
    .map((row) => ({
      user_id: row.user_id,
      full_name: fullName(row.last_name, row.first_name, row.middle_name),
    }));
}

/** Добавление наблюдателей заявки: лишние и повторные идентификаторы игнорируются. */
export function addRequestObservers(requestId, userIds, actorId = null) {
  const current = getRequest(requestId);
  if (!current) return { status: 'not_found' };
  const db = getDb();
  const now = new Date().toISOString();
  const insert = db.prepare(
    'INSERT OR IGNORE INTO sd_request_observers (request_id, user_id, created_at) VALUES (?, ?, ?)',
  );
  const existing = new Set(current.observers.map((item) => item.user_id));
  const added = [];
  for (const userId of userIds) {
    if (!userId || existing.has(userId)) continue;
    insert.run(requestId, userId, now);
    existing.add(userId);
    added.push(userNameById(userId));
  }
  if (added.length > 0) {
    insertRequestHistory(db, {
      requestId,
      userId: actorId,
      action: 'observers',
      description: `Добавил наблюдателей: ${added.join(', ')}`,
    });
  }
  return { status: 'ok', request: getRequest(requestId) };
}

/** Удаление наблюдателя заявки. */
export function removeRequestObserver(requestId, userId, actorId = null) {
  const current = getRequest(requestId);
  if (!current) return { status: 'not_found' };
  if (!current.observers.some((item) => item.user_id === userId)) return { status: 'not_found' };
  const db = getDb();
  db.prepare('DELETE FROM sd_request_observers WHERE request_id = ? AND user_id = ?').run(
    requestId,
    userId,
  );
  insertRequestHistory(db, {
    requestId,
    userId: actorId,
    action: 'observers',
    description: `Убрал наблюдателя: ${userNameById(userId)}`,
  });
  return { status: 'ok', request: getRequest(requestId) };
}

/** Исполнитель заявки («кто взял в работу»). */
export function setRequestAssignee(id, assigneeUserId, actorId = null) {
  const current = getRequest(id);
  if (!current) return { status: 'not_found' };
  if ((assigneeUserId ?? null) === (current.assignee_user_id ?? null)) {
    return { status: 'ok', request: current };
  }
  const db = getDb();
  db.prepare('UPDATE sd_requests SET assignee_user_id = ? WHERE id = ?').run(
    assigneeUserId ?? null,
    id,
  );
  insertRequestHistory(db, {
    requestId: id,
    userId: actorId,
    action: 'assignee',
    description: assigneeUserId
      ? `Назначил исполнителя: ${userNameById(assigneeUserId)}`
      : 'Снял исполнителя',
  });
  return { status: 'ok', request: getRequest(id) };
}

/** Добавление вложений к существующей заявке. */
export function addRequestFiles(id, files, actorId = null) {
  const current = getRequest(id);
  if (!current) return { status: 'not_found' };
  if (files.length === 0) return { status: 'empty' };
  const db = getDb();
  const now = new Date().toISOString();
  insertRequestFiles(db, id, files, { now, userId: actorId });
  insertRequestHistory(db, {
    requestId: id,
    userId: actorId,
    action: 'files',
    description:
      files.length === 1 ? `Добавил вложение «${files[0].fileName}»` : `Добавил вложений: ${files.length}`,
  });
  return { status: 'ok', request: getRequest(id) };
}

/** Строка сообщения -> объект для API (ФИО автора и вложения). */
function toMessage(row, files) {
  return {
    id: row.id,
    request_id: row.request_id,
    user_id: row.user_id ?? null,
    user_full_name: fullName(row.last_name, row.first_name, row.middle_name),
    text: row.text ?? '',
    created_at: row.created_at,
    files: files ?? [],
  };
}

/** Сообщение чата по идентификатору: с автором и вложениями. */
function getRequestMessage(id) {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT m.*, u.last_name, u.first_name, u.middle_name
         FROM sd_request_messages m
         LEFT JOIN users u ON u.id = m.user_id
        WHERE m.id = ?`,
    )
    .get(id);
  if (!row) return null;
  const files = db
    .prepare(
      `SELECT f.id, f.request_id, f.file_name, f.mime_type, f.size, f.created_at,
              f.message_id, f.user_id, u.last_name, u.first_name, u.middle_name
         FROM sd_request_files f
         LEFT JOIN users u ON u.id = f.user_id
        WHERE f.message_id = ? ORDER BY f.created_at, f.rowid`,
    )
    .all(id)
    .map(fileToApi);
  return toMessage(row, files);
}

/** Сообщения чата заявки: от старых к новым, с вложениями каждого сообщения. */
export function listRequestMessages(requestId) {
  const rows = getDb()
    .prepare(
      `SELECT m.*, u.last_name, u.first_name, u.middle_name
         FROM sd_request_messages m
         LEFT JOIN users u ON u.id = m.user_id
        WHERE m.request_id = ?
        ORDER BY m.created_at, m.rowid`,
    )
    .all(requestId);
  const byMessage = new Map();
  for (const file of listRequestFiles(requestId)) {
    if (!file.message_id) continue;
    const list = byMessage.get(file.message_id) ?? [];
    list.push(file);
    byMessage.set(file.message_id, list);
  }
  return rows.map((row) => toMessage(row, byMessage.get(row.id) ?? []));
}

/**
 * Новое сообщение чата: текст и вложения одной операцией. Вложения получают
 * ссылку на сообщение и потому показываются и во вкладке «Файлы».
 */
export function createRequestMessage(requestId, { userId = null, text = '', files = [] }) {
  const current = getRequest(requestId);
  if (!current) return { status: 'not_found' };
  const db = getDb();
  const now = new Date().toISOString();
  const id = randomUUID();
  db.exec('BEGIN');
  try {
    db.prepare(
      'INSERT INTO sd_request_messages (id, request_id, user_id, text, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(id, requestId, userId, text, now);
    if (files.length > 0) {
      insertRequestFiles(db, requestId, files, { now, messageId: id, userId });
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return { status: 'ok', message: getRequestMessage(id) };
}

/** Содержимое вложения: имя, тип и данные для отдачи файла. */
export function getRequestFile(id) {
  const row = getDb()
    .prepare(
      `SELECT id, request_id, file_name, mime_type, size, content
         FROM sd_request_files WHERE id = ?`,
    )
    .get(id);
  if (!row) return null;
  return {
    id: row.id,
    request_id: row.request_id,
    file_name: row.file_name,
    mime_type: row.mime_type,
    size: row.size,
    content: Buffer.from(row.content),
  };
}

/**
 * Создание заявки: номер, статус «Новая», инициатор, направление, наименование,
 * описание, тип запроса (у руководителей) и вложения — одной операцией.
 */
export function createRequest(
  {
    title,
    description,
    directionId,
    initiatorUserId = null,
    requestTypeId = null,
    files = [],
    observerIds = [],
  },
  userId,
) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = randomUUID();
  db.exec('BEGIN');
  try {
    const next = db.prepare('SELECT COALESCE(MAX(number), 0) + 1 AS next FROM sd_requests').get();
    db.prepare(
      `INSERT INTO sd_requests
         (id, number, title, description, direction_id, status_code, initiator_user_id, request_type_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      next.next,
      title,
      description ?? '',
      directionId,
      SD_STATUS_NEW,
      initiatorUserId ?? userId,
      requestTypeId ?? null,
      now,
    );

    if (files.length > 0) {
      insertRequestFiles(db, id, files, { now, userId });
    }
    const insertObserver = db.prepare(
      'INSERT OR IGNORE INTO sd_request_observers (request_id, user_id, created_at) VALUES (?, ?, ?)',
    );
    for (const observerId of observerIds) {
      if (observerId) insertObserver.run(id, observerId, now);
    }
    insertRequestHistory(db, {
      requestId: id,
      userId,
      action: 'create',
      description: 'Создал заявку',
    });
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return getRequest(id);
}

