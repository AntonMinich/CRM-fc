-- 0042_service_desk_seed.sql
-- Начальные данные Service Desk: типы, статусы, цепочки, платформы, оборудование,
-- виды работ, цели SLA, настройки и исключения рабочего календаря (Минск).

-- Типы заявок: новые типы добавлять нельзя, редактируются название, порядок и активность.
INSERT INTO sd_catalog_items (id, kind, code, title, sort_order, is_active, meta_json, created_at, updated_at) VALUES
  ('sd-type-new',    'ticket_type', 'new_functionality', 'Разработка нового функционала', 1, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-type-improve','ticket_type', 'improvement',        'Доработка',                     2, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-type-bug',    'ticket_type', 'bug',                'Баг',                           3, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-type-hw',     'ticket_type', 'hardware',           'Работа с оргтехникой',          4, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

-- Статусы: группа (начало / работа / пауза / итог), цвет и влияние на SLA.
INSERT INTO sd_catalog_items (id, kind, code, title, sort_order, is_active, meta_json, created_at, updated_at) VALUES
  ('sd-st-new',        'status', 'new',              'Новая',                          1, 1, '{"group":"start","color":"#81899C","sla":"stop"}',  '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-analyze-est','status', 'analysis_estimate','Анализ и оценка',                2, 1, '{"group":"work","color":"#355AC7","sla":"run"}',    '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-approval',   'status', 'approval',         'Согласование',                   3, 1, '{"group":"work","color":"#7A5AF8","sla":"run"}',    '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-analysis',   'status', 'analysis',         'Анализ',                         4, 1, '{"group":"work","color":"#355AC7","sla":"run"}',    '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-repro',      'status', 'reproduction',     'Воспроизведение',                5, 1, '{"group":"work","color":"#C77A35","sla":"run"}',    '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-progress',   'status', 'in_progress',      'В работе',                       6, 1, '{"group":"work","color":"#2E9E6B","sla":"run"}',    '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-dev',        'status', 'in_dev',           'В разработке',                   7, 1, '{"group":"work","color":"#2E9E6B","sla":"run"}',    '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-testing',    'status', 'testing',          'Тестирование',                   8, 1, '{"group":"work","color":"#19AD9B","sla":"run"}',    '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-ready',      'status', 'ready_release',    'Готово к выпуску',               9, 1, '{"group":"work","color":"#0E7C86","sla":"run"}',    '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-author',     'status', 'awaiting_author',  'Ожидаем ответ автора',          10, 1, '{"group":"pause","color":"#B8860B","sla":"pause"}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-postponed',  'status', 'postponed',        'Отложена',                      11, 1, '{"group":"pause","color":"#8A6D3B","sla":"pause"}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-parts',      'status', 'awaiting_parts',   'Ожидает запчасти или закупку',  12, 1, '{"group":"pause","color":"#A05A2C","sla":"pause"}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-done',       'status', 'done',             'Выполнена',                     13, 1, '{"group":"final","color":"#1E8E3E","sla":"stop"}',  '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-closed',     'status', 'closed',           'Закрыта',                       14, 1, '{"group":"final","color":"#4B5563","sla":"stop"}',  '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-rejected',   'status', 'rejected',         'Отклонена',                     15, 1, '{"group":"final","color":"#C0392B","sla":"stop"}',  '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-duplicate',  'status', 'duplicate',        'Дубликат',                      16, 1, '{"group":"final","color":"#6B7280","sla":"stop"}',  '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-not-repro',  'status', 'not_reproducible', 'Не воспроизводится',            17, 1, '{"group":"final","color":"#6B7280","sla":"stop"}',  '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-st-reopened',   'status', 'reopened',         'Переоткрыта',                   18, 1, '{"group":"work","color":"#D97706","sla":"run"}',    '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');


-- Цепочки рабочих статусов по типам заявок.
INSERT INTO sd_status_chains (id, ticket_type_code, position, status_code) VALUES
  ('sd-ch-nf-1', 'new_functionality', 1, 'analysis_estimate'),
  ('sd-ch-nf-2', 'new_functionality', 2, 'approval'),
  ('sd-ch-nf-3', 'new_functionality', 3, 'in_dev'),
  ('sd-ch-nf-4', 'new_functionality', 4, 'testing'),
  ('sd-ch-nf-5', 'new_functionality', 5, 'ready_release'),
  ('sd-ch-nf-6', 'new_functionality', 6, 'done'),
  ('sd-ch-nf-7', 'new_functionality', 7, 'closed'),
  ('sd-ch-im-1', 'improvement',       1, 'analysis'),
  ('sd-ch-im-2', 'improvement',       2, 'in_dev'),
  ('sd-ch-im-3', 'improvement',       3, 'testing'),
  ('sd-ch-im-4', 'improvement',       4, 'done'),
  ('sd-ch-im-5', 'improvement',       5, 'closed'),
  ('sd-ch-bg-1', 'bug',               1, 'reproduction'),
  ('sd-ch-bg-2', 'bug',               2, 'in_progress'),
  ('sd-ch-bg-3', 'bug',               3, 'testing'),
  ('sd-ch-bg-4', 'bug',               4, 'done'),
  ('sd-ch-bg-5', 'bug',               5, 'closed'),
  ('sd-ch-hw-1', 'hardware',          1, 'in_progress'),
  ('sd-ch-hw-2', 'hardware',          2, 'done'),
  ('sd-ch-hw-3', 'hardware',          3, 'closed');

-- Платформы.
INSERT INTO sd_catalog_items (id, kind, code, title, sort_order, is_active, meta_json, created_at, updated_at) VALUES
  ('sd-pl-web', 'platform', 'web', 'Web', 1, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-pl-1c',  'platform', '1c',  '1С',  2, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

-- Виды оборудования.
INSERT INTO sd_catalog_items (id, kind, code, title, sort_order, is_active, meta_json, created_at, updated_at) VALUES
  ('sd-eq-pc',  'equipment_kind', 'pc',          'ПК или ноутбук',     1, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-eq-mon', 'equipment_kind', 'monitor',     'Монитор',            2, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-eq-prn', 'equipment_kind', 'printer',     'Принтер или МФУ',    3, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-eq-scn', 'equipment_kind', 'scanner',     'Сканер',             4, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-eq-phn', 'equipment_kind', 'phone',       'Телефон',            5, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-eq-ups', 'equipment_kind', 'ups',         'ИБП',                6, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-eq-per', 'equipment_kind', 'peripherals', 'Периферия',          7, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-eq-oth', 'equipment_kind', 'other',       'Прочее',             8, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

-- Виды работ (оргтехника).
INSERT INTO sd_catalog_items (id, kind, code, title, sort_order, is_active, meta_json, created_at, updated_at) VALUES
  ('sd-wk-fix',   'work_kind', 'repair',    'Поломка или ремонт',             1, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-wk-cart',  'work_kind', 'cartridge', 'Заправка или замена картриджа',  2, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-wk-setup', 'work_kind', 'setup',     'Настройка и подключение',        3, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-wk-move',  'work_kind', 'move',      'Перемещение',                    4, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-wk-issue', 'work_kind', 'issue',     'Выдача или замена оборудования', 5, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-wk-cons',  'work_kind', 'consult',   'Консультация',                   6, 1, '{}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

-- Цели SLA: реакция 4 рабочих часа; решение по типу (рабочий день = 8,5 часа).
INSERT INTO sd_sla_goals (id, scope, ticket_type_code, hours, updated_at) VALUES
  ('sd-sla-reaction', 'reaction', NULL,                4,   '2026-01-01T00:00:00.000Z'),
  ('sd-sla-hw',       'solution', 'hardware',          8.5, '2026-01-01T00:00:00.000Z'),
  ('sd-sla-bug',      'solution', 'bug',               25.5,'2026-01-01T00:00:00.000Z'),
  ('sd-sla-improve',  'solution', 'improvement',       85,  '2026-01-01T00:00:00.000Z'),
  ('sd-sla-new',      'solution', 'new_functionality', 255, '2026-01-01T00:00:00.000Z');

-- Настройки: рабочий день пн–пт 09:00–17:30, Минск, порог риска нарушения 20%.
INSERT INTO sd_settings (key, value_json, updated_at) VALUES
  ('workday',        '{"start":"09:00","end":"17:30"}', '2026-01-01T00:00:00.000Z'),
  ('weekdays',       '[1,2,3,4,5]',                     '2026-01-01T00:00:00.000Z'),
  ('timezone',       '"Europe/Minsk"',                  '2026-01-01T00:00:00.000Z'),
  ('risk_threshold', '0.2',                             '2026-01-01T00:00:00.000Z');

-- Исключения календаря: нерабочие дни 2027 года, переносы и нерабочий день 25.12.2026.
INSERT INTO sd_calendar_exceptions (id, date, kind, start_time, end_time, title, source, created_at, updated_at) VALUES
  ('sd-ex-2026-12-25', '2026-12-25', 'off',  NULL, NULL, 'Рождество',                 'Производственный календарь', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-ex-2027-01-01', '2027-01-01', 'off',  NULL, NULL, 'Новый год',                 'Производственный календарь', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-ex-2027-01-02', '2027-01-02', 'off',  NULL, NULL, 'Новый год',                 'Производственный календарь', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-ex-2027-01-07', '2027-01-07', 'off',  NULL, NULL, 'Рождество',                 'Производственный календарь', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-ex-2027-03-08', '2027-03-08', 'off',  NULL, NULL, 'День женщин',               'Производственный календарь', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-ex-2027-05-01', '2027-05-01', 'off',  NULL, NULL, 'Праздник труда',            'Производственный календарь', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-ex-2027-05-08', '2027-05-08', 'work', NULL, NULL, 'Рабочая суббота',           'Производственный календарь', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-ex-2027-05-09', '2027-05-09', 'off',  NULL, NULL, 'День Победы',               'Производственный календарь', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-ex-2027-05-10', '2027-05-10', 'off',  NULL, NULL, 'Перенос выходного',         'Производственный календарь', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-ex-2027-05-11', '2027-05-11', 'off',  NULL, NULL, 'Перенос выходного',         'Производственный календарь', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-ex-2027-07-03', '2027-07-03', 'off',  NULL, NULL, 'День Независимости',        'Производственный календарь', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-ex-2027-11-07', '2027-11-07', 'off',  NULL, NULL, 'День Октябрьской революции','Производственный календарь', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('sd-ex-2027-12-25', '2027-12-25', 'off',  NULL, NULL, 'Рождество',                 'Производственный календарь', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

