-- 0020_deals_comment.sql
-- Комментарий сделки: необязательное многострочное поле, до 500 символов.
-- Добавляется к уже существующей таблице «Сделки».

ALTER TABLE deals
  ADD COLUMN comment TEXT CHECK (comment IS NULL OR length(comment) <= 500);
