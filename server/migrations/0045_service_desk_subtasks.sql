-- 0045_service_desk_subtasks.sql
-- Подзадачи заявки: один уровень вложенности, свой ответственный и статус.

CREATE TABLE IF NOT EXISTS sd_subtasks (
  id                  TEXT PRIMARY KEY,
  ticket_id           TEXT NOT NULL,
  title               TEXT NOT NULL,
  description         TEXT NOT NULL DEFAULT '',
  responsible_user_id TEXT NOT NULL,
  status              TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'in_progress', 'done', 'cancelled')),
  planned_due_at      TEXT,
  closed_at           TEXT,
  created_by_user_id  TEXT,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sd_subtasks_ticket ON sd_subtasks (ticket_id, created_at);
CREATE INDEX IF NOT EXISTS idx_sd_subtasks_responsible ON sd_subtasks (responsible_user_id, status);
