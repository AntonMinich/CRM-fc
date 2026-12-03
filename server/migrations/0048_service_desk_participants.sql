-- 0048_service_desk_participants.sql
-- Заявка Service Desk: исполнитель («кто взял в работу») и наблюдатели.

ALTER TABLE sd_requests ADD COLUMN assignee_user_id TEXT;

CREATE INDEX IF NOT EXISTS idx_sd_requests_assignee ON sd_requests (assignee_user_id, created_at DESC);

-- Наблюдатели заявки: один пользователь — не более одной записи на заявку.
CREATE TABLE IF NOT EXISTS sd_request_observers (
  request_id TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (request_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_sd_request_observers_request ON sd_request_observers (request_id, created_at);
