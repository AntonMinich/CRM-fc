-- 0042_service_desk_request_type.sql
-- Тип запроса у заявки: заполняют руководители Service Desk (Минич, Никитин).
-- Значение необязательное: у обычных пользователей поле не показывается.

ALTER TABLE sd_requests ADD COLUMN request_type_id TEXT;
