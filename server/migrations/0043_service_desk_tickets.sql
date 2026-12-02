-- 0043_service_desk_tickets.sql
-- Проекты, заявки, наблюдатели, комментарии, вложения и история заявки.

CREATE TABLE IF NOT EXISTS sd_projects (
  id                 TEXT PRIMARY KEY,
  title              TEXT NOT NULL,
  code               TEXT NOT NULL DEFAULT '',
  description        TEXT NOT NULL DEFAULT '',
  state              TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'archived')),
  created_by_user_id TEXT,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sd_projects_title ON sd_projects (title);

CREATE TABLE IF NOT EXISTS sd_tickets (
  id                   TEXT PRIMARY KEY,
  number               INTEGER NOT NULL,
  title                TEXT NOT NULL,
  description          TEXT NOT NULL DEFAULT '',
  initiator_user_id    TEXT NOT NULL,
  status_code          TEXT NOT NULL DEFAULT 'new',
  responsible_user_id  TEXT,
  project_id           TEXT,
  ticket_type_code     TEXT,
  platform_code        TEXT,
  section_code         TEXT,
  equipment_kind_code  TEXT,
  work_kind_code       TEXT,
  location             TEXT,
  inventory_number     TEXT,
  subject_type         TEXT,
  subject_id           TEXT,
  planned_due_at       TEXT,
  planned_due_manual   INTEGER NOT NULL DEFAULT 0 CHECK (planned_due_manual IN (0, 1)),
  closed_at            TEXT,
  created_by_user_id   TEXT,
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sd_tickets_number ON sd_tickets (number);
CREATE INDEX IF NOT EXISTS idx_sd_tickets_status ON sd_tickets (status_code, created_at DESC);

-- Наблюдатели заявки.
CREATE TABLE IF NOT EXISTS sd_ticket_observers (
  ticket_id          TEXT NOT NULL,
  user_id            TEXT NOT NULL,
  created_by_user_id TEXT,
  created_at         TEXT NOT NULL,
  PRIMARY KEY (ticket_id, user_id)
);

-- Комментарии заявки; упоминания хранятся отдельно для уведомлений.
CREATE TABLE IF NOT EXISTS sd_ticket_comments (
  id              TEXT PRIMARY KEY,
  ticket_id       TEXT NOT NULL,
  author_user_id  TEXT NOT NULL,
  text            TEXT NOT NULL,
  edited_at       TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sd_comments_ticket ON sd_ticket_comments (ticket_id, created_at);

CREATE TABLE IF NOT EXISTS sd_comment_mentions (
  comment_id TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  PRIMARY KEY (comment_id, user_id)
);

-- Вложения заявки и комментариев: файл хранится в базе.
CREATE TABLE IF NOT EXISTS sd_attachments (
  id                  TEXT PRIMARY KEY,
  ticket_id           TEXT NOT NULL,
  comment_id          TEXT,
  file_name           TEXT NOT NULL,
  mime_type           TEXT NOT NULL DEFAULT 'application/octet-stream',
  size                INTEGER NOT NULL,
  content             BLOB NOT NULL,
  uploaded_by_user_id TEXT,
  created_at          TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sd_attachments_ticket ON sd_attachments (ticket_id, created_at);

-- История заявки: как журнал задачи — кто, когда, что сделал.
CREATE TABLE IF NOT EXISTS sd_ticket_history (
  id           TEXT PRIMARY KEY,
  ticket_id    TEXT NOT NULL,
  user_id      TEXT,
  action       TEXT NOT NULL,
  description  TEXT NOT NULL,
  changes_json TEXT NOT NULL DEFAULT '[]',
  created_at   TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sd_history_ticket ON sd_ticket_history (ticket_id, created_at DESC);
