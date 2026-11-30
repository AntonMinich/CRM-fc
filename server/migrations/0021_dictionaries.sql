-- 0021_dictionaries.sql
-- Справочники и их значения. Новый справочник добавляется записью в таблицу
-- dictionaries: интерфейс рисует список справочников универсально, без нового кода.

CREATE TABLE IF NOT EXISTS dictionaries (
  id         TEXT PRIMARY KEY,
  code       TEXT NOT NULL UNIQUE,
  title      TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- Значение справочника: удаление — это деактивация (is_active = 0), чтобы старые
-- сделки продолжали показывать значение, а из выбора оно пропадало.
CREATE TABLE IF NOT EXISTS dictionary_values (
  id            TEXT PRIMARY KEY,
  dictionary_id TEXT NOT NULL REFERENCES dictionaries (id),
  value         TEXT NOT NULL CHECK (length(trim(value)) > 0 AND length(value) <= 100),
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  sort_order    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dictionary_values_dictionary
  ON dictionary_values (dictionary_id, is_active, sort_order);

INSERT OR IGNORE INTO dictionaries (id, code, title, sort_order, created_at)
VALUES
  ('dict-channels', 'channels', 'Каналы', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('dict-loss-reasons', 'loss_reasons', 'Причины проигрыша', 2, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

INSERT OR IGNORE INTO dictionary_values (id, dictionary_id, value, is_active, sort_order, created_at)
VALUES
  ('dict-channels-1', 'dict-channels', 'Instagram', 1, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('dict-channels-2', 'dict-channels', 'Поставщик', 1, 2, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('dict-channels-3', 'dict-channels', 'Выставки', 1, 3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('dict-channels-4', 'dict-channels', 'Интернет', 1, 4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('dict-channels-5', 'dict-channels', 'Повторный клиент', 1, 5, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('dict-channels-6', 'dict-channels', 'Рекомендация клиента', 1, 6, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('dict-channels-7', 'dict-channels', 'Рекомендация сотрудника', 1, 7, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

INSERT OR IGNORE INTO dictionary_values (id, dictionary_id, value, is_active, sort_order, created_at)
VALUES
  ('dict-loss-1', 'dict-loss-reasons', 'Битая заявка', 1, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('dict-loss-2', 'dict-loss-reasons', 'Задвоение / дубликат', 1, 2, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('dict-loss-3', 'dict-loss-reasons', 'Клиент не выходит на связь', 1, 3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('dict-loss-4', 'dict-loss-reasons', 'Не соответствует ЦО', 1, 4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('dict-loss-5', 'dict-loss-reasons', 'Не устраивают условия', 1, 5, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('dict-loss-6', 'dict-loss-reasons', 'Общий интерес к лизингу', 1, 6, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('dict-loss-7', 'dict-loss-reasons', 'Отказ (КИ)', 1, 7, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('dict-loss-8', 'dict-loss-reasons', 'Отказ клиента', 1, 8, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('dict-loss-9', 'dict-loss-reasons', 'Отказ комитета', 1, 9, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('dict-loss-10', 'dict-loss-reasons', 'Отложенный спрос', 1, 10, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('dict-loss-11', 'dict-loss-reasons', 'Приобретает за наличные', 1, 11, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('dict-loss-12', 'dict-loss-reasons', 'Проигрыш конкуренту', 1, 12, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('dict-loss-13', 'dict-loss-reasons', 'Ушёл в банк', 1, 13, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
