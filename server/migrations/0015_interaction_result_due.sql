-- 0015_interaction_result_due.sql
-- Срок внесения результата взаимодействия. NULL — старые записи: срок считается
-- как плановое время + 3 часа без массового обновления данных.
ALTER TABLE interactions ADD COLUMN result_due_at TEXT;