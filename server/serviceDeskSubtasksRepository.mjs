/**
 * Подзадачи заявок Service Desk.
 *
 * Один уровень вложенности: подзадача всегда принадлежит заявке. Создают и
 * меняют подзадачи ответственный заявки и полный доступ; статус своей подзадачи
 * меняет её ответственный.
 */

import { randomUUID } from 'node:crypto';

import { getDb } from './db.mjs';
import { canEditTicketFields, canViewTicket } from './serviceDeskAccess.mjs';
import { fullName } from './serviceDeskNames.mjs';
import {
  insertTicketHistory,
  listTicketsByResponsible,
  ticketNumberLabel,
} from './serviceDeskTicketsRepository.mjs';

/** Статусы подзадачи: в работе считаются «new» и «in_progress». */
export const SUBTASK_STATUSES = ['new', 'in_progress', 'done', 'cancelled'];

/** Подписи статусов подзадачи. */
export const SUBTASK_STATUS_TITLES = {
  new: 'Новая',
  in_progress: 'В работе',
  done: 'Выполнена',
  cancelled: 'Отменена',
};

/** Строка базы -> объект подзадачи для API. */
function toSubtaskResponse(row) {
  return {
    id: row.id,
    ticket_id: row.ticket_id,
    title: row.title,
    description: row.description ?? '',
    responsible_user_id: row.responsible_user_id,
    responsible_full_name: fullName(
      row.responsible_last_name,
      row.responsible_first_name,
      row.responsible_middle_name,
    ),
    status: row.status,
    status_title: SUBTASK_STATUS_TITLES[row.status] ?? row.status,
    planned_due_at: row.planned_due_at ?? null,
    closed_at: row.closed_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

const SUBTASK_SELECT = `
  SELECT s.*,
         u.last_name AS responsible_last_name,
         u.first_name AS responsible_first_name,
         u.middle_name AS responsible_middle_name
    FROM sd_subtasks s
    JOIN users u ON u.id = s.responsible_user_id`;

/** Подзадачи заявки: от новых к старым. */
export function listSubtasks(ticketId) {
  return getDb()
    .prepare(`${SUBTASK_SELECT} WHERE s.ticket_id = ? ORDER BY s.created_at, s.rowid`)
    .all(ticketId)
    .map(toSubtaskResponse);
}

/** Подзадача по идентификатору: строка базы и объект API. */
export function getSubtaskById(id) {
  const row = getDb().prepare(`${SUBTASK_SELECT} WHERE s.id = ?`).get(id);
  return row ? { row, subtask: toSubtaskResponse(row) } : null;
}

/** Подзадачи создают и меняют ответственный заявки и полный доступ. */
export function canManageSubtasks(actorUserId, ticket) {
  return canEditTicketFields(actorUserId, ticket);
}

/** Создание подзадачи: плановый срок не позже срока заявки. */
export function createSubtask(ticketId, data, actorUserId) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = randomUUID();
  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO sd_subtasks
         (id, ticket_id, title, description, responsible_user_id, status, planned_due_at,
          created_by_user_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'new', ?, ?, ?, ?)`,
    ).run(
      id,
      ticketId,
      data.title,
      data.description ?? '',
      data.responsibleUserId,
      data.plannedDueAt ?? null,
      actorUserId,
      now,
      now,
    );
    insertTicketHistory(
      db,
      {
        ticketId,
        userId: actorUserId,
        action: 'subtask',
        description: `Добавил подзадачу «${data.title}»`,
        changes: [
          {
            field: 'Ответственный подзадачи',
            before: '—',
            after: subtaskResponsibleName(data.responsibleUserId),
          },
        ],
      },
      now,
    );
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return getSubtaskById(id).subtask;
}

/** ФИО ответственного подзадачи: для истории заявки. */
function subtaskResponsibleName(userId) {
  const row = getDb()
    .prepare('SELECT last_name, first_name, middle_name FROM users WHERE id = ?')
    .get(userId);
  return fullName(row?.last_name, row?.first_name, row?.middle_name) || '—';
}

/** Правка подзадачи: тема, описание, ответственный и плановый срок. */
export function updateSubtask(id, patch, actorUserId) {
  const found = getSubtaskById(id);
  if (!found) return { status: 'not_found' };
  const before = found.subtask;
  const db = getDb();
  const now = new Date().toISOString();
  const changes = [];
  if (patch.title !== undefined && patch.title !== before.title) {
    changes.push({ field: 'Тема подзадачи', before: before.title, after: patch.title });
  }
  if (
    patch.responsibleUserId !== undefined &&
    patch.responsibleUserId !== before.responsible_user_id
  ) {
    changes.push({
      field: 'Ответственный подзадачи',
      before: before.responsible_full_name,
      after: subtaskResponsibleName(patch.responsibleUserId),
    });
  }
  if (
    patch.plannedDueAt !== undefined &&
    (patch.plannedDueAt ?? null) !== (before.planned_due_at ?? null)
  ) {
    changes.push({
      field: 'Плановый срок подзадачи',
      before: before.planned_due_at ?? '—',
      after: patch.plannedDueAt ?? '—',
    });
  }

  db.prepare(
    `UPDATE sd_subtasks
        SET title = ?, description = ?, responsible_user_id = ?, planned_due_at = ?, updated_at = ?
      WHERE id = ?`,
  ).run(
    patch.title ?? before.title,
    patch.description ?? before.description,
    patch.responsibleUserId ?? before.responsible_user_id,
    patch.plannedDueAt === undefined ? before.planned_due_at : patch.plannedDueAt,
    now,
    id,
  );

  if (changes.length > 0) {
    insertTicketHistory(
      db,
      { ticketId: before.ticket_id, userId: actorUserId, action: 'subtask', description: 'Изменил подзадачу', changes },
      now,
    );
  }
  return { status: 'ok', subtask: getSubtaskById(id).subtask };
}

/** Смена статуса подзадачи: «Выполнена» и «Отменена» ставят фактический срок. */
export function setSubtaskStatus(id, status, actorUserId) {
  const found = getSubtaskById(id);
  if (!found) return { status: 'not_found' };
  const before = found.subtask;
  const isFinal = status === 'done' || status === 'cancelled';
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE sd_subtasks SET status = ?, closed_at = ?, updated_at = ? WHERE id = ?',
  ).run(status, isFinal ? now : null, now, id);
  insertTicketHistory(
    db,
    {
      ticketId: before.ticket_id,
      userId: actorUserId,
      action: 'subtask',
      description: `Подзадача «${before.title}»: ${SUBTASK_STATUS_TITLES[status] ?? status}`,
      changes: [
        {
          field: 'Статус подзадачи',
          before: before.status_title,
          after: SUBTASK_STATUS_TITLES[status] ?? status,
        },
      ],
    },
    now,
  );
  return { status: 'ok', subtask: getSubtaskById(id).subtask };
}

/**
 * Записи Service Desk для «Моих задач»: заявки и подзадачи, где пользователь
 * ответственный. Итоговые заявки и завершённые подзадачи не показываются.
 */
export function listMyServiceDeskRaw(userId) {
  if (!userId) return [];
  const db = getDb();
  const items = [];

  for (const ticket of listTicketsByResponsible(userId)) {
    if (ticket.status_group === 'final') continue;
    items.push({
      type: 'ticket',
      id: ticket.id,
      ticket_id: ticket.id,
      number_label: ticket.number_label,
      title: ticket.title,
      responsible_user_id: ticket.responsible_user_id,
      responsible_full_name: ticket.responsible_full_name,
      planned_due_at: ticket.planned_due_at,
      status_title: ticket.status_title,
      created_at: ticket.created_at,
      updated_at: ticket.updated_at,
    });
  }

  const subtasks = db
    .prepare(`${SUBTASK_SELECT} WHERE s.responsible_user_id = ?`)
    .all(userId);
  for (const row of subtasks) {
    const subtask = toSubtaskResponse(row);
    if (subtask.status === 'done' || subtask.status === 'cancelled') continue;
    const ticketRow = db
      .prepare('SELECT number, title FROM sd_tickets WHERE id = ?')
      .get(subtask.ticket_id);
    items.push({
      type: 'subtask',
      id: subtask.id,
      ticket_id: subtask.ticket_id,
      number_label: ticketRow ? ticketNumberLabel(ticketRow.number) : '—',
      title: `${subtask.title} (${ticketRow?.title ?? 'заявка'})`,
      responsible_user_id: subtask.responsible_user_id,
      responsible_full_name: subtask.responsible_full_name,
      planned_due_at: subtask.planned_due_at,
      status_title: subtask.status_title,
      created_at: subtask.created_at,
      updated_at: subtask.updated_at,
    });
  }

  return items;
}

