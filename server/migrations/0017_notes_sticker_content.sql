-- 0017_notes_sticker_content.sql
-- Форматированный текст стикера: HTML с выделением жирным/курсивом и размером
-- фрагмента. text остаётся простым текстом для маски и совместимости.
ALTER TABLE stickers ADD COLUMN content TEXT;