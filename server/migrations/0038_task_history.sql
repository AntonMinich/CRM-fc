-- 0038_task_history.sql
-- Журнал работы с задачей: создание, изменения, выполнение, отмена.

CREATE TABLE IF NOT EXISTS task_history (
  id            TEXT PRIMARY KEY,
  task_id       TEXT NOT NULL,
  user_id       TEXT,
  action        TEXT NOT NULL,
  description   TEXT NOT NULL,
  changes_json  TEXT NOT NULL DEFAULT '[]',
  created_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_task_history_task ON task_history (task_id, created_at DESC);
