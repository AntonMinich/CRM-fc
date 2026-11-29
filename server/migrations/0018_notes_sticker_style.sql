-- 0018_notes_sticker_style.sql
-- Стиль оформления стикера: «пастель» (приглушённые тона) или «неон» (яркие).
ALTER TABLE stickers ADD COLUMN style TEXT NOT NULL DEFAULT 'pastel';
