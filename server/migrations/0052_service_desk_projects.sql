-- 0052_service_desk_projects.sql
-- Проекты Service Desk: заявку можно отнести к одному проекту (необязательно).
--   sd_projects        — справочник проектов (наименование, дата создания, автор).
--   sd_requests.project_id — ссылка на проект; null — заявка без проекта.

CREATE TABLE IF NOT EXISTS sd_projects (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL,
  author_id  TEXT,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sd_projects_title ON sd_projects (title);

ALTER TABLE sd_requests ADD COLUMN project_id TEXT;

CREATE INDEX IF NOT EXISTS idx_sd_requests_project ON sd_requests (project_id, created_at DESC);
