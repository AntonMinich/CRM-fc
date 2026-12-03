-- 0041_service_desk_request_types.sql
-- Справочник «Типы запросов» Service Desk и ссылка на него у шаблонов направлений.
-- Тип запроса у шаблона необязателен (может быть пустым); для «Иное» не используется.

CREATE TABLE IF NOT EXISTS sd_request_types (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active  INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Название типа уникально; без учёта регистра и пробелов проверяет сервер.
CREATE UNIQUE INDEX IF NOT EXISTS idx_sd_request_types_title ON sd_request_types (title);

-- Ссылка шаблона на тип запроса: пустое значение означает «не выбран».
ALTER TABLE sd_templates ADD COLUMN request_type_id TEXT;

-- Начальные данные: типы запросов в порядке отображения.
INSERT INTO sd_request_types (id, title, sort_order, is_active, created_at, updated_at) VALUES
  ('sd-rt-feature',     'Разработка нового функционала', 1, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-rt-improvement', 'Доработка',                     2, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-rt-bug',         'Баг',                           3, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-rt-hardware',    'Работа с оргтехникой',          4, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
