-- 0050_service_desk_file_author.sql
-- Автор вложения заявки: во вкладке «Файлы» видно, кто и когда добавил документ.

ALTER TABLE sd_request_files ADD COLUMN user_id TEXT;

CREATE INDEX IF NOT EXISTS idx_sd_request_files_user ON sd_request_files (user_id);
