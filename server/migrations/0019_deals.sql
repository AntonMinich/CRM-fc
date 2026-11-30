-- 0019_deals.sql
-- Сделки CRM: наименование, клиент, менеджер, тип CRM и статус (столбец канбана).
-- Создаётся только новая таблица; существующие данные не затрагиваются.

CREATE TABLE IF NOT EXISTS deals (
  id              TEXT PRIMARY KEY,
  title           TEXT NOT NULL
                    CHECK (length(trim(title)) > 0 AND length(title) <= 30),
  client_id       TEXT NOT NULL REFERENCES clients (id),
  manager_user_id TEXT NOT NULL REFERENCES users (id),
  crm_type        TEXT NOT NULL CHECK (crm_type IN ('auto', 'other')),
  status          TEXT NOT NULL CHECK (length(trim(status)) > 0),
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);

-- Канбан показывает сделки своей CRM по столбцу: новые сверху.
CREATE INDEX IF NOT EXISTS idx_deals_crm_status
  ON deals (crm_type, status, created_at DESC, id DESC);
