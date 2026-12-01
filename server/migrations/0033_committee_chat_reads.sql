-- 0033_committee_chat_reads.sql
-- Прочитанные сообщения чатов комитета: у каждого пользователя своя отметка
-- времени последнего просмотра. Непрочитанные — сообщения после этой отметки,
-- поэтому счётчик новых сообщений у каждого пользователя свой.

CREATE TABLE IF NOT EXISTS committee_chat_reads (
  committee_id TEXT NOT NULL REFERENCES committees (id),
  chat         TEXT NOT NULL,
  user_id      TEXT NOT NULL REFERENCES users (id),
  read_at      TEXT NOT NULL,
  PRIMARY KEY (committee_id, chat, user_id)
);

CREATE INDEX IF NOT EXISTS idx_committee_chat_reads_user
  ON committee_chat_reads (user_id, committee_id);
