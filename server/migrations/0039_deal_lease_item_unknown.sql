-- 0039_deal_lease_item_unknown.sql
-- Предмет лизинга неизвестен: поля марки, модели, года выпуска и пробега
-- не заполняются и не обязательны.

ALTER TABLE deals ADD COLUMN lease_item_unknown INTEGER NOT NULL DEFAULT 0
  CHECK (lease_item_unknown IN (0, 1));
