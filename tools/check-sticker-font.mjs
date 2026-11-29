/**
 * Проверка логики размера шрифта стикера: шаг ±1 px и границы 12–24 px.
 * Размер меняется только для всего текста стикера.
 * Запуск: npm run check:sticker-font
 */

import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MODULE_URL = pathToFileURL(
  resolve(PROJECT_ROOT, 'src/features/notes/config/stickerStyles.ts'),
).href;

const { STICKER_LIMITS, clampFontSize, stepFontSize } = await import(MODULE_URL);

const results = [];
let failed = 0;

function check(condition, title, detail = '') {
  const ok = Boolean(condition);
  if (!ok) failed += 1;
  results.push({ ok, title, detail });
}

// --- «A+» и «A−»: шаг 1 px -------------------------------------------------
check(stepFontSize(14, 1) === 15, '«A+» увеличивает на 1 px', String(stepFontSize(14, 1)));
check(stepFontSize(14, -1) === 13, '«A−» уменьшает на 1 px', String(stepFontSize(14, -1)));
check(
  stepFontSize(stepFontSize(14, 1), -1) === 14,
  'После «A+» шаг «A−» возвращает прежний размер',
  String(stepFontSize(stepFontSize(14, 1), -1)),
);
check(
  stepFontSize(stepFontSize(14, -1), 1) === 14,
  'После «A−» шаг «A+» возвращает прежний размер',
  String(stepFontSize(stepFontSize(14, -1), 1)),
);

// --- Границы 12 и 24 -------------------------------------------------------
check(STICKER_LIMITS.minFontSize === 12 && STICKER_LIMITS.maxFontSize === 24, 'Диапазон 12–24 px');
check(stepFontSize(12, -1) === 12, 'На нижней границе «A−» неактивна', String(stepFontSize(12, -1)));
check(stepFontSize(24, 1) === 24, 'На верхней границе «A+» неактивна', String(stepFontSize(24, 1)));
check(stepFontSize(12, 1) === 13, 'От нижней границы «A+» работает', String(stepFontSize(12, 1)));
check(stepFontSize(24, -1) === 23, 'От верхней границы «A−» работает', String(stepFontSize(24, -1)));
check(
  clampFontSize(11) === 12 && clampFontSize(25) === 24,
  'Ограничитель держит диапазон 12–24',
  `${clampFontSize(11)}/${clampFontSize(25)}`,
);

for (const { ok, title, detail } of results) {
  console.log(`${ok ? 'ок  ' : 'ОШИБКА'} ${title}${detail ? ` — ${detail}` : ''}`);
}

console.log(
  failed === 0
    ? `\nВсе проверки размера шрифта стикера пройдены (${results.length}).`
    : `\nОшибок: ${failed} из ${results.length}`,
);

process.exitCode = failed === 0 ? 0 : 1;
