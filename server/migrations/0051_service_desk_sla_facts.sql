-- 0051_service_desk_sla_facts.sql
-- Фактическая реакция заявки и учёт пауз SLA для срока решения.
--   reaction_at    — момент выхода из начального статуса («Новая»); null — реакции не было.
--   sla_paused_ms  — суммарное время пройденных пауз SLA (мс).
--   sla_paused_at  — начало текущей паузы; null — SLA идёт.

ALTER TABLE sd_requests ADD COLUMN reaction_at TEXT;
ALTER TABLE sd_requests ADD COLUMN sla_paused_ms INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sd_requests ADD COLUMN sla_paused_at TEXT;
