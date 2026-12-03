-- 0045_service_desk_statuses_by_title.sql
-- Начальные статусы и SLA привязываются к фактическим типам по названию
-- (Инцидент, Запрос на обслуживание, Запрос на изменение).
-- Убираем статусы, оставшиеся от типов, которых уже нет.

DELETE FROM sd_statuses WHERE request_type_id NOT IN (SELECT id FROM sd_request_types);

UPDATE sd_request_types SET reaction_value = 1, reaction_unit = 'hours', resolution_value = 8, resolution_unit = 'hours', auto_close_days = 3 WHERE title = 'Инцидент';
UPDATE sd_request_types SET reaction_value = 4, reaction_unit = 'hours', resolution_value = 3, resolution_unit = 'days', auto_close_days = 3 WHERE title = 'Запрос на обслуживание';
UPDATE sd_request_types SET reaction_value = 1, reaction_unit = 'days', resolution_value = NULL, resolution_unit = NULL, auto_close_days = 3 WHERE title = 'Запрос на изменение';

-- Статусы для типа «Инцидент».
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-new', t.id, 'Новая', 1, 1, 1, 'initial', 0, '["sd-st-' || t.id || '-work","sd-st-' || t.id || '-rejected"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Инцидент';
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-work', t.id, 'В работе', 2, 1, 1, 'intermediate', 1, '["sd-st-' || t.id || '-waiting","sd-st-' || t.id || '-acceptance","sd-st-' || t.id || '-rejected"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Инцидент';
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-waiting', t.id, 'Ожидание инициатора', 3, 1, 0, 'intermediate', 0, '["sd-st-' || t.id || '-work"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Инцидент';
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-acceptance', t.id, 'На приёмке', 4, 1, 1, 'acceptance', 0, '["sd-st-' || t.id || '-closed","sd-st-' || t.id || '-work"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Инцидент';
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-closed', t.id, 'Закрыта', 5, 1, 1, 'final', 0, '[]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Инцидент';
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-rejected', t.id, 'Отклонена', 6, 1, 1, 'final', 1, '[]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Инцидент';

-- Статусы для типа «Запрос на обслуживание».
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-new', t.id, 'Новая', 1, 1, 1, 'initial', 0, '["sd-st-' || t.id || '-work","sd-st-' || t.id || '-rejected"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Запрос на обслуживание';
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-work', t.id, 'В работе', 2, 1, 1, 'intermediate', 1, '["sd-st-' || t.id || '-waiting","sd-st-' || t.id || '-acceptance","sd-st-' || t.id || '-rejected"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Запрос на обслуживание';
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-waiting', t.id, 'Ожидание инициатора', 3, 1, 0, 'intermediate', 0, '["sd-st-' || t.id || '-work"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Запрос на обслуживание';
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-acceptance', t.id, 'На приёмке', 4, 1, 1, 'acceptance', 0, '["sd-st-' || t.id || '-closed","sd-st-' || t.id || '-work"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Запрос на обслуживание';
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-closed', t.id, 'Закрыта', 5, 1, 1, 'final', 0, '[]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Запрос на обслуживание';
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-rejected', t.id, 'Отклонена', 6, 1, 1, 'final', 1, '[]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Запрос на обслуживание';

-- Статусы для типа «Запрос на изменение».
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-new', t.id, 'Новая', 1, 1, 1, 'initial', 0, '["sd-st-' || t.id || '-approval","sd-st-' || t.id || '-rejected"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Запрос на изменение';
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-approval', t.id, 'На согласовании', 2, 1, 0, 'intermediate', 0, '["sd-st-' || t.id || '-approved","sd-st-' || t.id || '-disagreed"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Запрос на изменение';
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-approved', t.id, 'Согласована', 3, 1, 1, 'intermediate', 0, '["sd-st-' || t.id || '-work"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Запрос на изменение';
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-work', t.id, 'В работе', 4, 1, 1, 'intermediate', 1, '["sd-st-' || t.id || '-waiting","sd-st-' || t.id || '-testing","sd-st-' || t.id || '-rejected"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Запрос на изменение';
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-waiting', t.id, 'Ожидание инициатора', 5, 1, 0, 'intermediate', 0, '["sd-st-' || t.id || '-work"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Запрос на изменение';
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-testing', t.id, 'Тестирование', 6, 1, 1, 'intermediate', 0, '["sd-st-' || t.id || '-acceptance","sd-st-' || t.id || '-work"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Запрос на изменение';
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-acceptance', t.id, 'На приёмке', 7, 1, 1, 'acceptance', 0, '["sd-st-' || t.id || '-closed","sd-st-' || t.id || '-work"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Запрос на изменение';
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-closed', t.id, 'Закрыта', 8, 1, 1, 'final', 0, '[]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Запрос на изменение';
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-disagreed', t.id, 'Не согласована', 9, 1, 1, 'final', 1, '[]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Запрос на изменение';
INSERT INTO sd_statuses (id, request_type_id, title, sort_order, is_active, sla_running, role, requires_comment, next_status_ids, created_at, updated_at)
SELECT 'sd-st-' || t.id || '-rejected', t.id, 'Отклонена', 10, 1, 1, 'final', 1, '[]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' FROM sd_request_types t WHERE t.title = 'Запрос на изменение';

-- Существующие заявки: начальный статус своего типа.
UPDATE sd_requests SET request_status_id = (
  SELECT s.id FROM sd_statuses s WHERE s.request_type_id = sd_requests.request_type_id AND s.role = 'initial' LIMIT 1
) WHERE request_type_id IS NOT NULL;
