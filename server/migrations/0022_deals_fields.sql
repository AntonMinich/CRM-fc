-- 0022_deals_fields.sql
-- Новые поля карточки сделки: поставщик, канал и причина проигрыша.
-- Все три необязательны на уровне базы: причина проигрыша обязательна только
-- для статуса «Проиграна» и проверяется в API.

ALTER TABLE deals ADD COLUMN supplier_id TEXT REFERENCES suppliers (id);
ALTER TABLE deals ADD COLUMN channel_value_id TEXT REFERENCES dictionary_values (id);
ALTER TABLE deals ADD COLUMN loss_reason_value_id TEXT REFERENCES dictionary_values (id);
