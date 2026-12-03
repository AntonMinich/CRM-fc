-- 0047_service_desk_request_history.sql
-- История действий по заявке Service Desk: только чтение, от новых к старым.

CREATE TABLE IF NOT EXISTS sd_request_history (
  id          TEXT PRIMARY KEY,
  request_id  TEXT NOT NULL,
  user_id     TEXT,
  action      TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sd_request_history_request ON sd_request_history (request_id, created_at DESC);
