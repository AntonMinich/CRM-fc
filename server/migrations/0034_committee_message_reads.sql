-- 0034_committee_message_reads.sql
-- Прочитанные сообщения чатов комитета: отметка хранится по каждому сообщению,
-- поэтому в карточке прочитанным считается только то, что попало в зону
-- отображения, а не весь чат целиком.
--
-- Прежние отметки «время последнего просмотра» переносятся: прочитанными
-- становятся все сообщения до сохранённого момента.

CREATE TABLE IF NOT EXISTS committee_message_reads (
  message_id TEXT NOT NULL REFERENCES committee_messages (id),
  user_id    TEXT NOT NULL REFERENCES users (id),
  read_at    TEXT NOT NULL,
  PRIMARY KEY (message_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_committee_message_reads_user
  ON committee_message_reads (user_id, message_id);

INSERT OR IGNORE INTO committee_message_reads (message_id, user_id, read_at)
SELECT m.id, r.user_id, r.read_at
  FROM committee_messages m
  JOIN committee_chat_reads r
    ON r.committee_id = m.committee_id AND r.chat = m.chat
 WHERE m.created_at <= r.read_at
   AND m.user_id <> r.user_id;

DROP TABLE committee_chat_reads;
