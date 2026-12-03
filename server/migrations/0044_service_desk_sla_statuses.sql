-- 0044_service_desk_sla_statuses.sql
-- SLA и статусы типов запросов Service Desk.
-- Ссылка заявки на статус: sd_requests.request_status_id.

-- SLA у типа запроса: время реакции и решения (число + единица), автозакрытие.
ALTER TABLE sd_request_types ADD COLUMN reaction_value INTEGER;
ALTER TABLE sd_request_types ADD COLUMN reaction_unit TEXT;
ALTER TABLE sd_request_types ADD COLUMN resolution_value INTEGER;
ALTER TABLE sd_request_types ADD COLUMN resolution_unit TEXT;
ALTER TABLE sd_request_types ADD COLUMN auto_close_days INTEGER;

-- Статусы типа запроса. next_status_ids — JSON-массив идентификаторов.
CREATE TABLE IF NOT EXISTS sd_statuses (
  id               TEXT PRIMARY KEY,
  request_type_id  TEXT NOT NULL,
  title            TEXT NOT NULL,
  sort_order       INTEGER NOT NULL DEFAULT 0,
  is_active        INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  sla_running      INTEGER NOT NULL DEFAULT 1 CHECK (sla_running IN (0, 1)),
  role             TEXT NOT NULL CHECK (role IN ('initial', 'intermediate', 'acceptance', 'final')),
  requires_comment INTEGER NOT NULL DEFAULT 0 CHECK (requires_comment IN (0, 1)),
  next_status_ids  TEXT NOT NULL DEFAULT '[]',
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sd_statuses_type ON sd_statuses (request_type_id, sort_order);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sd_statuses_title ON sd_statuses (request_type_id, title);

-- Заявка ссылается на статус своего типа.
ALTER TABLE sd_requests ADD COLUMN request_status_id TEXT;

-- SLA начальные значения по типам (по смыслу: Инцидент, Обслуживание, Изменение).
UPDATE sd_request_types SET reaction_value = 1, reaction_unit = 'hours', resolution_value = 8, resolution_unit = 'hours', auto_close_days = 3 WHERE id = 'sd-rt-bug';
UPDATE sd_request_types SET reaction_value = 4, reaction_unit = 'hours', resolution_value = 3, resolution_unit = 'days', auto_close_days = 3 WHERE id = 'sd-rt-hardware';
UPDATE sd_request_types SET reaction_value = 1, reaction_unit = 'days', resolution_value = NULL, resolution_unit = NULL, auto_close_days = 3 WHERE id = 'sd-rt-improvement';

-- Статусы: Инцидент (тип «Баг»).
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at) VALUES
  ('sd-st-bug-new',        'sd-rt-bug', 'Новая',               1, 1, 1, 'initial',      0, '["sd-st-bug-work","sd-st-bug-rejected"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-bug-work',       'sd-rt-bug', 'В работе',            2, 1, 1, 'intermediate', 1, '["sd-st-bug-waiting","sd-st-bug-acceptance","sd-st-bug-rejected"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-bug-waiting',    'sd-rt-bug', 'Ожидание инициатора', 3, 1, 0, 'intermediate', 0, '["sd-st-bug-work"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-bug-acceptance', 'sd-rt-bug', 'На приёмке',          4, 1, 1, 'acceptance',   0, '["sd-st-bug-closed","sd-st-bug-work"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-bug-closed',     'sd-rt-bug', 'Закрыта',             5, 1, 1, 'final',        0, '[]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-bug-rejected',   'sd-rt-bug', 'Отклонена',           6, 1, 1, 'final',        1, '[]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

-- Статусы: Запрос на обслуживание (тип «Работа с оргтехникой»).
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at) VALUES
  ('sd-st-hw-new',        'sd-rt-hardware', 'Новая',               1, 1, 1, 'initial',      0, '["sd-st-hw-work","sd-st-hw-rejected"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-hw-work',       'sd-rt-hardware', 'В работе',            2, 1, 1, 'intermediate', 1, '["sd-st-hw-waiting","sd-st-hw-acceptance","sd-st-hw-rejected"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-hw-waiting',    'sd-rt-hardware', 'Ожидание инициатора', 3, 1, 0, 'intermediate', 0, '["sd-st-hw-work"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-hw-acceptance', 'sd-rt-hardware', 'На приёмке',          4, 1, 1, 'acceptance',   0, '["sd-st-hw-closed","sd-st-hw-work"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-hw-closed',     'sd-rt-hardware', 'Закрыта',             5, 1, 1, 'final',        0, '[]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-hw-rejected',   'sd-rt-hardware', 'Отклонена',           6, 1, 1, 'final',        1, '[]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
-- Статусы: Запрос на изменение (тип «Доработка»).
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at) VALUES
  ('sd-st-imp-new',        'sd-rt-improvement', 'Новая',               1, 1, 1, 'initial',      0, '["sd-st-imp-approval","sd-st-imp-rejected"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-imp-approval',   'sd-rt-improvement', 'На согласовании',     2, 1, 0, 'intermediate', 0, '["sd-st-imp-approved","sd-st-imp-disagreed"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-imp-approved',   'sd-rt-improvement', 'Согласована',         3, 1, 1, 'intermediate', 0, '["sd-st-imp-work"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-imp-work',       'sd-rt-improvement', 'В работе',            4, 1, 1, 'intermediate', 1, '["sd-st-imp-waiting","sd-st-imp-testing","sd-st-imp-rejected"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-imp-waiting',    'sd-rt-improvement', 'Ожидание инициатора', 5, 1, 0, 'intermediate', 0, '["sd-st-imp-work"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-imp-testing',    'sd-rt-improvement', 'Тестирование',        6, 1, 1, 'intermediate', 0, '["sd-st-imp-acceptance","sd-st-imp-work"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-imp-acceptance', 'sd-rt-improvement', 'На приёмке',          7, 1, 1, 'acceptance',   0, '["sd-st-imp-closed","sd-st-imp-work"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-imp-closed',     'sd-rt-improvement', 'Закрыта',             8, 1, 1, 'final',        0, '[]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-imp-disagreed',  'sd-rt-improvement', 'Не согласована',      9, 1, 1, 'final',        1, '[]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-imp-rejected',   'sd-rt-improvement', 'Отклонена',          10, 1, 1, 'final',        1, '[]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

-- Существующие заявки: начальный статус своего типа (заявки без типа не меняем).
UPDATE sd_requests SET request_status_id = (
  SELECT s.id FROM sd_statuses s
   WHERE s.request_type_id = sd_requests.request_type_id AND s.role = 'initial'
   LIMIT 1
)
WHERE request_type_id IS NOT NULL;
