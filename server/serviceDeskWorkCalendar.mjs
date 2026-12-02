/**
 * Рабочее время и рабочий календарь Service Desk.
 *
 * Часовой пояс — Минск (UTC+3 без перехода на летнее время), поэтому локальное
 * время считается простым сдвигом. Рабочие дни и часы берутся из настроек,
 * исключения (нерабочие дни и рабочие дни с нестандартным временем) — из
 * таблицы sd_calendar_exceptions.
 *
 * Функции расчёта — чистые: календарь передаётся параметром, что позволяет
 * тестировать их без базы данных.
 */

import { getDb } from './db.mjs';

/** Сдвиг часового пояса Минска от UTC в минутах. */
export const MINSK_OFFSET_MINUTES = 180;

/** Рабочий день по умолчанию: 09:00–17:30 без обеденного перерыва. */
export const DEFAULT_WORKDAY_START_MINUTES = 9 * 60;
export const DEFAULT_WORKDAY_END_MINUTES = 17 * 60 + 30;

/** Рабочие дни по умолчанию: понедельник–пятница. */
export const DEFAULT_WEEKDAYS = [1, 2, 3, 4, 5];

const MS_IN_MINUTE = 60 * 1000;
const MS_IN_DAY = 24 * 60 * MS_IN_MINUTE;

/** Время «ЧЧ:ММ» в минутах от начала суток. */
export function parseHhMm(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value ?? '').trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** Минуты от начала суток в «ЧЧ:ММ». */
export function formatHhMm(minutes) {
  const value = Math.max(0, Math.round(minutes));
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

/** Календарь по умолчанию: без настроек и исключений. */
export function defaultCalendar() {
  return {
    workdayStart: DEFAULT_WORKDAY_START_MINUTES,
    workdayEnd: DEFAULT_WORKDAY_END_MINUTES,
    weekdays: new Set(DEFAULT_WEEKDAYS),
    /** Ключ — дата «ГГГГ-ММ-ДД», значение — { kind, start, end }. */
    exceptions: new Map(),
  };
}

/** Календарь из настроек и исключений (без обращения к базе). */
export function buildCalendar({ workday, weekdays, exceptions } = {}) {
  const calendar = defaultCalendar();
  const start = parseHhMm(workday?.start);
  const end = parseHhMm(workday?.end);
  if (start !== null) calendar.workdayStart = start;
  if (end !== null) calendar.workdayEnd = end;
  if (Array.isArray(weekdays) && weekdays.length > 0) {
    calendar.weekdays = new Set(
      weekdays.map((day) => Number(day)).filter((day) => day >= 0 && day <= 6),
    );
  }
  for (const item of exceptions ?? []) {
    calendar.exceptions.set(item.date, {
      kind: item.kind,
      start: item.start_time ? parseHhMm(item.start_time) : null,
      end: item.end_time ? parseHhMm(item.end_time) : null,
    });
  }
  return calendar;
}

/** Рабочий календарь из базы: настройки рабочего дня и исключения. */
export function loadCalendar() {
  const db = getDb();
  const rows = db.prepare('SELECT key, value_json FROM sd_settings').all();
  const settings = new Map(rows.map((row) => [row.key, row.value_json]));
  const readJson = (key) => {
    const raw = settings.get(key);
    if (raw === undefined) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  };
  const exceptions = db
    .prepare('SELECT date, kind, start_time, end_time FROM sd_calendar_exceptions')
    .all();
  return buildCalendar({
    workday: readJson('workday'),
    weekdays: readJson('weekdays'),
    exceptions,
  });
}

/** Локальные части момента в Минске: дата, день недели и минуты от начала суток. */
export function localParts(ms) {
  const local = new Date(ms + MINSK_OFFSET_MINUTES * MS_IN_MINUTE);
  return {
    year: local.getUTCFullYear(),
    month: local.getUTCMonth() + 1,
    day: local.getUTCDate(),
    weekday: local.getUTCDay(),
    minutes: local.getUTCHours() * 60 + local.getUTCMinutes(),
  };
}

/** Дата «ГГГГ-ММ-ДД» момента в Минске. */
export function localDateKey(ms) {
  const parts = localParts(ms);
  const pad = (value) => String(value).padStart(2, '0');
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

/** Начало локальных суток в миллисекундах UTC. */
export function localDayStart(ms) {
  const parts = localParts(ms);
  const localMidnight = Date.UTC(parts.year, parts.month - 1, parts.day);
  return localMidnight - MINSK_OFFSET_MINUTES * MS_IN_MINUTE;
}

/** Рабочие интервалы суток: пустой список — день нерабочий. */
export function workIntervals(dayStartMs, calendar = defaultCalendar()) {
  const key = localDateKey(dayStartMs);
  const exception = calendar.exceptions.get(key);
  if (exception?.kind === 'off') return [];
  if (exception?.kind === 'work') {
    const start = exception.start ?? calendar.workdayStart;
    const end = exception.end ?? calendar.workdayEnd;
    return start < end ? [[dayStartMs + start * MS_IN_MINUTE, dayStartMs + end * MS_IN_MINUTE]] : [];
  }
  const { weekday } = localParts(dayStartMs);
  if (!calendar.weekdays.has(weekday)) return [];
  return [
    [
      dayStartMs + calendar.workdayStart * MS_IN_MINUTE,
      dayStartMs + calendar.workdayEnd * MS_IN_MINUTE,
    ],
  ];
}

/** Момент внутри рабочего времени. */
export function isWorkTime(iso, calendar = defaultCalendar()) {
  const ms = Date.parse(iso ?? '');
  if (!Number.isFinite(ms)) return false;
  return workIntervals(localDayStart(ms), calendar).some(([start, end]) => ms >= start && ms < end);
}

/** Ближайший рабочий момент: если момент рабочий — он сам, иначе начало следующего интервала. */
export function nextWorkMoment(iso, calendar = defaultCalendar()) {
  const ms = Date.parse(iso ?? '');
  if (!Number.isFinite(ms)) return null;
  let dayStart = localDayStart(ms);
  // Поиск в пределах двух лет: календарь не может быть пустым надолго.
  for (let day = 0; day < 730; day += 1) {
    for (const [start, end] of workIntervals(dayStart, calendar)) {
      if (ms < start) return new Date(start).toISOString();
      if (ms < end) return new Date(ms).toISOString();
    }
    dayStart += MS_IN_DAY;
  }
  return null;
}

/**
 * Добавить рабочие часы к моменту. Если момент вне рабочего времени, отсчёт
 * начинается с ближайшего рабочего момента.
 */
export function addWorkHours(iso, hours, calendar = defaultCalendar()) {
  const start = nextWorkMoment(iso, calendar);
  if (start === null) return null;
  let remaining = Math.round(hours * 60) * MS_IN_MINUTE;
  if (remaining <= 0) return start;

  let cursor = Date.parse(start);
  let dayStart = localDayStart(cursor);
  for (let day = 0; day < 730; day += 1) {
    for (const [intervalStart, intervalEnd] of workIntervals(dayStart, calendar)) {
      if (intervalEnd <= cursor) continue;
      const from = Math.max(intervalStart, cursor);
      const available = intervalEnd - from;
      if (available >= remaining) return new Date(from + remaining).toISOString();
      remaining -= available;
      cursor = intervalEnd;
    }
    dayStart += MS_IN_DAY;
  }
  return null;
}

/** Рабочее время между двумя моментами в часах (с учётом календаря и исключений). */
export function workHoursBetween(fromIso, toIso, calendar = defaultCalendar()) {
  const from = Date.parse(fromIso ?? '');
  const to = Date.parse(toIso ?? '');
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return 0;

  let total = 0;
  let dayStart = localDayStart(from);
  for (let day = 0; day < 730 && dayStart < to; day += 1) {
    for (const [intervalStart, intervalEnd] of workIntervals(dayStart, calendar)) {
      const overlapStart = Math.max(intervalStart, from);
      const overlapEnd = Math.min(intervalEnd, to);
      if (overlapEnd > overlapStart) total += overlapEnd - overlapStart;
    }
    dayStart += MS_IN_DAY;
  }
  return total / (60 * MS_IN_MINUTE);
}

