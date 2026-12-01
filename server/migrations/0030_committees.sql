-- 0030_committees.sql
-- Модуль «Комитет»: участники голосования, записи комитетов со снимком данных
-- сделки, голоса, два чата и журнал. Плюс причина проигрыша «Комитет».

-- Участники комитета: период участия необязателен, пустые границы не ограничивают.
CREATE TABLE IF NOT EXISTS committee_members (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users (id),
  starts_at  TEXT,
  ends_at    TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_committee_members_user
  ON committee_members (user_id);

-- Запись комитета: снимок данных сделки хранится в snapshot_json и не меняется
-- задним числом. Статус: pending | approved | approved_with_conditions | rejected.
CREATE TABLE IF NOT EXISTS committees (
  id                TEXT PRIMARY KEY,
  deal_id           TEXT NOT NULL REFERENCES deals (id),
  title             TEXT NOT NULL,
  status            TEXT NOT NULL,
  initiator_user_id TEXT REFERENCES users (id),
  snapshot_json     TEXT NOT NULL,
  created_at        TEXT NOT NULL,
  decided_at        TEXT
);

CREATE INDEX IF NOT EXISTS idx_committees_deal ON committees (deal_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_committees_status ON committees (status, created_at DESC);

-- Голоса участников: один голос на участника, пока итог не принят.
CREATE TABLE IF NOT EXISTS committee_votes (
  id              TEXT PRIMARY KEY,
  committee_id    TEXT NOT NULL REFERENCES committees (id),
  user_id         TEXT NOT NULL REFERENCES users (id),
  decision        TEXT NOT NULL,
  conditions_json TEXT NOT NULL DEFAULT '[]',
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_committee_votes_member
  ON committee_votes (committee_id, user_id);

-- Два чата карточки: участников комитета и общий.
CREATE TABLE IF NOT EXISTS committee_messages (
  id           TEXT PRIMARY KEY,
  committee_id TEXT NOT NULL REFERENCES committees (id),
  chat         TEXT NOT NULL,
  user_id      TEXT NOT NULL REFERENCES users (id),
  body         TEXT NOT NULL,
  created_at   TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_committee_messages_chat
  ON committee_messages (committee_id, chat, created_at);

-- Журнал комитета: создание, голоса, итог и смена статуса сделки.
CREATE TABLE IF NOT EXISTS committee_history (
  id           TEXT PRIMARY KEY,
  committee_id TEXT NOT NULL REFERENCES committees (id),
  user_id      TEXT REFERENCES users (id),
  action       TEXT NOT NULL,
  description  TEXT NOT NULL,
  created_at   TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_committee_history
  ON committee_history (committee_id, created_at);

-- Причина проигрыша «Комитет»: добавляется тем же способом, что и остальные
-- значения справочника. Если справочника или значения нет — ничего не меняется.
INSERT INTO dictionary_values (id, dictionary_id, value, is_active, sort_order, created_at)
SELECT 'dict-loss-committee',
       'dict-loss-reasons',
       'Комитет',
       1,
       (SELECT COALESCE(MAX(sort_order), 0) + 1
          FROM dictionary_values
         WHERE dictionary_id = 'dict-loss-reasons'),
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 WHERE EXISTS (SELECT 1 FROM dictionaries WHERE id = 'dict-loss-reasons')
   AND NOT EXISTS (
         SELECT 1
           FROM dictionary_values
          WHERE dictionary_id = 'dict-loss-reasons' AND value = 'Комитет'
       );

-- Уведомление о результате комитета ссылается на его карточку, поэтому в списке
-- типов сущностей колокольчика появляется 'committee'. Ограничение CHECK
-- пересоздаётся вместе с таблицей, существующие уведомления переносятся.
CREATE TABLE IF NOT EXISTS notifications_new (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  type         TEXT NOT NULL CHECK (length(type) BETWEEN 1 AND 40),
  title        TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  body         TEXT CHECK (body IS NULL OR length(body) <= 500),
  entity_type  TEXT CHECK (entity_type IS NULL OR entity_type IN ('client', 'supplier', 'interaction', 'task', 'committee')),
  entity_id    TEXT,
  link         TEXT CHECK (link IS NULL OR length(link) <= 500),
  created_at   TEXT NOT NULL,
  read_at      TEXT,
  source_key   TEXT
);

INSERT OR IGNORE INTO notifications_new
  (id, user_id, type, title, body, entity_type, entity_id, link, created_at, read_at, source_key)
SELECT id, user_id, type, title, body, entity_type, entity_id, link, created_at, read_at, source_key
  FROM notifications;

DROP TABLE notifications;

ALTER TABLE notifications_new RENAME TO notifications;

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_source
  ON notifications (source_key)
  WHERE source_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_user
  ON notifications (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_unread
  ON notifications (user_id, read_at);

