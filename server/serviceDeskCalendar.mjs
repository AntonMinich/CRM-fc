/**
 * Рабочий календарь Service Desk: настройки рабочего времени, исключения и
 * расчёты рабочего времени. Единственный источник правил календаря.
 */

import { randomUUID } from 'node:crypto';

import { getDb } from './db.mjs';
import { insertDictionaryLog } from './serviceDeskRepository.mjs';

/** Часовой пояс календаря: Europe/Minsk (UTC+3 круглый год). */
export const CALENDAR_TIMEZONE = 'Europe/Minsk';
const TZ_OFFSET_MS = 3 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Годы, для которых праздники и переносы заданы записями в базе. */
const STORED_YEARS = new Set(['2026', '2027']);

/** Праздники с фиксированной датой: для остальных годов генерируются правилом. */
const FIXED_HOLIDAYS = [
  ['01-01', 'Новый год'],
  ['01-02', 'Новый год'],
  ['01-07', 'Рождество Христово (православное)'],
  ['03-08', 'День женщин'],
  ['05-01', 'Праздник труда'],
  ['05-09', 'День Победы'],
  ['07-03', 'День Независимости Республики Беларусь'],
  ['11-07', 'День Октябрьской революции'],
  ['12-25', 'Рождество Христово (католическое)'],
];

/** Дата YYYY-MM-DD по часовому поясу календаря. */
function localDateOf(moment) {
  return new Date(new Date(moment).getTime() + TZ_OFFSET_MS).toISOString().slice(0, 10);
}

/** Минуты от начала суток по часовому поясу календаря. */
function localMinutesOf(moment) {
  const local = new Date(new Date(moment).getTime() + TZ_OFFSET_MS);
  return local.getUTCHours() * 60 + local.getUTCMinutes();
}

/** ISO-номер дня недели (1 — понедельник, 7 — воскресенье). */
function isoWeekday(date) {
  const day = new Date(`${date}T00:00:00.000Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

/** Минуты от начала суток из «HH:MM». */
function parseTime(value) {
  const [h, m] = String(value ?? '0:0').split(':').map((part) => Number.parseInt(part, 10));
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

/** Момент начала суток даты в часовом поясе календаря (мс). */
function dayStartMs(date) {
  return new Date(`${date}T00:00:00.000Z`).getTime() - TZ_OFFSET_MS;
}

/** Следующая дата YYYY-MM-DD. */
function nextDate(date) {
  return new Date(new Date(`${date}T00:00:00.000Z`).getTime() + DAY_MS).toISOString().slice(0, 10);
}

/** Настройки рабочего времени. */
export function getCalendarSettings() {
  const row = getDb().prepare('SELECT * FROM sd_work_calendar_settings WHERE id = 1').get();
  const workdays = String(row?.workdays ?? '1,2,3,4,5')
    .split(',')
    .map((part) => Number.parseInt(part, 10))
    .filter((n) => n >= 1 && n <= 7);
  return {
    workdays,
    dayStart: row?.day_start ?? '09:00',
    dayEnd: row?.day_end ?? '18:00',
    timezone: CALENDAR_TIMEZONE,
  };
}

/** Сохранение настроек рабочего времени. */
export function updateCalendarSettings({ workdays, dayStart, dayEnd }, userId) {
  getDb()
    .prepare(
      'UPDATE sd_work_calendar_settings SET workdays = ?, day_start = ?, day_end = ?, updated_at = ? WHERE id = 1',
    )
    .run(workdays.join(','), dayStart, dayEnd, new Date().toISOString());
  insertDictionaryLog(getDb(), {
    entity: 'calendar',
    userId,
    action: 'update',
    description: 'Изменено рабочее время календаря',
  });
  return getCalendarSettings();
}

/** Строка исключения -> объект для API. */
function toException(row, generated = false) {
  return {
    id: row.id,
    date: row.date,
    kind: row.kind,
    title: row.title,
    is_system: generated ? true : row.is_system === 1,
    is_active: generated ? true : row.is_active === 1,
    generated,
  };
}

/** Праздники с фиксированной датой для года без заданных записей. */
function generatedHolidays(year) {
  if (STORED_YEARS.has(String(year))) return [];
  return FIXED_HOLIDAYS.map(([md, title]) => ({
    id: `gen-${year}-${md.replace('-', '')}`,
    date: `${year}-${md}`,
    kind: 'holiday',
    title,
  }));
}

/** Исключения года: заданные записи и сгенерированные праздники. */
export function listCalendarExceptions(year) {
  const stored = getDb()
    .prepare('SELECT * FROM sd_work_calendar_exceptions WHERE date LIKE ? ORDER BY date, id')
    .all(`${year}-%`)
    .map((row) => toException(row));
  const generated = generatedHolidays(year).map((row) => toException(row, true));
  return [...stored, ...generated].sort((a, b) => a.date.localeCompare(b.date));
}

/** Есть ли для года заданные Радуница и переносы. */
export function calendarYearSeeded(year) {
  return STORED_YEARS.has(String(year));
}

/** Карта исключений года: дата -> тип (только учитываемые). */
function exceptionMap(year) {
  const map = new Map();
  for (const item of listCalendarExceptions(year)) {
    if (item.is_active) map.set(item.date, item.kind);
  }
  return map;
}

/** Дата рабочая: сначала дни недели, затем исключения. */
export function isWorkingDay(date) {
  const kind = exceptionMap(Number(date.slice(0, 4))).get(date);
  if (kind === 'holiday') return false;
  if (kind === 'workday') return true;
  return getCalendarSettings().workdays.includes(isoWeekday(date));
}

/** Рабочий интервал дня в минутах от начала суток; null — день нерабочий. */
export function workingInterval(date) {
  if (!isWorkingDay(date)) return null;
  const settings = getCalendarSettings();
  const start = parseTime(settings.dayStart);
  const end = parseTime(settings.dayEnd);
  return end > start ? { start, end } : null;
}

/** Ближайший следующий рабочий день после даты. */
function nextWorkingDate(date) {
  let cursor = date;
  for (let i = 0; i < 4000; i += 1) {
    cursor = nextDate(cursor);
    if (isWorkingDay(cursor)) return cursor;
  }
  return date;
}

/** Добавить рабочие минуты к моменту (ISO). */
function addWorkingMinutes(moment, minutes) {
  let remaining = Math.round(minutes);
  let cursor = new Date(moment).getTime();
  for (let guard = 0; remaining > 0 && guard < 4000; guard += 1) {
    const date = localDateOf(cursor);
    const interval = workingInterval(date);
    if (!interval) {
      cursor = dayStartMs(nextWorkingDate(date));
      continue;
    }
    const startMs = dayStartMs(date) + interval.start * MINUTE_MS;
    const endMs = dayStartMs(date) + interval.end * MINUTE_MS;
    if (cursor < startMs) cursor = startMs;
    if (cursor >= endMs) {
      cursor = dayStartMs(nextWorkingDate(date));
      continue;
    }
    const available = (endMs - cursor) / MINUTE_MS;
    if (available >= remaining) {
      cursor += remaining * MINUTE_MS;
      remaining = 0;
    } else {
      remaining -= available;
      cursor = dayStartMs(nextWorkingDate(date));
    }
  }
  return new Date(cursor).toISOString();
}

/** Добавить рабочие дни к моменту, сохраняя время суток в рабочем интервале. */
function addWorkingDays(moment, days) {
  const settings = getCalendarSettings();
  let date = localDateOf(moment);
  for (let i = 0; i < Math.round(days); i += 1) date = nextWorkingDate(date);
  const interval = workingInterval(date) ?? {
    start: parseTime(settings.dayStart),
    end: parseTime(settings.dayEnd),
  };
  const minutes = Math.min(Math.max(localMinutesOf(moment), interval.start), interval.end);
  return new Date(dayStartMs(date) + minutes * MINUTE_MS).toISOString();
}

/** Добавить N рабочих часов или дней к моменту. */
export function addWorkingTime(moment, value, unit) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return moment;
  if (unit === 'days') return addWorkingDays(moment, amount);
  return addWorkingMinutes(moment, amount * 60);
}

/** Рабочее время между моментами в миллисекундах. */
export function workingTimeBetween(from, to) {
  const fromMs = new Date(from).getTime();
  const toMs = new Date(to).getTime();
  if (!(toMs > fromMs)) return 0;
  let total = 0;
  let date = localDateOf(fromMs);
  const lastDate = localDateOf(toMs);
  for (let guard = 0; date <= lastDate && guard < 4000; guard += 1) {
    const interval = workingInterval(date);
    if (interval) {
      const overlapStart = Math.max(fromMs, dayStartMs(date) + interval.start * MINUTE_MS);
      const overlapEnd = Math.min(toMs, dayStartMs(date) + interval.end * MINUTE_MS);
      if (overlapEnd > overlapStart) total += overlapEnd - overlapStart;
    }
    date = nextDate(date);
  }
  return total;
}

/** Даты периода включительно. */
export function dateRange(from, to) {
  const dates = [];
  let cursor = from;
  for (let guard = 0; cursor <= to && guard < 4000; guard += 1) {
    dates.push(cursor);
    cursor = nextDate(cursor);
  }
  return dates;
}

/** Добавление исключений (одна запись на каждый день периода). */
export function createCalendarExceptions({ dates, kind, title }, userId) {
  const db = getDb();
  const now = new Date().toISOString();
  for (const date of dates) {
    if (db.prepare('SELECT id FROM sd_work_calendar_exceptions WHERE date = ?').get(date)) {
      return { status: 'duplicate', date };
    }
  }
  for (const date of dates) {
    db.prepare(
      `INSERT INTO sd_work_calendar_exceptions (id, date, kind, title, is_system, is_active, created_at, created_by)
       VALUES (?, ?, ?, ?, 0, 1, ?, ?)`,
    ).run(randomUUID(), date, kind, title, now, userId ?? null);
  }
  insertDictionaryLog(db, {
    entity: 'calendar',
    userId,
    action: 'create',
    description: `Добавлены исключения календаря (${dates.length})`,
  });
  return { status: 'ok' };
}

/** Правка исключения: название, тип, признак «учитывать». */
export function updateCalendarException(id, patch, userId) {
  const current = getDb().prepare('SELECT * FROM sd_work_calendar_exceptions WHERE id = ?').get(id);
  if (!current) return { status: 'not_found' };
  getDb()
    .prepare('UPDATE sd_work_calendar_exceptions SET kind = ?, title = ?, is_active = ? WHERE id = ?')
    .run(
      patch.kind ?? current.kind,
      patch.title ?? current.title,
      patch.isActive === undefined ? current.is_active : patch.isActive ? 1 : 0,
      id,
    );
  insertDictionaryLog(getDb(), {
    entity: 'calendar',
    entityId: id,
    userId,
    action: patch.isActive === false ? 'deactivate' : 'update',
    description: `Изменено исключение календаря «${current.date}»`,
  });
  return { status: 'ok' };
}

/** Удаление исключения. */
export function deleteCalendarException(id, userId) {
  const current = getDb().prepare('SELECT * FROM sd_work_calendar_exceptions WHERE id = ?').get(id);
  if (!current) return { status: 'not_found' };
  getDb().prepare('DELETE FROM sd_work_calendar_exceptions WHERE id = ?').run(id);
  insertDictionaryLog(getDb(), {
    entity: 'calendar',
    entityId: id,
    userId,
    action: 'delete',
    description: `Удалено исключение календаря «${current.date}»`,
  });
  return { status: 'ok' };
}
