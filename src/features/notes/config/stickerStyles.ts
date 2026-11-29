/** Палитры оформления стикеров, границы размеров и значения по умолчанию. */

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

/** Цвета фона и рамки стикера. */
export interface StickerPaletteColor {
  background: string;
  border: string;
}

/** Идентификаторы и подписи цветов — общие для всех стилей. */
export const STICKER_COLORS: readonly { id: string; label: string }[] = [
  { id: 'yellow', label: 'Жёлтый' },
  { id: 'green', label: 'Зелёный' },
  { id: 'blue', label: 'Синий' },
  { id: 'purple', label: 'Сиреневый' },
  { id: 'pink', label: 'Розовый' },
  { id: 'orange', label: 'Оранжевый' },
  { id: 'teal', label: 'Бирюзовый' },
  { id: 'grey', label: 'Серый' },
];

/** Стили оформления: приглушённая «пастель» и яркий «неон». */
export const STICKER_STYLES: readonly { id: string; label: string }[] = [
  { id: 'pastel', label: 'Пастель' },
  { id: 'neon', label: 'Неон' },
];

export const DEFAULT_STICKER_COLOR = 'yellow';
export const DEFAULT_STICKER_STYLE = 'pastel';

/** Цвета фона и рамки по стилю и идентификатору цвета. */
const STICKER_PALETTES: Record<string, Record<string, StickerPaletteColor>> = {
  pastel: {
    yellow: { background: '#453d22', border: '#7d6c35' },
    green: { background: '#26402f', border: '#41704f' },
    blue: { background: '#22344a', border: '#3d5c7d' },
    purple: { background: '#322a45', border: '#5a4b7c' },
    pink: { background: '#432835', border: '#7a4b60' },
    orange: { background: '#453026', border: '#7d5541' },
    teal: { background: '#1f3a3a', border: '#3a6b6a' },
    grey: { background: '#2b303b', border: '#4b5261' },
  },
  neon: {
    yellow: { background: '#5f5514', border: '#f5e250' },
    green: { background: '#1b5236', border: '#5df29b' },
    blue: { background: '#1b3f6b', border: '#62b6ff' },
    purple: { background: '#3a2566', border: '#b487ff' },
    pink: { background: '#5f2347', border: '#ff7bc4' },
    orange: { background: '#5f3a17', border: '#ffab57' },
    teal: { background: '#10494b', border: '#57efe6' },
    grey: { background: '#39414f', border: '#a6b3c9' },
  },
};

export function stickerColor(id: string, style: string = DEFAULT_STICKER_STYLE): StickerPaletteColor {
  const palette = STICKER_PALETTES[style] ?? STICKER_PALETTES[DEFAULT_STICKER_STYLE];
  return palette[id] ?? palette[DEFAULT_STICKER_COLOR];
}

/** Ограничивает размер шрифта допустимым диапазоном 12–24 px (целое число). */
export function clampFontSize(value: number): number {
  return Math.min(STICKER_LIMITS.maxFontSize, Math.max(STICKER_LIMITS.minFontSize, Math.round(value)));
}

/** Шаг размера шрифта на ±1 px; на границе диапазона возвращает текущий размер. */
export function stepFontSize(current: number, delta: number): number {
  return clampFontSize(Math.round(current) + delta);
}