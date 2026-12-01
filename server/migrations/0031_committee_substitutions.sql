-- 0031_committee_substitutions.sql
-- Замены участников комитета и журнал изменений справочника «Комитет».
--
-- Замена задаётся на участника: во время периода [с, по] вместо него голосует
-- замещающий пользователь, после окончания периода подмена перестаёт
-- действовать. Период участия самих участников больше не используется (он
-- задавался в карточке участника), поэтому сохранённые значения очищаются.

CREATE TABLE IF NOT EXISTS committee_substitutions (
  id                 TEXT PRIMARY KEY,
  replaced_user_id   TEXT NOT NULL REFERENCES users (id),
  substitute_user_id TEXT NOT NULL REFERENCES users (id),
  starts_at          TEXT,
  ends_at            TEXT,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  -- Момент автоматической записи в журнал по окончании срока.
  ended_at           TEXT
);

CREATE INDEX IF NOT EXISTS idx_committee_substitutions_replaced
  ON committee_substitutions (replaced_user_id, starts_at);

-- Журнал справочника: участники и замены. Записи без пользователя подписываются
-- «Система»: так отмечается автоматическое окончание срока замены.
CREATE TABLE IF NOT EXISTS committee_member_log (
  id          TEXT PRIMARY KEY,
  action      TEXT NOT NULL,
  description TEXT NOT NULL,
  user_id     TEXT REFERENCES users (id),
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_committee_member_log
  ON committee_member_log (created_at DESC);

-- Период участия перешёл к заменам: у участников он больше не задаётся.
UPDATE committee_members SET starts_at = NULL, ends_at = NULL;
