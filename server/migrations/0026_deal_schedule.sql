-- Вкладка «График» карточки сделки: параметры лизинга и сквозная нумерация графиков.
-- Стоимость предмета лизинга с НДС — существующее поле deals.potential.

ALTER TABLE deals ADD COLUMN lease_term_months INTEGER;
ALTER TABLE deals ADD COLUMN lease_rate_percent REAL;
ALTER TABLE deals ADD COLUMN advance_amount INTEGER;
ALTER TABLE deals ADD COLUMN advance_date TEXT;
ALTER TABLE deals ADD COLUMN vat_mode TEXT;

-- Сквозная нумерация сформированных графиков: одна строка на всю систему.
CREATE TABLE IF NOT EXISTS deal_schedule_numbers (
  id          INTEGER PRIMARY KEY CHECK (id = 1),
  last_number INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO deal_schedule_numbers (id, last_number) VALUES (1, 0);
