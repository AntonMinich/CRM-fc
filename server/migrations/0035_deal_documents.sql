-- 0035_deal_documents.sql
-- Документы сделки: сформированные системой файлы (например, «Договор лизинга»).
-- Каждое формирование — новая версия, файл хранится вместе с записью: сделка,
-- наименование, дата и время формирования и автор действия. Создаётся только
-- новая таблица; существующие данные не перезаписываются.
CREATE TABLE IF NOT EXISTS deal_documents (
  id          TEXT PRIMARY KEY,
  deal_id     TEXT NOT NULL REFERENCES deals (id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,
  name        TEXT NOT NULL,
  version     INTEGER NOT NULL CHECK (version >= 1),
  file_name   TEXT NOT NULL,
  content     BLOB NOT NULL,
  user_id     TEXT REFERENCES users (id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_deal_documents_deal
  ON deal_documents (deal_id, created_at DESC);
