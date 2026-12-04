-- 0049_service_desk_request_chat.sql
-- Чат заявки Service Desk: переписка участников и вложения в сообщениях.

-- Сообщение чата заявки: автор и текст. Вложения ссылаются на сообщение.
CREATE TABLE IF NOT EXISTS sd_request_messages (
  id         TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  user_id    TEXT,
  text       TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sd_request_messages_request
  ON sd_request_messages (request_id, created_at);

-- Вложение, отправленное в чате, показывается и во вкладке «Файлы».
ALTER TABLE sd_request_files ADD COLUMN message_id TEXT;

CREATE INDEX IF NOT EXISTS idx_sd_request_files_message
  ON sd_request_files (message_id);
