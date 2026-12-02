-- 0040_service_desk_users.sql
-- Признак «Service Desk» у пользователя: нет / сотрудник IT / полный доступ.

ALTER TABLE users ADD COLUMN sd_role TEXT NOT NULL DEFAULT 'none'
  CHECK (sd_role IN ('none', 'it', 'full'));

-- Минич Антон Андреевич — полный доступ к Service Desk.
UPDATE users SET sd_role = 'full' WHERE id = 'usr-minich-anton-andreevich';
