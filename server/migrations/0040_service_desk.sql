-- 0040_service_desk.sql
-- Service Desk, первый этап: направления, шаблоны, заявки и вложения заявок.
-- Названия таблиц отличаются от служебных таблиц других разделов, чтобы не
-- пересекаться с ними; пользовательские признаки не добавляются.

CREATE TABLE IF NOT EXISTS sd_directions (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  icon        TEXT NOT NULL DEFAULT 'info',
  sort_order  INTEGER NOT NULL DEFAULT 0,
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sd_directions_title ON sd_directions (title);

CREATE TABLE IF NOT EXISTS sd_templates (
  id           TEXT PRIMARY KEY,
  direction_id TEXT NOT NULL,
  title        TEXT NOT NULL,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  is_active    INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sd_templates_direction ON sd_templates (direction_id, sort_order);

-- Название шаблона уникально внутри направления.
CREATE UNIQUE INDEX IF NOT EXISTS idx_sd_templates_title ON sd_templates (direction_id, title);

-- Заявка: номер сквозной, статус на этом этапе только «Новая».
CREATE TABLE IF NOT EXISTS sd_requests (
  id                TEXT PRIMARY KEY,
  number            INTEGER NOT NULL,
  title             TEXT NOT NULL,
  description       TEXT NOT NULL DEFAULT '',
  direction_id      TEXT NOT NULL,
  status_code       TEXT NOT NULL DEFAULT 'new',
  initiator_user_id TEXT NOT NULL,
  created_at        TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sd_requests_number ON sd_requests (number);
CREATE INDEX IF NOT EXISTS idx_sd_requests_initiator ON sd_requests (initiator_user_id, created_at DESC);

-- Вложения заявки: файл хранится в базе, лимитов размера и типа нет.
CREATE TABLE IF NOT EXISTS sd_request_files (
  id         TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  file_name  TEXT NOT NULL,
  mime_type  TEXT NOT NULL DEFAULT 'application/octet-stream',
  size       INTEGER NOT NULL,
  content    BLOB NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sd_request_files_request ON sd_request_files (request_id, created_at);

-- Журнал изменений справочников: кто, когда, что было и что стало.
CREATE TABLE IF NOT EXISTS sd_dictionary_log (
  id           TEXT PRIMARY KEY,
  entity       TEXT NOT NULL,
  entity_id    TEXT,
  user_id      TEXT,
  action       TEXT NOT NULL,
  description  TEXT NOT NULL,
  changes_json TEXT NOT NULL DEFAULT '[]',
  created_at   TEXT NOT NULL
);

-- Начальные данные: направления в порядке отображения.
INSERT INTO sd_directions (id, title, description, icon, sort_order, is_active, created_at, updated_at) VALUES
  ('sd-dir-hardware', 'Оргтехника',        'Принтер, ПК, телефон',      'service-desk', 1, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-dir-1c',       '1С',                'Учётная система',           'card',         2, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-dir-partner',  'ЛК Партнера',       'Личный кабинет Партнера',   'crm',          3, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-dir-admin',    'ЛК Администратор',  'Кабинет администратора',    'tasks',        4, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-dir-client',   'ЛК Клиента',        'Личный кабинет Клиента',    'home',         5, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-dir-other',    'Другое',            'Если не нашли нужное',      'info',         6, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

-- Начальные данные: шаблоны направлений (последним в списке всегда «Иное»).
INSERT INTO sd_templates (id, direction_id, title, sort_order, is_active, created_at, updated_at) VALUES
  ('sd-tpl-hw-1', 'sd-dir-hardware', 'Заправка или замена картриджа',      1, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-hw-2', 'sd-dir-hardware', 'Не печатает принтер или МФУ',        2, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-hw-3', 'sd-dir-hardware', 'Не включается компьютер',            3, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-hw-4', 'sd-dir-hardware', 'Нет интернета или сети',             4, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-hw-5', 'sd-dir-hardware', 'Проблема с телефоном',               5, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-hw-6', 'sd-dir-hardware', 'Нужна новая техника или замена',     6, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-1c-1', 'sd-dir-1c', 'Не удаётся войти в 1С',                     1, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-1c-2', 'sd-dir-1c', 'Нет доступа или прав',                     2, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-1c-3', 'sd-dir-1c', 'Ошибка в документе или отчёте',            3, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-1c-4', 'sd-dir-1c', 'Неверные данные в учёте',                  4, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-1c-5', 'sd-dir-1c', '1С работает медленно или зависает',        5, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-1c-6', 'sd-dir-1c', 'Нужен новый отчёт или доработка',          6, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

INSERT INTO sd_templates (id, direction_id, title, sort_order, is_active, created_at, updated_at) VALUES
  ('sd-tpl-pt-1', 'sd-dir-partner', 'Не удаётся войти или восстановить доступ',        1, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-pt-2', 'sd-dir-partner', 'Ошибка при работе в разделе',                     2, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-pt-3', 'sd-dir-partner', 'Неверные данные в кабинете',                     3, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-pt-4', 'sd-dir-partner', 'Не приходят уведомления',                       4, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-pt-5', 'sd-dir-partner', 'Нужна новая функция или доработка',              5, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-ad-1', 'sd-dir-admin', 'Не удаётся войти или восстановить доступ',          1, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-ad-2', 'sd-dir-admin', 'Ошибка при управлении пользователями или данными',  2, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-ad-3', 'sd-dir-admin', 'Неверные данные в кабинете',                       3, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-ad-4', 'sd-dir-admin', 'Нужна новая функция или доработка',                4, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-cl-1', 'sd-dir-client', 'Не удаётся войти или восстановить доступ',         1, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-cl-2', 'sd-dir-client', 'Ошибка при работе в разделе',                      2, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-cl-3', 'sd-dir-client', 'Неверные данные в кабинете',                      3, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-cl-4', 'sd-dir-client', 'Не приходят уведомления',                        4, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-tpl-cl-5', 'sd-dir-client', 'Нужна новая функция или доработка',               5, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
