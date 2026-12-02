/**
 * Запросы раздела Service Desk: проекты, заявки, наблюдатели, комментарии,
 * вложения и история заявки.
 *
 * Состав строк списка и карточки всегда проходит проверку видимости из
 * serviceDeskAccess.mjs — единого места с правилами доступа.
 */

import { randomUUID } from 'node:crypto';

import { getDb } from './db.mjs';
import {
  SD_STATUS_AWAITING_AUTHOR,
  SD_STATUS_NEW,
  canViewTicket,
  serviceDeskStatus,
} from './serviceDeskAccess.mjs';
import { fullName } from './serviceDeskNames.mjs';
import { addWorkHours, loadCalendar } from './serviceDeskWorkCalendar.mjs';
import { listTicketPauses, readSlaGoals, slaStateFor, solutionGoalHours } from './serviceDeskSla.mjs';
import {
  closePause,
  currentCycle,
  finishCycle,
  openPause,
  startCycle,
} from './serviceDeskSlaRepository.mjs';
import { slaRiskThreshold } from './serviceDeskRepository.mjs';
import {
  SD_STATUS_CLOSED,
  SD_STATUS_DONE,
  SD_STATUS_DUPLICATE,
  SD_STATUS_REJECTED,
  SD_STATUS_REOPENED,
  allowedTransitions,
  canChangeTicketType,
  firstWorkStatus,
  transitionError,
} from './serviceDeskWorkflow.mjs';

const TICKET_SELECT = `
  SELECT t.*,
         iu.last_name AS initiator_last_name,
         iu.first_name AS initiator_first_name,
         iu.middle_name AS initiator_middle_name,
         ru.last_name AS responsible_last_name,
         ru.first_name AS responsible_first_name,
         ru.middle_name AS responsible_middle_name,
         p.title AS project_title,
         st.title AS status_title,
         st.meta_json AS status_meta,
         tt.title AS ticket_type_title,
         pl.title AS platform_title,
         se.title AS section_title,
         eq.title AS equipment_kind_title,
         wk.title AS work_kind_title
    FROM sd_tickets t
    JOIN users iu ON iu.id = t.initiator_user_id
    LEFT JOIN users ru ON ru.id = t.responsible_user_id
    LEFT JOIN sd_projects p ON p.id = t.project_id
    LEFT JOIN sd_catalog_items st ON st.kind = 'status' AND st.code = t.status_code
    LEFT JOIN sd_catalog_items tt ON tt.kind = 'ticket_type' AND tt.code = t.ticket_type_code
    LEFT JOIN sd_catalog_items pl ON pl.kind = 'platform' AND pl.code = t.platform_code
    LEFT JOIN sd_catalog_items se ON se.kind = 'section' AND se.code = t.section_code
    LEFT JOIN sd_catalog_items eq ON eq.kind = 'equipment_kind' AND eq.code = t.equipment_kind_code
    LEFT JOIN sd_catalog_items wk ON wk.kind = 'work_kind' AND wk.code = t.work_kind_code`;

/** Номер заявки в читаемом виде: SD-0001. */
export function ticketNumberLabel(number) {
  return `SD-${String(number ?? 0).padStart(4, '0')}`;
}

/** Цвет и группа статуса из метаданных справочника. */
function statusMeta(row) {
  let meta = {};
  try {
    const parsed = JSON.parse(row.status_meta ?? '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) meta = parsed;
  } catch {
    meta = {};
  }
  return {
    status_group: meta.group ?? 'work',
    status_color: meta.color ?? null,
    status_sla: meta.sla ?? 'run',
  };
}

/** Строка базы -> объект заявки для API. */
export function toTicketResponse(row) {
  return {
    id: row.id,
    number: row.number,
    number_label: ticketNumberLabel(row.number),
    title: row.title,
    description: row.description ?? '',
    initiator_user_id: row.initiator_user_id,
    initiator_full_name: fullName(
      row.initiator_last_name,
      row.initiator_first_name,
      row.initiator_middle_name,
    ),
    status_code: row.status_code,
    status_title: row.status_title ?? row.status_code,
    ...statusMeta(row),
    responsible_user_id: row.responsible_user_id ?? null,
    responsible_full_name: row.responsible_user_id
      ? fullName(row.responsible_last_name, row.responsible_first_name, row.responsible_middle_name)
      : null,
    project_id: row.project_id ?? null,
    project_title: row.project_title ?? null,
    ticket_type_code: row.ticket_type_code ?? null,
    ticket_type_title: row.ticket_type_title ?? null,
    platform_code: row.platform_code ?? null,
    platform_title: row.platform_title ?? null,
    section_code: row.section_code ?? null,
    section_title: row.section_title ?? null,
    equipment_kind_code: row.equipment_kind_code ?? null,
    equipment_kind_title: row.equipment_kind_title ?? null,
    work_kind_code: row.work_kind_code ?? null,
    work_kind_title: row.work_kind_title ?? null,
    location: row.location ?? null,
    inventory_number: row.inventory_number ?? null,
    subject_type: row.subject_type ?? null,
    subject_id: row.subject_id ?? null,
    planned_due_at: row.planned_due_at ?? null,
    planned_due_manual: row.planned_due_manual === 1,
    /** Цели SLA, сохранённые на заявке в момент расчёта. */
    sla_reaction_goal_hours: row.sla_reaction_goal_hours ?? null,
    sla_solution_goal_hours: row.sla_solution_goal_hours ?? null,
    reaction_at: row.reaction_at ?? null,
    sla_cycle: row.sla_cycle ?? 1,
    /** Статус, из которого заявка ушла в паузу: нужен для возврата. */
    pause_from_status_code: row.pause_from_status_code ?? null,
    status_changed_at: row.status_changed_at ?? row.updated_at,
    closed_at: row.closed_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/** Заявка по идентификатору: строка базы и объект API. */
export function getTicketById(id) {
  const row = getDb().prepare(`${TICKET_SELECT} WHERE t.id = ?`).get(id);
  return row ? { row, ticket: withSla(toTicketResponse(row)) } : null;
}

/**
 * Индикаторы SLA заявки: реакция (до взятия в работу) и решение (до итогового
 * статуса). Пока тип не указан, решение не считается.
 */
export function withSla(ticket) {
  const calendar = loadCalendar();
  const threshold = slaRiskThreshold();
  const pauses = listTicketPauses(ticket.id);
  const nowIso = new Date().toISOString();
  const isFinal = ticket.status_group === 'final';

  const reactionGoal = ticket.sla_reaction_goal_hours ?? readSlaGoals().reaction;
  const reaction = slaStateFor({
    startIso: ticket.created_at,
    goalHours: reactionGoal,
    nowIso,
    finishedAtIso: ticket.reaction_at ?? null,
    pauses: [],
    calendar,
    threshold,
  });

  const solutionGoal = ticket.sla_solution_goal_hours ?? solutionGoalHours(ticket.ticket_type_code);
  const cycle = currentCycle(ticket.id);
  const solutionStart = cycle?.started_at ?? ticket.created_at;
  const solution =
    solutionGoal === null || solutionGoal === undefined
      ? { state: 'none', goal_hours: null, due_at: null, remaining_hours: null, overdue_hours: 0 }
      : slaStateFor({
          startIso: solutionStart,
          goalHours: solutionGoal,
          nowIso,
          finishedAtIso: isFinal ? (ticket.closed_at ?? ticket.status_changed_at) : null,
          pauses,
          calendar,
          threshold,
        });

  return { ...ticket, sla: { reaction, solution, cycle: cycle?.cycle_no ?? 1 } };
}

/** Следующий сквозной номер заявки. */
function nextTicketNumber(db) {
  const row = db.prepare('SELECT COALESCE(MAX(number), 0) + 1 AS next FROM sd_tickets').get();
  return row?.next ?? 1;
}

/** Фильтры списка заявок: поиск по номеру и наименованию, отборы и период. */
export function readTicketFilters(searchParams) {
  return {
    search: searchParams.get('search') ?? '',
    project: searchParams.get('project') ?? 'all',
    type: searchParams.get('type') ?? 'all',
    platform: searchParams.get('platform') ?? 'all',
    status: searchParams.get('status') ?? 'all',
    responsible: searchParams.get('responsible') ?? 'all',
    initiator: searchParams.get('initiator') ?? 'all',
    dateFrom: searchParams.get('dateFrom') ?? '',
    dateTo: searchParams.get('dateTo') ?? '',
    /** Быстрый фильтр: новые заявки без ответственного. */
    unassigned: searchParams.get('unassigned') === 'true',
  };
}

/** Начало суток для отбора по периоду. */
function dayStart(value) {
  const time = Date.parse(value ?? '');
  if (!Number.isFinite(time)) return null;
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** Список заявок: состав строк по функции видимости, затем фильтры. */
export function listTickets(filters, actorUserId) {
  const now = Date.now();
  const query = filters.search.trim().toLocaleLowerCase('ru');
  const from = filters.dateFrom ? dayStart(filters.dateFrom) : null;
  const to = filters.dateTo ? dayStart(filters.dateTo) : null;

  return getDb()
    .prepare(`${TICKET_SELECT} ORDER BY t.number DESC`)
    .all()
    .map(toTicketResponse)
    .map(withSla)
    .filter((ticket) => canViewTicket(actorUserId, ticket))
    .filter((ticket) => {
      if (filters.unassigned && !(ticket.status_code === 'new' && !ticket.responsible_user_id)) {
        return false;
      }
      if (filters.project !== 'all' && ticket.project_id !== filters.project) return false;
      if (filters.type !== 'all' && ticket.ticket_type_code !== filters.type) return false;
      if (filters.platform !== 'all' && ticket.platform_code !== filters.platform) return false;
      if (filters.status !== 'all' && ticket.status_code !== filters.status) return false;
      if (filters.responsible !== 'all' && ticket.responsible_user_id !== filters.responsible) {
        return false;
      }
      if (filters.initiator !== 'all' && ticket.initiator_user_id !== filters.initiator) {
        return false;
      }
      if (query !== '') {
        const haystack = `${ticket.number_label} ${ticket.title}`.toLocaleLowerCase('ru');
        if (!haystack.includes(query)) return false;
      }
      const created = dayStart(ticket.created_at);
      if (from !== null && (created === null || created < from)) return false;
      if (to !== null && (created === null || created > to)) return false;
      return true;
    })
    .map((ticket) => ({
      ...ticket,
      /** Сколько дней заявка в работе: показывается в таблице списка. */
      age_days: Math.max(0, Math.floor((now - Date.parse(ticket.created_at)) / 86400000)),
      status_group: serviceDeskStatus(ticket.status_code)?.group ?? ticket.status_group,
    }));
}

/** Запись в историю заявки: вызывается внутри действий над заявкой. */
export function insertTicketHistory(
  db,
  { ticketId, userId = null, action, description, changes = [] },
  createdAt,
) {
  db.prepare(
    `INSERT INTO sd_ticket_history (id, ticket_id, user_id, action, description, changes_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    randomUUID(),
    ticketId,
    userId,
    action,
    description,
    JSON.stringify(changes),
    createdAt ?? new Date().toISOString(),
  );
}

/** История заявки: от новых к старым. */
export function listTicketHistory(ticketId) {
  return getDb()
    .prepare(
      `SELECT h.id, h.action, h.description, h.changes_json, h.created_at,
              u.last_name, u.first_name, u.middle_name
         FROM sd_ticket_history h
         LEFT JOIN users u ON u.id = h.user_id
        WHERE h.ticket_id = ?
        ORDER BY h.created_at DESC, h.rowid DESC`,
    )
    .all(ticketId)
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
        action: row.action,
        description: row.description,
        user_full_name: fullName(row.last_name, row.first_name, row.middle_name) || 'Система',
        created_at: row.created_at,
        changes,
      };
    });
}

/** Вложения заявки или комментария: без содержимого файла. */
export function listAttachments({ ticketId, commentId = null }) {
  const where = commentId === null ? 'ticket_id = ?' : 'ticket_id = ? AND comment_id = ?';
  const params = commentId === null ? [ticketId] : [ticketId, commentId];
  return getDb()
    .prepare(
      `SELECT id, ticket_id, comment_id, file_name, mime_type, size, uploaded_by_user_id, created_at
         FROM sd_attachments
        WHERE ${where}
        ORDER BY created_at, rowid`,
    )
    .all(...params)
    .map((row) => ({
      id: row.id,
      ticket_id: row.ticket_id,
      comment_id: row.comment_id ?? null,
      file_name: row.file_name,
      mime_type: row.mime_type,
      size: row.size,
      created_at: row.created_at,
    }));
}

/** Сохранение вложения: файл передаётся в base64, лимитов размера и типа нет. */
export function createAttachment(
  db,
  { ticketId, commentId = null, fileName, mimeType, dataBase64, userId },
) {
  const id = randomUUID();
  const content = Buffer.from(String(dataBase64 ?? ''), 'base64');
  const now = new Date().toISOString();
  const name = String(fileName ?? '').trim() || 'файл';
  const type = String(mimeType ?? '').trim() || 'application/octet-stream';
  db.prepare(
    `INSERT INTO sd_attachments
       (id, ticket_id, comment_id, file_name, mime_type, size, content, uploaded_by_user_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, ticketId, commentId, name, type, content.length, content, userId ?? null, now);
  return {
    id,
    ticket_id: ticketId,
    comment_id: commentId,
    file_name: name,
    mime_type: type,
    size: content.length,
    created_at: now,
  };
}

/** Содержимое вложения: имя, тип и данные для отдачи файла. */
export function getAttachmentContent(id) {
  const row = getDb()
    .prepare(
      `SELECT id, ticket_id, comment_id, file_name, mime_type, size, content
         FROM sd_attachments WHERE id = ?`,
    )
    .get(id);
  if (!row) return null;
  return {
    id: row.id,
    ticket_id: row.ticket_id,
    comment_id: row.comment_id ?? null,
    file_name: row.file_name,
    mime_type: row.mime_type,
    size: row.size,
    content: Buffer.from(row.content),
  };
}

/**
 * Создание заявки инициатором: наименование, описание и вложения.
 * Номер сквозной, статус «Новая», ответственного нет.
 */
export function createTicket({ title, description, attachments = [] }, userId) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = randomUUID();
  db.exec('BEGIN');
  try {
    const number = nextTicketNumber(db);
    db.prepare(
      `INSERT INTO sd_tickets
         (id, number, title, description, initiator_user_id, status_code, created_by_user_id,
          created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'new', ?, ?, ?)`,
    ).run(id, number, title, description, userId, userId, now, now);
    for (const file of attachments) {
      createAttachment(db, { ticketId: id, ...file, userId });
    }
    insertTicketHistory(
      db,
      { ticketId: id, userId, action: 'create', description: 'Создал заявку' },
      now,
    );
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return getTicketById(id).ticket;
}

/** Название проекта по идентификатору: для истории изменений. */
function projectTitle(projectId) {
  const row = getDb().prepare('SELECT title FROM sd_projects WHERE id = ?').get(projectId);
  return row?.title ?? 'Не указано';
}

/** Поля заявки, доступные ответственному: классификация и местонахождение. */
export function updateTicketFields(id, patch, userId) {
  const found = getTicketById(id);
  if (!found) return { status: 'not_found' };
  const before = found.ticket;
  // Смена типа разрешена только в первом рабочем статусе типа.
  if (
    patch.ticketTypeCode !== undefined &&
    patch.ticketTypeCode !== before.ticket_type_code &&
    !canChangeTicketType(before)
  ) {
    return { status: 'type_locked', message: 'Сменить тип можно только в первом рабочем статусе' };
  }
  const db = getDb();
  const now = new Date().toISOString();
  const changes = [];

  const field = (column, label, value) => {
    if (value === undefined) return;
    const from = before[column] ?? null;
    if (from === value) return;
    changes.push({ field: label, before: from ?? 'Не указано', after: value ?? 'Не указано' });
  };
  field('ticket_type_code', 'Тип', patch.ticketTypeCode);
  field('platform_code', 'Платформа', patch.platformCode);
  field('section_code', 'Раздел или модуль', patch.sectionCode);
  field('equipment_kind_code', 'Вид оборудования', patch.equipmentKindCode);
  field('work_kind_code', 'Вид работ', patch.workKindCode);
  field('location', 'Местонахождение', patch.location);
  field('inventory_number', 'Инвентарный номер', patch.inventoryNumber);
  field('subject_type', 'Предмет взаимодействия', patch.subjectType);
  field('subject_id', 'Предмет взаимодействия', patch.subjectId);
  if (patch.projectId !== undefined && (before.project_id ?? null) !== patch.projectId) {
    changes.push({
      field: 'Проект',
      before: before.project_title ?? 'Не указано',
      after: patch.projectId ? projectTitle(patch.projectId) : 'Не указано',
    });
  }
  if (patch.title !== undefined && before.title !== patch.title) {
    changes.push({ field: 'Наименование', before: before.title, after: patch.title });
  }
  if (patch.description !== undefined && before.description !== patch.description) {
    changes.push({
      field: 'Описание',
      before: before.description || '—',
      after: patch.description || '—',
    });
  }

  db.prepare(
    `UPDATE sd_tickets
        SET title = ?, description = ?, project_id = ?, ticket_type_code = ?, platform_code = ?,
            section_code = ?, equipment_kind_code = ?, work_kind_code = ?, location = ?,
            inventory_number = ?, subject_type = ?, subject_id = ?, updated_at = ?
      WHERE id = ?`,
  ).run(
    patch.title ?? before.title,
    patch.description ?? before.description,
    patch.projectId === undefined ? before.project_id : patch.projectId,
    patch.ticketTypeCode === undefined ? before.ticket_type_code : patch.ticketTypeCode,
    patch.platformCode === undefined ? before.platform_code : patch.platformCode,
    patch.sectionCode === undefined ? before.section_code : patch.sectionCode,
    patch.equipmentKindCode === undefined ? before.equipment_kind_code : patch.equipmentKindCode,
    patch.workKindCode === undefined ? before.work_kind_code : patch.workKindCode,
    patch.location === undefined ? before.location : patch.location,
    patch.inventoryNumber === undefined ? before.inventory_number : patch.inventoryNumber,
    patch.subjectType === undefined ? before.subject_type : patch.subjectType,
    patch.subjectId === undefined ? before.subject_id : patch.subjectId,
    now,
    id,
  );

  if (changes.length > 0) {
    insertTicketHistory(
      db,
      { ticketId: id, userId, action: 'update', description: 'Изменил заявку', changes },
      now,
    );
  }
  return { status: 'ok', ticket: getTicketById(id).ticket, changes };
}

/** Наблюдатели заявки с ФИО. */
export function listTicketObservers(ticketId) {
  return getDb()
    .prepare(
      `SELECT o.user_id, o.created_at, u.last_name, u.first_name, u.middle_name
         FROM sd_ticket_observers o
         JOIN users u ON u.id = o.user_id
        WHERE o.ticket_id = ?
        ORDER BY o.created_at`,
    )
    .all(ticketId)
    .map((row) => ({
      user_id: row.user_id,
      full_name: fullName(row.last_name, row.first_name, row.middle_name),
      created_at: row.created_at,
    }));
}

/** Добавление наблюдателя: видимость заявки для него включается сразу. */
export function addTicketObserver(ticketId, observerUserId, actorUserId) {
  const found = getTicketById(ticketId);
  if (!found) return { status: 'not_found' };
  const db = getDb();
  const user = db
    .prepare('SELECT id, last_name, first_name, middle_name FROM users WHERE id = ?')
    .get(observerUserId);
  if (!user) return { status: 'user_not_found' };
  const exists = db
    .prepare('SELECT 1 AS ok FROM sd_ticket_observers WHERE ticket_id = ? AND user_id = ?')
    .get(ticketId, observerUserId);
  if (exists) return { status: 'ok', ticket: found.ticket };
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO sd_ticket_observers (ticket_id, user_id, created_by_user_id, created_at)
     VALUES (?, ?, ?, ?)`,
  ).run(ticketId, observerUserId, actorUserId, now);
  insertTicketHistory(
    db,
    {
      ticketId,
      userId: actorUserId,
      action: 'observer',
      description: `Добавил наблюдателя: ${fullName(user.last_name, user.first_name, user.middle_name)}`,
    },
    now,
  );
  return { status: 'ok', ticket: getTicketById(ticketId).ticket };
}

/** Удаление наблюдателя заявки. */
export function removeTicketObserver(ticketId, observerUserId, actorUserId) {
  const found = getTicketById(ticketId);
  if (!found) return { status: 'not_found' };
  const db = getDb();
  const result = db
    .prepare('DELETE FROM sd_ticket_observers WHERE ticket_id = ? AND user_id = ?')
    .run(ticketId, observerUserId);
  if (result.changes === 0) return { status: 'not_found' };
  const user = db
    .prepare('SELECT last_name, first_name, middle_name FROM users WHERE id = ?')
    .get(observerUserId);
  insertTicketHistory(
    db,
    {
      ticketId,
      userId: actorUserId,
      action: 'observer',
      description: `Убрал наблюдателя: ${fullName(user?.last_name, user?.first_name, user?.middle_name)}`,
    },
    new Date().toISOString(),
  );
  return { status: 'ok', ticket: getTicketById(ticketId).ticket };
}

/** Комментарии заявки с вложениями и упоминаниями: от старых к новым. */
export function listTicketComments(ticketId) {
  const db = getDb();
  return db
    .prepare(
      `SELECT c.id, c.ticket_id, c.author_user_id, c.text, c.edited_at, c.created_at, c.updated_at,
              u.last_name, u.first_name, u.middle_name
         FROM sd_ticket_comments c
         JOIN users u ON u.id = c.author_user_id
        WHERE c.ticket_id = ?
        ORDER BY c.created_at, c.rowid`,
    )
    .all(ticketId)
    .map((row) => ({
      id: row.id,
      ticket_id: row.ticket_id,
      author_user_id: row.author_user_id,
      author_full_name: fullName(row.last_name, row.first_name, row.middle_name),
      text: row.text,
      edited: row.edited_at !== null,
      edited_at: row.edited_at ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
      attachments: listAttachments({ ticketId, commentId: row.id }),
      mentions: db
        .prepare(
          `SELECT m.user_id, u.last_name, u.first_name, u.middle_name
             FROM sd_comment_mentions m
             JOIN users u ON u.id = m.user_id
            WHERE m.comment_id = ?`,
        )
        .all(row.id)
        .map((mention) => ({
          user_id: mention.user_id,
          full_name: fullName(mention.last_name, mention.first_name, mention.middle_name),
        })),
    }));
}

/** Комментарий по идентификатору: нужен проверке права на правку. */
export function getTicketComment(commentId) {
  const row = getDb()
    .prepare(
      `SELECT id, ticket_id, author_user_id, text, edited_at, created_at, updated_at
         FROM sd_ticket_comments WHERE id = ?`,
    )
    .get(commentId);
  return row
    ? {
        id: row.id,
        ticket_id: row.ticket_id,
        author_user_id: row.author_user_id,
        text: row.text,
        edited_at: row.edited_at ?? null,
      }
    : null;
}
/** Добавление комментария с вложениями и упоминаниями. */
export function createTicketComment({ ticketId, text, attachments = [], mentionUserIds = [] }, authorId) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = randomUUID();
  const before = getTicketById(ticketId)?.ticket ?? null;
  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO sd_ticket_comments (id, ticket_id, author_user_id, text, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(id, ticketId, authorId, text, now, now);
    for (const file of attachments) {
      createAttachment(db, { ticketId, commentId: id, ...file, userId: authorId });
    }
    const mention = db.prepare(
      'INSERT OR IGNORE INTO sd_comment_mentions (comment_id, user_id) VALUES (?, ?)',
    );
    for (const userId of mentionUserIds) mention.run(id, userId);
    insertTicketHistory(
      db,
      { ticketId, userId: authorId, action: 'comment', description: 'Добавил комментарий' },
      now,
    );

    // Ответ инициатора в статусе «Ожидаем ответ автора» возвращает заявку в работу.
    if (
      before &&
      before.status_code === SD_STATUS_AWAITING_AUTHOR &&
      before.initiator_user_id === authorId
    ) {
      const target = before.pause_from_status_code ?? firstWorkStatus(before.ticket_type_code);
      if (target) {
        db.prepare(
          `UPDATE sd_tickets
              SET status_code = ?, status_changed_at = ?, pause_from_status_code = NULL, updated_at = ?
            WHERE id = ?`,
        ).run(target, now, now, ticketId);
        // Пауза закрывается: таймер SLA снова идёт.
        closePause(db, ticketId, now);
        insertTicketHistory(
          db,
          {
            ticketId,
            userId: null,
            action: 'status',
            description: 'Заявка возвращена в работу: ответ инициатора',
            changes: [
              {
                field: 'Статус',
                before: serviceDeskStatus(before.status_code)?.title ?? before.status_code,
                after: serviceDeskStatus(target)?.title ?? target,
              },
            ],
          },
          now,
        );
      }
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return getTicketComment(id);
}

/** Правка комментария автором: ставится пометка «изменено». */
export function updateTicketComment(commentId, text, actorId) {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare('UPDATE sd_ticket_comments SET text = ?, edited_at = ?, updated_at = ? WHERE id = ?').run(
    text,
    now,
    now,
    commentId,
  );
  const comment = getTicketComment(commentId);
  if (comment) {
    insertTicketHistory(
      db,
      {
        ticketId: comment.ticket_id,
        userId: actorId,
        action: 'comment',
        description: 'Изменил комментарий',
      },
      now,
    );
  }
  return comment;
}

/** Проекты: активные и архивные. */
export function listProjects({ includeArchived = true } = {}) {
  const where = includeArchived ? '' : "WHERE state = 'active'";
  return getDb()
    .prepare(
      `SELECT id, title, code, description, state, created_at, updated_at
         FROM sd_projects ${where}
        ORDER BY state, title, id`,
    )
    .all()
    .map((row) => ({
      id: row.id,
      title: row.title,
      code: row.code ?? '',
      description: row.description ?? '',
      state: row.state,
      created_at: row.created_at,
      updated_at: row.updated_at,
    }));
}

/** Проект по идентификатору. */
export function getProjectById(id) {
  return listProjects().find((project) => project.id === id) ?? null;
}

/** Название проекта занято другим проектом. */
export function projectTitleTaken(title, excludeId = null) {
  const normalized = String(title ?? '').trim().toLocaleLowerCase('ru');
  if (normalized === '') return false;
  return listProjects().some(
    (project) =>
      project.id !== excludeId && project.title.trim().toLocaleLowerCase('ru') === normalized,
  );
}

/** Создание проекта: доступно любому пользователю. */
export function createProject({ title, code, description }, userId) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = randomUUID();
  db.prepare(
    `INSERT INTO sd_projects (id, title, code, description, state, created_by_user_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'active', ?, ?, ?)`,
  ).run(id, title, code ?? '', description ?? '', userId ?? null, now, now);
  return getProjectById(id);
}

/** Правка проекта и перевод в архив: архивация — только полный доступ. */
export function updateProject(id, patch, userId) {
  const current = getProjectById(id);
  if (!current) return { status: 'not_found' };
  getDb()
    .prepare(
      'UPDATE sd_projects SET title = ?, code = ?, description = ?, state = ?, updated_at = ? WHERE id = ?',
    )
    .run(
      patch.title ?? current.title,
      patch.code ?? current.code,
      patch.description ?? current.description,
      patch.state ?? current.state,
      new Date().toISOString(),
      id,
    );
  return { status: 'ok', project: getProjectById(id), before: current, userId };
}

/** Допустимые переходы заявки: список отдаётся интерфейсу. */
export function ticketTransitions(ticket, actorUserId) {
  return allowedTransitions(ticket, actorUserId);
}

/** Заявки, где пользователь ответственный: нужны разделу «Мои задачи». */
export function listTicketsByResponsible(userId) {
  if (!userId) return [];
  return getDb()
    .prepare(`${TICKET_SELECT} WHERE t.responsible_user_id = ?`)
    .all(userId)
    .map(toTicketResponse);
}

/**
 * Взятие заявки в работу: сохраняются поля, назначается ответственный,
 * статус переходит в первый рабочий статус типа.
 */
export function takeTicketToWork(ticketId, data, actorUserId) {
  const found = getTicketById(ticketId);
  if (!found) return { status: 'not_found' };
  if (found.ticket.status_code !== SD_STATUS_NEW) {
    return { status: 'invalid_status', message: 'Заявка уже взята в работу' };
  }
  const first = firstWorkStatus(data.ticketTypeCode);
  if (!first) return { status: 'no_chain' };

  const db = getDb();
  const now = new Date().toISOString();
  const before = found.ticket;
  // Цели SLA сохраняются на заявке: изменение справочника действует только на новые.
  const reactionGoal = readSlaGoals().reaction;
  const solutionGoal = solutionGoalHours(data.ticketTypeCode);
  const plannedDue = solutionGoal
    ? addWorkHours(before.created_at, solutionGoal, loadCalendar())
    : null;
  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE sd_tickets
          SET ticket_type_code = ?, project_id = ?, platform_code = ?, section_code = ?,
              equipment_kind_code = ?, work_kind_code = ?, location = ?, inventory_number = ?,
              subject_type = ?, subject_id = ?, responsible_user_id = ?, status_code = ?,
              status_changed_at = ?, pause_from_status_code = NULL, reaction_at = ?,
              sla_reaction_goal_hours = ?, sla_solution_goal_hours = ?, planned_due_at = ?,
              planned_due_manual = 0, updated_at = ?
        WHERE id = ?`,
    ).run(
      data.ticketTypeCode,
      data.projectId ?? null,
      data.platformCode ?? null,
      data.sectionCode ?? null,
      data.equipmentKindCode ?? null,
      data.workKindCode ?? null,
      data.location ?? null,
      data.inventoryNumber ?? null,
      data.subjectType ?? null,
      data.subjectId ?? null,
      data.responsibleUserId,
      first,
      now,
      now,
      reactionGoal,
      solutionGoal,
      plannedDue,
      now,
      ticketId,
    );
    // Цикл решения начинается с создания заявки: цель типа известна с этого момента.
    startCycle(db, ticketId, { startedAt: before.created_at, goalHours: solutionGoal });

    const changes = [];
    if (before.responsible_user_id !== data.responsibleUserId) {
      changes.push({
        field: 'Ответственный',
        before: before.responsible_full_name ?? 'Не назначен',
        after: userFullName(data.responsibleUserId),
      });
    }
    changes.push({
      field: 'Статус',
      before: before.status_title,
      after: serviceDeskStatus(first)?.title ?? first,
    });
    insertTicketHistory(
      db,
      { ticketId, userId: actorUserId, action: 'take', description: 'Взял заявку в работу', changes },
      now,
    );
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return { status: 'ok', ticket: getTicketById(ticketId).ticket };
}

/** ФИО пользователя по идентификатору: для истории изменений. */
function userFullName(userId) {
  const row = getDb()
    .prepare('SELECT last_name, first_name, middle_name FROM users WHERE id = ?')
    .get(userId);
  return fullName(row?.last_name, row?.first_name, row?.middle_name) || 'Не назначен';
}

/** Номер заявки в читаемом виде: для ссылки на дубликат в истории. */
function ticketLabel(ticketId) {
  const row = getDb().prepare('SELECT number FROM sd_tickets WHERE id = ?').get(ticketId);
  return row ? ticketNumberLabel(row.number) : '—';
}

/**
 * Смена статуса заявки: только по разрешённым переходам и при наличии права.
 * Итоговый статус «Выполнена» ставит фактический срок, переоткрытие его снимает.
 */
export function changeTicketStatus(ticketId, { nextCode, comment, duplicateTicketId }, actorUserId) {
  const found = getTicketById(ticketId);
  if (!found) return { status: 'not_found' };
  const ticket = found.ticket;

  const error = transitionError(ticket, nextCode, actorUserId);
  if (error) return { status: 'forbidden', message: error };

  const allowed = allowedTransitions(ticket, actorUserId).find(
    (transition) => transition.code === nextCode,
  );
  if (allowed?.requires_comment && !comment) {
    return { status: 'invalid', fieldErrors: { comment: 'Укажите причину' } };
  }
  if (allowed?.requires_ticket && !duplicateTicketId) {
    return { status: 'invalid', fieldErrors: { duplicate_ticket_id: 'Выберите заявку' } };
  }

  const status = serviceDeskStatus(nextCode);
  const isPause = status?.group === 'pause';
  /** Переоткрытие возвращает заявку в первый рабочий статус типа. */
  const reopenTarget = nextCode === SD_STATUS_REOPENED ? firstWorkStatus(ticket.ticket_type_code) : null;
  const nextStatus = reopenTarget ?? nextCode;

  const db = getDb();
  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE sd_tickets
          SET status_code = ?, status_changed_at = ?, pause_from_status_code = ?, closed_at = ?,
              updated_at = ?
        WHERE id = ?`,
    ).run(
      nextStatus,
      now,
      isPause ? ticket.status_code : null,
      nextStatus === SD_STATUS_DONE
        ? now
        : nextCode === SD_STATUS_REOPENED
          ? null
          : (found.row.closed_at ?? null),
      now,
      ticketId,
    );

    // Паузы: интервал открывается при входе в паузу и закрывается при выходе.
    if (isPause) openPause(db, ticketId, nextStatus, now);
    else closePause(db, ticketId, now);

    // Итоговый статус завершает цикл решения, переоткрытие начинает новый.
    if (serviceDeskStatus(nextStatus)?.group === 'final') {
      const goal = ticket.sla_solution_goal_hours ?? solutionGoalHours(ticket.ticket_type_code);
      const cycle = currentCycle(ticketId);
      const result = slaStateFor({
        startIso: cycle?.started_at ?? ticket.created_at,
        goalHours: goal ?? 0,
        nowIso: now,
        finishedAtIso: now,
        pauses: listTicketPauses(ticketId),
        calendar: loadCalendar(),
        threshold: slaRiskThreshold(),
      });
      finishCycle(db, ticketId, { finishedAt: now, result: result.state });
    }
    if (nextCode === SD_STATUS_REOPENED) {
      const goal = ticket.sla_solution_goal_hours ?? solutionGoalHours(ticket.ticket_type_code);
      startCycle(db, ticketId, { startedAt: now, goalHours: goal });
    }

    const description =
      nextCode === SD_STATUS_REOPENED
        ? 'Переоткрыл заявку'
        : nextCode === SD_STATUS_DUPLICATE
          ? `Отметил дубликатом заявки ${ticketLabel(duplicateTicketId)}`
          : nextCode === SD_STATUS_REJECTED
            ? 'Отклонил заявку'
            : 'Изменил статус заявки';
    const changes = [
      {
        field: 'Статус',
        before: ticket.status_title,
        after: serviceDeskStatus(nextStatus)?.title ?? nextStatus,
      },
    ];
    if (comment) changes.push({ field: 'Комментарий', before: '—', after: comment });
    insertTicketHistory(
      db,
      { ticketId, userId: actorUserId, action: 'status', description, changes },
      now,
    );
    db.exec('COMMIT');
  } catch (caught) {
    db.exec('ROLLBACK');
    throw caught;
  }
  return { status: 'ok', ticket: getTicketById(ticketId).ticket };
}

/** Срок ожидания ответа инициатора после «Выполнена»: 5 рабочих дней. */
export const INITIATOR_REPLY_WORK_HOURS = 5 * 8.5;

/**
 * Автоматическое закрытие заявок, по которым инициатор не ответил за 5 рабочих
 * дней. Проверка выполняется при обращении к списку заявок — отдельного
 * фонового сервиса нет.
 * @returns {number} число закрытых заявок
 */
export function closeExpiredDoneTickets(now = new Date().toISOString()) {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, number, status_changed_at FROM sd_tickets WHERE status_code = ?`,
    )
    .all(SD_STATUS_DONE);
  let closed = 0;
  for (const row of rows) {
    const limit = addWorkHours(row.status_changed_at, INITIATOR_REPLY_WORK_HOURS);
    if (!limit || Date.parse(limit) > Date.parse(now)) continue;
    db.prepare(
      'UPDATE sd_tickets SET status_code = ?, status_changed_at = ?, updated_at = ? WHERE id = ?',
    ).run(SD_STATUS_CLOSED, now, now, row.id);
    insertTicketHistory(
      db,
      {
        ticketId: row.id,
        userId: null,
        action: 'status',
        description: 'Заявка закрыта автоматически: инициатор не ответил в течение 5 рабочих дней',
        changes: [
          {
            field: 'Статус',
            before: serviceDeskStatus(SD_STATUS_DONE)?.title ?? SD_STATUS_DONE,
            after: serviceDeskStatus(SD_STATUS_CLOSED)?.title ?? SD_STATUS_CLOSED,
          },
        ],
      },
      now,
    );
    // Цикл решения завершается вместе с автоматическим закрытием.
    finishCycle(db, row.id, { finishedAt: now, result: 'met' });
    closed += 1;
  }
  return closed;
}

/** Смена планового срока вручную: причина обязательна, цель SLA не меняется. */
export function setTicketPlannedDue(ticketId, { plannedDueAt, reason }, actorUserId) {
  const found = getTicketById(ticketId);
  if (!found) return { status: 'not_found' };
  const before = found.ticket;
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE sd_tickets SET planned_due_at = ?, planned_due_manual = 1, updated_at = ? WHERE id = ?',
  ).run(plannedDueAt, now, ticketId);
  insertTicketHistory(
    db,
    {
      ticketId,
      userId: actorUserId,
      action: 'due',
      description: 'Изменил плановый срок закрытия',
      changes: [
        {
          field: 'Плановый срок',
          before: before.planned_due_at ?? '—',
          after: plannedDueAt,
        },
        { field: 'Причина', before: '—', after: reason },
      ],
    },
    now,
  );
  return { status: 'ok', ticket: getTicketById(ticketId).ticket };
}






