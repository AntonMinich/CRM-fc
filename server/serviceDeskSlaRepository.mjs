/**
 * SLA заявки: циклы решения, интервалы пауз и пересчёт сроков при изменении
 * рабочего календаря.
 */

import { randomUUID } from 'node:crypto';

import { getDb } from './db.mjs';
import { addWorkHours, loadCalendar } from './serviceDeskWorkCalendar.mjs';
import { solutionGoalHours } from './serviceDeskSla.mjs';

/** Строка базы -> цикл решения. */
function toCycle(row) {
  return {
    id: row.id,
    cycle_no: row.cycle_no,
    started_at: row.started_at,
    finished_at: row.finished_at ?? null,
    goal_hours: row.goal_hours ?? null,
    result: row.result ?? null,
  };
}

/** Циклы решения заявки: от новых к старым. */
export function listCycles(ticketId) {
  return getDb()
    .prepare('SELECT * FROM sd_sla_cycles WHERE ticket_id = ? ORDER BY cycle_no DESC')
    .all(ticketId)
    .map(toCycle);
}

/** Текущий (незавершённый) цикл решения заявки. */
export function currentCycle(ticketId) {
  const row = getDb()
    .prepare(
      'SELECT * FROM sd_sla_cycles WHERE ticket_id = ? AND finished_at IS NULL ORDER BY cycle_no DESC LIMIT 1',
    )
    .get(ticketId);
  return row ? toCycle(row) : null;
}

/** Начало нового цикла решения: вызывается при взятии в работу и переоткрытии. */
export function startCycle(db, ticketId, { startedAt, goalHours }) {
  const row = db
    .prepare('SELECT COALESCE(MAX(cycle_no), 0) + 1 AS next FROM sd_sla_cycles WHERE ticket_id = ?')
    .get(ticketId);
  const cycleNo = row?.next ?? 1;
  db.prepare(
    `INSERT INTO sd_sla_cycles (id, ticket_id, cycle_no, started_at, goal_hours)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(randomUUID(), ticketId, cycleNo, startedAt, goalHours ?? null);
  return cycleNo;
}

/** Завершение цикла решения: результат «в срок» или «с нарушением». */
export function finishCycle(db, ticketId, { finishedAt, result }) {
  const cycle = db
    .prepare(
      'SELECT id FROM sd_sla_cycles WHERE ticket_id = ? AND finished_at IS NULL ORDER BY cycle_no DESC LIMIT 1',
    )
    .get(ticketId);
  if (!cycle) return null;
  db.prepare('UPDATE sd_sla_cycles SET finished_at = ?, result = ? WHERE id = ?').run(
    finishedAt,
    result,
    cycle.id,
  );
  return cycle.id;
}

/** Открытие интервала паузы: таймер SLA останавливается. */
export function openPause(db, ticketId, statusCode, at) {
  db.prepare(
    'INSERT INTO sd_ticket_pauses (id, ticket_id, status_code, started_at) VALUES (?, ?, ?, ?)',
  ).run(randomUUID(), ticketId, statusCode, at);
}

/** Закрытие последнего открытого интервала паузы. */
export function closePause(db, ticketId, at) {
  const row = db
    .prepare(
      'SELECT id FROM sd_ticket_pauses WHERE ticket_id = ? AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1',
    )
    .get(ticketId);
  if (!row) return false;
  db.prepare('UPDATE sd_ticket_pauses SET ended_at = ? WHERE id = ?').run(at, row.id);
  return true;
}

/**
 * Пересчёт плановых сроков и целей открытых заявок после изменения календаря.
 * Ручной срок ответственного не пересчитывается; пересчёт записывается в
 * историю заявки от имени «Система».
 * @returns {number} число заявок, у которых срок пересчитан
 */
export function recalculateTicketsForCalendarChange(now = new Date().toISOString()) {
  const db = getDb();
  const table = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sd_tickets'")
    .get();
  if (!table) return 0;

  const calendar = loadCalendar();
  const rows = db
    .prepare(
      `SELECT t.id, t.ticket_type_code, t.created_at, t.planned_due_at, t.sla_solution_goal_hours,
              s.meta_json AS status_meta
         FROM sd_tickets t
         LEFT JOIN sd_catalog_items s ON s.kind = 'status' AND s.code = t.status_code
        WHERE t.planned_due_manual = 0`,
    )
    .all();

  let recalculated = 0;
  for (const row of rows) {
    // Открытые заявки: итоговые статусы не пересчитываются.
    if ((row.status_meta ?? '').includes('"group":"final"')) continue;
    const goal = row.sla_solution_goal_hours ?? solutionGoalHours(row.ticket_type_code);
    if (!goal) continue;
    const plannedDue = addWorkHours(row.created_at, goal, calendar);
    if (!plannedDue || plannedDue === row.planned_due_at) continue;
    db.prepare('UPDATE sd_tickets SET planned_due_at = ?, updated_at = ? WHERE id = ?').run(
      plannedDue,
      now,
      row.id,
    );
    db.prepare(
      `INSERT INTO sd_ticket_history (id, ticket_id, user_id, action, description, changes_json, created_at)
       VALUES (?, ?, NULL, 'system', 'Изменён рабочий календарь', ?, ?)`,
    ).run(
      randomUUID(),
      row.id,
      JSON.stringify([
        {
          field: 'Плановый срок',
          before: row.planned_due_at ?? '—',
          after: plannedDue,
        },
      ]),
      now,
    );
    recalculated += 1;
  }
  return recalculated;
}
