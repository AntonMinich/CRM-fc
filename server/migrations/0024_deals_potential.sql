-- 0024_deals_potential.sql
-- Потенциал сделки в BYN: неотрицательное число, до двух знаков после запятой.
-- Старые сделки получают 0 и участвуют в суммах как нули; обязательность
-- значения проверяется при следующем сохранении.

ALTER TABLE deals ADD COLUMN potential REAL NOT NULL DEFAULT 0 CHECK (potential >= 0);
