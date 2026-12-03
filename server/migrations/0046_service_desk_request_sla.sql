-- 0046_service_desk_request_sla.sql
-- Снимок SLA у заявки и плановые сроки (реакция, решение).
-- Значения копируются из типа запроса при создании; правки типа старые заявки не меняют.

ALTER TABLE sd_requests ADD COLUMN sla_reaction_value INTEGER;
ALTER TABLE sd_requests ADD COLUMN sla_reaction_unit TEXT;
ALTER TABLE sd_requests ADD COLUMN sla_resolution_value INTEGER;
ALTER TABLE sd_requests ADD COLUMN sla_resolution_unit TEXT;
ALTER TABLE sd_requests ADD COLUMN reaction_due_at TEXT;
ALTER TABLE sd_requests ADD COLUMN resolution_due_at TEXT;
