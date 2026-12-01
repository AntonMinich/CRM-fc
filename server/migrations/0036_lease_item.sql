-- 0036_lease_item.sql
-- Предмет лизинга: справочник марок и моделей и поля сделки.
-- Марка: наименование уникально без учёта регистра. Модель: наименование
-- уникально в пределах марки. Сделка хранит ссылки на марку и модель, год
-- выпуска и пробег. Повторный запуск дублей не создаёт.

CREATE TABLE IF NOT EXISTS vehicle_marks (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_vehicle_marks_name
  ON vehicle_marks (name COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS vehicle_models (
  id         TEXT PRIMARY KEY,
  mark_id    TEXT NOT NULL REFERENCES vehicle_marks (id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_vehicle_models_mark_name
  ON vehicle_models (mark_id, name COLLATE NOCASE);

CREATE INDEX IF NOT EXISTS idx_vehicle_models_mark
  ON vehicle_models (mark_id);

INSERT OR IGNORE INTO vehicle_marks (id, name, created_at) VALUES
  ('veh-mark-byd',        'BYD',        '2026-01-01T00:00:00.000Z'),
  ('veh-mark-belgee',     'Belgee',     '2026-01-01T00:00:00.000Z'),
  ('veh-mark-ford',       'Ford',       '2026-01-01T00:00:00.000Z'),
  ('veh-mark-renault',    'Renault',    '2026-01-01T00:00:00.000Z'),
  ('veh-mark-tesla',      'Tesla',      '2026-01-01T00:00:00.000Z'),
  ('veh-mark-toyota',     'Toyota',     '2026-01-01T00:00:00.000Z'),
  ('veh-mark-kia',        'Kia',        '2026-01-01T00:00:00.000Z'),
  ('veh-mark-skoda',      'Skoda',      '2026-01-01T00:00:00.000Z'),
  ('veh-mark-volkswagen', 'Volkswagen', '2026-01-01T00:00:00.000Z');

INSERT OR IGNORE INTO vehicle_models (id, mark_id, name, created_at) VALUES
  ('veh-model-byd-song-plus',    'veh-mark-byd',        'Song Plus', '2026-01-01T00:00:00.000Z'),
  ('veh-model-byd-seal',         'veh-mark-byd',        'Seal',      '2026-01-01T00:00:00.000Z'),
  ('veh-model-byd-atto-3',       'veh-mark-byd',        'Atto 3',    '2026-01-01T00:00:00.000Z'),
  ('veh-model-belgee-x50',       'veh-mark-belgee',     'X50',       '2026-01-01T00:00:00.000Z'),
  ('veh-model-belgee-x50-plus',  'veh-mark-belgee',     'X50+',      '2026-01-01T00:00:00.000Z'),
  ('veh-model-belgee-x70',       'veh-mark-belgee',     'X70',       '2026-01-01T00:00:00.000Z'),
  ('veh-model-ford-focus',       'veh-mark-ford',       'Focus',     '2026-01-01T00:00:00.000Z'),
  ('veh-model-renault-logan',    'veh-mark-renault',    'Logan',     '2026-01-01T00:00:00.000Z'),
  ('veh-model-renault-duster',   'veh-mark-renault',    'Duster',    '2026-01-01T00:00:00.000Z'),
  ('veh-model-tesla-model-3',    'veh-mark-tesla',      'Model 3',   '2026-01-01T00:00:00.000Z'),
  ('veh-model-toyota-camry',     'veh-mark-toyota',     'Camry',     '2026-01-01T00:00:00.000Z'),
  ('veh-model-kia-sportage',     'veh-mark-kia',        'Sportage',  '2026-01-01T00:00:00.000Z'),
  ('veh-model-skoda-octavia',    'veh-mark-skoda',      'Octavia',   '2026-01-01T00:00:00.000Z'),
  ('veh-model-volkswagen-tiguan','veh-mark-volkswagen', 'Tiguan',    '2026-01-01T00:00:00.000Z');

ALTER TABLE deals ADD COLUMN lease_item_mark_id TEXT REFERENCES vehicle_marks (id);
ALTER TABLE deals ADD COLUMN lease_item_model_id TEXT REFERENCES vehicle_models (id);
ALTER TABLE deals ADD COLUMN lease_item_year INTEGER;
ALTER TABLE deals ADD COLUMN lease_item_mileage INTEGER;

-- Предмет лизинга у существующих сделок: модели распределяются по кругу в
-- порядке идентификатора, год и пробег выводятся из идентификатора сделки —
-- значения воспроизводимы (фиксированное зерно), уже заполненные не меняются.
WITH model_order AS (
  SELECT m.id AS model_id,
         m.mark_id AS mark_id,
         ROW_NUMBER() OVER (ORDER BY m.id) - 1 AS pos,
         COUNT(*) OVER () AS total
    FROM vehicle_models m
),
deal_order AS (
  SELECT d.id AS deal_id,
         ROW_NUMBER() OVER (ORDER BY d.id) - 1 AS pos,
         ( unicode(substr(replace(d.id, '-', ''), 1, 1))
         + unicode(substr(replace(d.id, '-', ''), 2, 1)) * 2
         + unicode(substr(replace(d.id, '-', ''), 3, 1)) * 3
         + unicode(substr(replace(d.id, '-', ''), 4, 1)) * 5
         + unicode(substr(replace(d.id, '-', ''), 5, 1)) * 7
         + unicode(substr(replace(d.id, '-', ''), 6, 1)) * 11
         + unicode(substr(replace(d.id, '-', ''), 7, 1)) * 13
         + unicode(substr(replace(d.id, '-', ''), 8, 1)) * 17
         ) AS seed
    FROM deals d
   WHERE d.lease_item_model_id IS NULL
)
UPDATE deals
   SET lease_item_mark_id = mo.mark_id,
       lease_item_model_id = mo.model_id,
       lease_item_year = 2016 + (do.seed % 10),
       lease_item_mileage = 5000 + ((do.seed * 31 + do.pos * 17) % 95001)
  FROM deal_order do
  JOIN model_order mo ON mo.pos = (do.pos % mo.total)
 WHERE deals.id = do.deal_id
   AND deals.lease_item_model_id IS NULL;

-- Снимок уже созданных комитетов дополняется предметом лизинга сделки: марка и
-- модель записываются наименованиями, чтобы правка справочника комитет не меняла.
UPDATE committees
   SET snapshot_json = json_set(
         snapshot_json,
         '$.lease_item',
         json_object(
           'mark_name', (SELECT mk.name FROM vehicle_marks mk WHERE mk.id = d.lease_item_mark_id),
           'model_name', (SELECT md.name FROM vehicle_models md WHERE md.id = d.lease_item_model_id),
           'year', d.lease_item_year,
           'mileage', d.lease_item_mileage
         )
       )
  FROM deals d
 WHERE committees.deal_id = d.id
   AND d.lease_item_model_id IS NOT NULL
   AND json_extract(committees.snapshot_json, '$.lease_item') IS NULL;
