-- 0037_home_and_task_deal.sql
-- Главная страница: признак доступа к странице CRM у пользователя и предмет
-- взаимодействия (ссылка на сделку) у задачи.

-- Доступ к странице CRM: по умолчанию «есть».
ALTER TABLE users ADD COLUMN has_crm_access INTEGER NOT NULL DEFAULT 1
  CHECK (has_crm_access IN (0, 1));

-- Пользователь Дикан: страница CRM скрыта (доступ к сделкам через комитет и
-- задачи сохраняется).
UPDATE users SET has_crm_access = 0 WHERE id = 'usr-dikan-vladimir-vladimirovich';

-- Предмет взаимодействия задачи: необязательная ссылка на сделку.
ALTER TABLE tasks ADD COLUMN deal_id TEXT;
