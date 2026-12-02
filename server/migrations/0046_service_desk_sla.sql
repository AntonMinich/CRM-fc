-- 0046_service_desk_sla.sql
-- SLA заявки: цели реакции и решения, интервалы пауз и циклы решения.

ALTER TABLE sd_tickets ADD COLUMN sla_reaction_goal_hours REAL;
ALTER TABLE sd_tickets ADD COLUMN sla_solution_goal_hours REAL;
ALTER TABLE sd_tickets ADD COLUMN reaction_at TEXT;
ALTER TABLE sd_tickets ADD COLUMN sla_cycle INTEGER NOT NULL DEFAULT 1;

-- Интервалы пауз: время паузы не засчитывается в SLA.
CREATE TABLE IF NOT EXISTS sd_ticket_pauses (
  id          TEXT PRIMARY KEY,
  ticket_id   TEXT NOT NULL,
  status_code TEXT NOT NULL,
  started_at  TEXT NOT NULL,
  ended_at    TEXT
);

CREATE INDEX IF NOT EXISTS idx_sd_pauses_ticket ON sd_ticket_pauses (ticket_id, started_at);

-- Циклы решения: переоткрытие начинает новый цикл, история сохраняется.
CREATE TABLE IF NOT EXISTS sd_sla_cycles (
  id          TEXT PRIMARY KEY,
  ticket_id   TEXT NOT NULL,
  cycle_no    INTEGER NOT NULL,
  started_at  TEXT NOT NULL,
  finished_at TEXT,
  goal_hours  REAL,
  result      TEXT
);

CREATE INDEX IF NOT EXISTS idx_sd_cycles_ticket ON sd_sla_cycles (ticket_id, cycle_no);
