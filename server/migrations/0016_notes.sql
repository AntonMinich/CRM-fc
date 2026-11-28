-- 0016_notes.sql
-- «Мои заметки»: стикеры на поле и карточки бэклога. Записи личные: user_id.
CREATE TABLE stickers (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users (id),
  text        TEXT NOT NULL DEFAULT '' CHECK (length(text) <= 2000),
  font_size   INTEGER NOT NULL DEFAULT 14 CHECK (font_size BETWEEN 12 AND 24),
  color       TEXT NOT NULL DEFAULT 'yellow',
  width       INTEGER NOT NULL DEFAULT 240 CHECK (width BETWEEN 180 AND 480),
  height      INTEGER NOT NULL DEFAULT 200 CHECK (height BETWEEN 140 AND 480),
  x           REAL NOT NULL DEFAULT 0,
  y           REAL NOT NULL DEFAULT 0,
  hidden      INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1)),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE INDEX idx_stickers_user ON stickers (user_id, created_at);

CREATE TABLE backlog_cards (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users (id),
  title       TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  description TEXT CHECK (description IS NULL OR length(description) <= 1000),
  type        TEXT NOT NULL CHECK (type IN ('idea', 'perspective')),
  task_id     TEXT REFERENCES tasks (id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE INDEX idx_backlog_user ON backlog_cards (user_id, created_at);