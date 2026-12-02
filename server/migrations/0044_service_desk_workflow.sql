-- 0044_service_desk_workflow.sql
-- Взятие в работу, статусы и переходы: заявке нужно помнить момент смены статуса
-- (для автоматического закрытия) и статус, из которого ушли в паузу.

ALTER TABLE sd_tickets ADD COLUMN status_changed_at TEXT;
ALTER TABLE sd_tickets ADD COLUMN pause_from_status_code TEXT;

-- Для существующих заявок момент смены статуса — время последнего изменения.
UPDATE sd_tickets SET status_changed_at = updated_at WHERE status_changed_at IS NULL;
