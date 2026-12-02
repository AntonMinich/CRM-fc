-- 0041_service_desk_dictionaries.sql
-- Справочники Service Desk, цели SLA, настройки, рабочий календарь и журнал.

-- Значения справочников: типы, статусы, платформы, разделы, оборудование, виды работ.
CREATE TABLE IF NOT EXISTS sd_catalog_items (
  id          TEXT PRIMARY KEY,
  kind        TEXT NOT NULL,
  code        TEXT NOT NULL,
  title       TEXT NOT NULL,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  meta_json   TEXT NOT NULL DEFAULT '{}',
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sd_catalog_kind_code ON sd_catalog_items (kind, code);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sd_catalog_kind_title ON sd_catalog_items (kind, title);

-- Цепочки рабочих статусов по типам заявок: задаются данными, в интерфейсе не редактируются.
CREATE TABLE IF NOT EXISTS sd_status_chains (
  id               TEXT PRIMARY KEY,
  ticket_type_code TEXT NOT NULL,
  position         INTEGER NOT NULL,
  status_code      TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sd_chain_type_pos ON sd_status_chains (ticket_type_code, position);

-- Цели SLA: реакция (общая) и решение (по типу заявки).
CREATE TABLE IF NOT EXISTS sd_sla_goals (
  id               TEXT PRIMARY KEY,
  scope            TEXT NOT NULL CHECK (scope IN ('reaction', 'solution')),
  ticket_type_code TEXT,
  hours            REAL NOT NULL,
  updated_at       TEXT NOT NULL
);

-- Настройки раздела: рабочий день, часовой пояс, порог риска нарушения SLA.
CREATE TABLE IF NOT EXISTS sd_settings (
  key        TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Исключения рабочего календаря: нерабочие дни и рабочие дни с нестандартным временем.
CREATE TABLE IF NOT EXISTS sd_calendar_exceptions (
  id         TEXT PRIMARY KEY,
  date       TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('off', 'work')),
  start_time TEXT,
  end_time   TEXT,
  title      TEXT NOT NULL DEFAULT '',
  source     TEXT NOT NULL DEFAULT 'Вручную',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sd_calendar_date ON sd_calendar_exceptions (date);

-- Журнал изменений справочников, календаря и проектов: кто, когда, было, стало.
CREATE TABLE IF NOT EXISTS sd_journal (
  id           TEXT PRIMARY KEY,
  entity       TEXT NOT NULL,
  entity_id    TEXT,
  user_id      TEXT,
  action       TEXT NOT NULL,
  description  TEXT NOT NULL,
  changes_json TEXT NOT NULL DEFAULT '[]',
  created_at   TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sd_journal_created ON sd_journal (created_at DESC);
