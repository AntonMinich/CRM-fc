/**
 * Проверка выбора CRM на вкладке «Сделки»: кастомный список, значения,
 * число столбцов канбана, сохранение выбора, клавиатура.
 * Запуск: npm run check:deals-crm (нужна сборка dist).
 */

import { rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';

import { dealCardValue } from '../src/features/crm/utils/dealValue.ts';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DB_FILE = join(PROJECT_ROOT, 'data', `_check-deals-crm-${process.pid}.db`);
process.env.FINCODE_DB = DB_FILE;

for (const suffix of ['', '-wal', '-shm']) {
  rmSync(`${DB_FILE}${suffix}`, { force: true });
}

const { startAppServer } = await import('../server/index.mjs');

const results = [];
let failed = 0;

function check(condition, title, detail = '') {
  const ok = Boolean(condition);
  if (!ok) failed += 1;
  results.push({ ok, title, detail });
}

// Сумма карточки сделки: на «Новая» — «Потенциал», на остальных этапах —
// стоимость действующего графика, а без графика снова «Потенциал».
check(
  dealCardValue(true, 1000, 2500) === 1000,
  'На «Новая» сумма карточки равна потенциалу',
  String(dealCardValue(true, 1000, 2500)),
);
check(
  dealCardValue(false, 1000, 2500) === 2500,
  'На другом этапе сумма карточки равна стоимости действующего графика',
  String(dealCardValue(false, 1000, 2500)),
);
check(
  dealCardValue(false, 1000, null) === 1000,
  'Без действующего графика на другом этапе показывается потенциал',
  String(dealCardValue(false, 1000, null)),
);

const server = await startAppServer({ port: 4176, host: '127.0.0.1' });
const browser = await chromium.launch();

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  // Вход: разделы CRM доступны только с активной сессией.
  await page.context().request.post(`${server.url}/api/auth/login`, {
    data: { login: 'minich', password: '111111' },
  });
  const read = () =>
    page.evaluate(() => {
      const button = document.querySelector('#deals-crm');
      return {
        value: button?.querySelector('.crm-type__value')?.textContent ?? null,
        expanded: button?.getAttribute('aria-expanded') ?? null,
        titles: Array.from(
          document.querySelectorAll('.kanban-board > .kanban-column > .column-header .column-title'),
        ).map((title) => title.textContent),
        parts: Array.from(document.querySelectorAll('.kanban-part .column-title')).map(
          (title) => title.textContent,
        ),
        colors: Array.from(
          document.querySelectorAll(
            '.kanban-board > .kanban-column > .column-header, .kanban-part > .column-header',
          ),
        ).map((header) => getComputedStyle(header).backgroundColor),
        saved: window.localStorage.getItem('fincode-deals-crm'),
      };
    });

  await page.goto(`${server.url}/crm/deals`, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  const initial = await read();
  check(
    initial.value === 'Авто' &&
      initial.expanded === 'false' &&
      initial.titles.join('|') === 'Новая|Коммерческое предложение|Комитет|Подготовка документов|Отгрузка',
    'По умолчанию «Авто»: шесть столбцов',
    `${initial.value}: ${initial.titles.join('|')}`,
  );
  check(
    initial.parts.join('|') === 'Выиграна|Проиграна',
    'Столбец «Завершено» делится на «Выиграна» и «Проиграна»',
    initial.parts.join('|'),
  );
  check(
    new Set(initial.colors).size === initial.colors.length,
    'Цвета столбцов не повторяются',
    initial.colors.join('|'),
  );
  check(
    initial.colors.includes('rgb(46, 125, 79)') && initial.colors.includes('rgb(176, 65, 62)'),
    'Зелёный и красный закреплены за «Выиграна» и «Проиграна»',
    initial.colors.join('|'),
  );

  await page.locator('#deals-crm').click();
  const opened = await page.evaluate(() => ({
    expanded: document.querySelector('#deals-crm')?.getAttribute('aria-expanded'),
    options: Array.from(document.querySelectorAll('.crm-type__option')).map((option) => ({
      text: option.textContent?.trim(),
      selected: option.getAttribute('aria-selected'),
    })),
  }));
  check(
    opened.expanded === 'true' &&
      opened.options.length === 2 &&
      opened.options[0].text === 'Авто' &&
      opened.options[0].selected === 'true' &&
      opened.options[1].text === 'Иные',
    'Открытое меню: два пункта, выбранный отмечен',
    JSON.stringify(opened.options),
  );

  await page.getByRole('option', { name: 'Иные' }).click();
  await page.waitForTimeout(200);
  const other = await read();
  check(
    other.value === 'Иные' &&
      other.expanded === 'false' &&
      other.titles.join('|') === 'Столбец 1|Столбец 2|Столбец 3|Столбец 4' &&
      other.saved === 'other',
    '«Иные»: четыре столбца, выбор сохранён',
    `${other.value}: ${other.titles.join('|')}, в хранилище ${other.saved}`,
  );

  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(600);
  const reloaded = await read();
  check(
    reloaded.value === 'Иные' &&
      reloaded.titles.join('|') === 'Столбец 1|Столбец 2|Столбец 3|Столбец 4',
    'Выбор сохраняется после перезагрузки',
    `${reloaded.value}: ${reloaded.titles.join('|')}`,
  );

  // Клавиатура: Escape закрывает меню, ArrowDown + Enter выбирают «Авто».
  await page.locator('#deals-crm').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  const escaped = await read();
  check(escaped.expanded === 'false', 'Escape закрывает меню', String(escaped.expanded));

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  const byKeyboard = await read();
  check(
    byKeyboard.value === 'Авто' &&
      byKeyboard.titles.join('|') === 'Новая|Коммерческое предложение|Комитет|Подготовка документов|Отгрузка' &&
      byKeyboard.saved === 'auto',
    'Клавиатура: стрелки и Enter меняют выбор',
    `${byKeyboard.value}: ${byKeyboard.titles.join('|')}`,
  );
} finally {
  await browser.close().catch(() => {});
  await server.close().catch(() => {});
}

for (const { ok, title, detail } of results) {
  console.log(`${ok ? 'ок  ' : 'ОШИБКА'} ${title}${detail ? ` — ${detail}` : ''}`);
}

console.log(
  failed === 0
    ? `\nВсе проверки выбора CRM в сделках пройдены (${results.length}).`
    : `\nОшибок: ${failed} из ${results.length}`,
);

for (const suffix of ['', '-wal', '-shm']) {
  rmSync(`${DB_FILE}${suffix}`, { force: true });
}

process.exitCode = failed === 0 ? 0 : 1;