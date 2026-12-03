-- 0043_service_desk_calendar.sql
-- Рабочий календарь Service Desk: настройки рабочего времени и исключения.
-- Рабочие дни недели хранятся строкой ISO-номеров (1 — понедельник, 7 — воскресенье).

CREATE TABLE IF NOT EXISTS sd_work_calendar_settings (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  workdays   TEXT NOT NULL DEFAULT '1,2,3,4,5',
  day_start  TEXT NOT NULL DEFAULT '09:00',
  day_end    TEXT NOT NULL DEFAULT '18:00',
  updated_at TEXT NOT NULL
);

INSERT INTO sd_work_calendar_settings (id, workdays, day_start, day_end, updated_at)
VALUES (1, '1,2,3,4,5', '09:00', '18:00', '2026-01-01T00:00:00.000Z');

-- Исключения календаря: выходной или рабочий день на конкретную дату.
CREATE TABLE IF NOT EXISTS sd_work_calendar_exceptions (
  id         TEXT PRIMARY KEY,
  date       TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('holiday', 'workday')),
  title      TEXT NOT NULL,
  is_system  INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0, 1)),
  is_active  INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  created_by TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sd_work_calendar_exceptions_date ON sd_work_calendar_exceptions (date);

-- Начальные системные записи: 2026 год.
INSERT INTO sd_work_calendar_exceptions (id, date, kind, title, is_system, is_active, created_at) VALUES
  ('sd-cal-2026-0101', '2026-01-01', 'holiday', 'Новый год', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2026-0102', '2026-01-02', 'holiday', 'Новый год', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2026-0107', '2026-01-07', 'holiday', 'Рождество Христово (православное)', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2026-0308', '2026-03-08', 'holiday', 'День женщин', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2026-0420', '2026-04-20', 'holiday', 'Перенос рабочего дня на 25.04', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2026-0421', '2026-04-21', 'holiday', 'Радуница', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2026-0425', '2026-04-25', 'workday', 'Рабочий день (перенос с 20.04)', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2026-0501', '2026-05-01', 'holiday', 'Праздник труда', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2026-0509', '2026-05-09', 'holiday', 'День Победы', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2026-0703', '2026-07-03', 'holiday', 'День Независимости Республики Беларусь', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2026-1107', '2026-11-07', 'holiday', 'День Октябрьской революции', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2026-1225', '2026-12-25', 'holiday', 'Рождество Христово (католическое)', 1, 1, '2026-01-01T00:00:00.000Z');

-- Начальные системные записи: 2027 год.
INSERT INTO sd_work_calendar_exceptions (id, date, kind, title, is_system, is_active, created_at) VALUES
  ('sd-cal-2027-0101', '2027-01-01', 'holiday', 'Новый год', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2027-0102', '2027-01-02', 'holiday', 'Новый год', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2027-0107', '2027-01-07', 'holiday', 'Рождество Христово (православное)', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2027-0308', '2027-03-08', 'holiday', 'День женщин', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2027-0501', '2027-05-01', 'holiday', 'Праздник труда', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2027-0508', '2027-05-08', 'workday', 'Рабочий день (перенос с 10.05)', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2027-0509', '2027-05-09', 'holiday', 'День Победы', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2027-0510', '2027-05-10', 'holiday', 'Перенос рабочего дня на 08.05', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2027-0511', '2027-05-11', 'holiday', 'Радуница', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2027-0703', '2027-07-03', 'holiday', 'День Независимости Республики Беларусь', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2027-1107', '2027-11-07', 'holiday', 'День Октябрьской революции', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('sd-cal-2027-1225', '2027-12-25', 'holiday', 'Рождество Христово (католическое)', 1, 1, '2026-01-01T00:00:00.000Z');
