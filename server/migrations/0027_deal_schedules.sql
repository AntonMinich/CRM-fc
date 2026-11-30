-- Стоимость предмета лизинга для графика и снимки сформированных графиков.
-- «Потенциал» сделки не меняется: стоимость графика — отдельное поле.

ALTER TABLE deals ADD COLUMN lease_value REAL;

CREATE TABLE IF NOT EXISTS deal_schedules (
  id                 TEXT PRIMARY KEY,
  deal_id            TEXT NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  number             INTEGER NOT NULL,
  user_id            TEXT REFERENCES users(id),
  created_at         TEXT NOT NULL,
  is_active          INTEGER NOT NULL DEFAULT 0,
  value_with_vat     REAL NOT NULL,
  vat_mode           TEXT NOT NULL,
  lease_term_months  INTEGER NOT NULL,
  lease_rate_percent REAL NOT NULL,
  advance_amount     REAL NOT NULL,
  advance_date       TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS deal_schedules_deal_idx
  ON deal_schedules (deal_id, created_at DESC);

-- Действующий график у сделки может быть только один.
CREATE UNIQUE INDEX IF NOT EXISTS deal_schedules_active_idx
  ON deal_schedules (deal_id)
  WHERE is_active = 1;
