/** Стили стикеров: палитра, границы размеров и значения по умолчанию. */

export const STICKER_LIMITS = {
  minFontSize: 12,
  maxFontSize: 24,
  minWidth: 180,
  maxWidth: 480,
  minHeight: 140,
  maxHeight: 480,
  defaultWidth: 240,
  defaultHeight: 200,
  defaultFontSize: 14,
  text: 2000,
} as const;

/** Приглушённые цвета для тёмной темы: фон и рамка стикера. */
export const STICKER_COLORS: readonly {
  id: string;
  label: string;
  background: string;
  border: string;
}[] = [
  { id: 'yellow', label: 'Жёлтый', background: '#453d22', border: '#7d6c35' },
  { id: 'green', label: 'Зелёный', background: '#26402f', border: '#41704f' },
  { id: 'blue', label: 'Синий', background: '#22344a', border: '#3d5c7d' },
  { id: 'purple', label: 'Сиреневый', background: '#322a45', border: '#5a4b7c' },
  { id: 'pink', label: 'Розовый', background: '#432835', border: '#7a4b60' },
  { id: 'orange', label: 'Оранжевый', background: '#453026', border: '#7d5541' },
  { id: 'teal', label: 'Бирюзовый', background: '#1f3a3a', border: '#3a6b6a' },
  { id: 'grey', label: 'Серый', background: '#2b303b', border: '#4b5261' },
];

export const DEFAULT_STICKER_COLOR = 'yellow';

export function stickerColor(id: string) {
  return STICKER_COLORS.find((color) => color.id === id) ?? STICKER_COLORS[0];
}

/** Ограничивает размер шрифта допустимым диапазоном 12–24 px (целое число). */
export function clampFontSize(value: number): number {
  return Math.min(STICKER_LIMITS.maxFontSize, Math.max(STICKER_LIMITS.minFontSize, Math.round(value)));
}

/** Шаг размера шрифта на ±1 px; на границе диапазона возвращает текущий размер. */
export function stepFontSize(current: number, delta: number): number {
  return clampFontSize(Math.round(current) + delta);
}