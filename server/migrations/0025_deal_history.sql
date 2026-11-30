-- 0025_deal_history.sql
-- Журнал изменений сделки: одна запись на действие, изменения — списком (JSON).
-- Значения полей хранятся уже в читаемом виде на момент действия, поэтому
-- переименование клиента или поставщика задним числом историю не меняет.
-- Для сделок, созданных до внедрения, история не восстанавливается.

CREATE TABLE deal_history (
  id           TEXT PRIMARY KEY,
  deal_id      TEXT NOT NULL REFERENCES deals (id) ON DELETE CASCADE,
  user_id      TEXT REFERENCES users (id),
  created_at   TEXT NOT NULL,
  action       TEXT NOT NULL,
  description  TEXT NOT NULL,
  changes_json TEXT NOT NULL DEFAULT '[]'
);

CREATE INDEX idx_deal_history_deal ON deal_history (deal_id, created_at DESC);
