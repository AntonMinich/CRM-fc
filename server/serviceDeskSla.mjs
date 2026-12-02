/**
 * SLA заявок Service Desk: цели реакции и решения, паузы и индикаторы.
 *
 * Время считается по рабочему календарю; интервалы пауз (статусы «Ожидаем ответ
 * автора», «Отложена», «Ожидает запчасти или закупку») в SLA не засчитываются.
 * Цели хранятся на заявке в момент расчёта, поэтому изменение справочника
 * действует только на новые заявки.
 */

import { getDb } from './db.mjs';
import { addWorkHours, loadCalendar, workHoursBetween } from './serviceDeskWorkCalendar.mjs';

/** Состояния индикатора SLA. */
export const SLA_STATE_RUN = 'run';
export const SLA_STATE_RISK = 'risk';
export const SLA_STATE_PAUSE = 'pause';
export const SLA_STATE_VIOLATED = 'violated';
export const SLA_STATE_MET = 'met';
export const SLA_STATE_MET_LATE = 'met_late';
export const SLA_STATE_NONE = 'none';

/** Цели SLA из справочника: реакция (общая) и решения по типам заявок. */
export function readSlaGoals() {
  const rows = getDb().prepare('SELECT scope, ticket_type_code, hours FROM sd_sla_goals').all();
  const reaction = rows.find((row) => row.scope === 'reaction')?.hours ?? 4;
  const solutions = {};
  for (const row of rows) {
    if (row.scope === 'solution' && row.ticket_type_code) {
      solutions[row.ticket_type_code] = row.hours;
    }
  }
  return { reaction, solutions };
}

/** Цель решения по типу заявки: null — тип не указан или нормы нет. */
export function solutionGoalHours(typeCode) {
  if (!typeCode) return null;
  const goals = readSlaGoals();
  return goals.solutions[typeCode] ?? null;
}

/** Интервалы пауз заявки. */
export function listTicketPauses(ticketId) {
  return getDb()
    .prepare(
      'SELECT id, status_code, started_at, ended_at FROM sd_ticket_pauses WHERE ticket_id = ? ORDER BY started_at',
    )
    .all(ticketId)
    .map((row) => ({
      id: row.id,
      status_code: row.status_code,
      started_at: row.started_at,
      ended_at: row.ended_at ?? null,
    }));
}

/** Рабочее время пауз внутри отрезка: время пауз не засчитывается в SLA. */
export function pausedHours(pauses, fromIso, toIso, calendar) {
  let total = 0;
  for (const pause of pauses) {
    const start = Date.parse(pause.started_at);
    const end = Date.parse(pause.ended_at ?? toIso);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const from = new Date(Math.max(start, Date.parse(fromIso))).toISOString();
    const to = new Date(Math.min(end, Date.parse(toIso))).toISOString();
    if (Date.parse(to) <= Date.parse(from)) continue;
    total += workHoursBetween(from, to, calendar);
  }
  return total;
}

/**
 * Индикатор одной цели SLA.
 * @param {object} params — начало отсчёта, цель в часах, момент завершения и паузы
 */
export function slaStateFor({
  startIso,
  goalHours,
  nowIso,
  finishedAtIso = null,
  pauses = [],
  calendar = null,
  threshold = 0.2,
}) {
  if (!startIso || !Number.isFinite(goalHours) || goalHours <= 0) {
    return {
      state: SLA_STATE_NONE,
      goal_hours: null,
      due_at: null,
      remaining_hours: null,
      overdue_hours: 0,
    };
  }
  const workCalendar = calendar ?? loadCalendar();
  const dueAt = addWorkHours(startIso, goalHours, workCalendar);
  const pauseHours = pausedHours(pauses, startIso, finishedAtIso ?? nowIso, workCalendar);
  const endIso = finishedAtIso ?? nowIso;
  const elapsed = workHoursBetween(startIso, endIso, workCalendar) - pauseHours;
  const remaining = goalHours - elapsed;

  if (finishedAtIso) {
    return {
      state: remaining >= 0 ? SLA_STATE_MET : SLA_STATE_MET_LATE,
      goal_hours: goalHours,
      due_at: dueAt,
      remaining_hours: remaining,
      overdue_hours: remaining >= 0 ? 0 : -remaining,
    };
  }

  // Открытая пауза: таймер остановлен.
  if (pauses.some((pause) => pause.ended_at === null)) {
    return {
      state: SLA_STATE_PAUSE,
      goal_hours: goalHours,
      due_at: dueAt,
      remaining_hours: remaining,
      overdue_hours: 0,
    };
  }

  if (remaining <= 0) {
    return {
      state: SLA_STATE_VIOLATED,
      goal_hours: goalHours,
      due_at: dueAt,
      remaining_hours: remaining,
      overdue_hours: -remaining,
    };
  }

  return {
    state: remaining <= goalHours * threshold ? SLA_STATE_RISK : SLA_STATE_RUN,
    goal_hours: goalHours,
    due_at: dueAt,
    remaining_hours: remaining,
    overdue_hours: 0,
  };
}
