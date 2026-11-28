-- 0014_tasks_cancelled.sql
-- Отмена задачи: статус 'cancelled'. CHECK-ограничение SQLite изменить на месте
-- нельзя, поэтому таблица пересоздаётся: данные переносятся без потерь.
CREATE TABLE tasks_new (
  id                   TEXT PRIMARY KEY,
  title                TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  description          TEXT CHECK (description IS NULL OR length(description) <= 1000),
  due_at               TEXT NOT NULL,
  responsible_user_id  TEXT NOT NULL REFERENCES users (id),
  status               TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'cancelled')),
  completed_at         TEXT,
  interaction_id       TEXT REFERENCES interactions (id) ON DELETE SET NULL,
  client_id            TEXT REFERENCES clients (id) ON DELETE SET NULL,
  supplier_id          TEXT REFERENCES suppliers (id) ON DELETE SET NULL,
  created_by_user_id   TEXT REFERENCES users (id),
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL
);

INSERT INTO tasks_new (
  id, title, description, due_at, responsible_user_id, status, completed_at,
  interaction_id, client_id, supplier_id, created_by_user_id, created_at, updated_at
)
SELECT
  id, title, description, due_at, responsible_user_id, status, completed_at,
  interaction_id, client_id, supplier_id, created_by_user_id, created_at, updated_at
FROM tasks;

DROP TABLE tasks;
ALTER TABLE tasks_new RENAME TO tasks;

CREATE INDEX idx_tasks_responsible ON tasks (responsible_user_id, status, due_at);
CREATE INDEX idx_tasks_due ON tasks (due_at);