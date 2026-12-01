/**
 * Формирование PDF графика лизинговых платежей.
 *
 * Вид повторяет образец: A4 книжный, шрифт с кириллицей (Times New Roman),
 * справа вверху «Приложение», по центру заголовок, таблица параметров и таблица
 * графика с повторяющейся шапкой. PDF собирает Chromium: своей библиотеки PDF в
 * проекте нет, а Chromium уже используется в тестах.
 *
 * Сохранённые файлы не хранятся: PDF формируется по требованию.
 */

import {
  DEAL_SCHEDULE_EMPTY_CELL,
  formatScheduleAmount,
  formatScheduleDate,
} from './dealSchedule.mjs';

/** Подписи таблицы параметров. */
const PARAMETER_LABELS = {
  valueWithVat: 'Стоимость предмета лизинга с НДС, BYN',
  vatMode: 'Ставка НДС, %',
  vatAmount: 'Сумма НДС, BYN',
  termMonths: 'Срок лизинга, мес',
  advance: 'Авансовый платеж, сумма, BYN',
  advanceDate: 'Дата оплаты аванса',
  redemption: 'Выкупная стоимость, BYN',
};

/** Ширина колонок таблицы графика: без НДС и с НДС. */
const COLUMN_WIDTHS = {
  base: ['6%', '14%', '15%', '16%', '17%', '16%', '16%'],
  vat: ['5%', '11%', '12%', '13%', '14%', '13%', '13%', '9%', '10%'],
};

/** Прочерк в графах без значения. */
const DASH = DEAL_SCHEDULE_EMPTY_CELL;

/** Экранирование текста для HTML. */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Подпись менеджера с инициалами: «Фамилия Имя Отчество» -> «/И.О.Фамилия/». */
export function dealScheduleManagerSignature(fullName) {
  const parts = String(fullName ?? '')
    .trim()
    .split(/\s+/)
    .filter((part) => part !== '');
  if (parts.length === 0) return '';
  const [lastName, firstName, middleName] = parts;
  const initials = [firstName, middleName]
    .filter(Boolean)
    .map((part) => `${part[0].toUpperCase()}.`)
    .join('');
  return `/${initials}${lastName}/`;
}

/** Шапка таблицы графика: названия колонок и их номера. */
function tableHead(withVat) {
  const titles = [
    '№ п/п',
    'Дата платежа (не позднее)',
    'Расчетный период',
    'Лизинговый платеж, BYN (гр.5 + гр.6)',
    'Возмещение контрактной стоимости без НДС, BYN',
    'Вознаграждение Лизингодателя без НДС, BYN',
    'Остаток контрактной стоимости без НДС, BYN',
  ];
  if (withVat) {
    titles.push('НДС 20%, BYN', 'Лизинговый платеж с НДС, BYN (гр.4 + гр.8)');
  }
  const numbers = titles.map((_, index) => `<th>${index + 1}</th>`).join('');
  return `<thead>
      <tr>${titles.map((title) => `<th>${escapeHtml(title)}</th>`).join('')}</tr>
      <tr>${numbers}</tr>
    </thead>`;
}

/** Строка АВАНС: дата аванса, прочерки и остаток контрактной стоимости. */
function advanceRow(schedule, withVat) {
  const dashes = `<td class="dash">${DASH}</td>`.repeat(4);
  const vatDashes = withVat ? `<td class="dash">${DASH}</td>`.repeat(2) : '';
  return `<tr>
      <td>АВАНС</td>
      <td class="center">${escapeHtml(formatScheduleDate(schedule.advance.date))}</td>
      ${dashes}
      <td class="num">${escapeHtml(formatScheduleAmount(schedule.advance.balance))}</td>
      ${vatDashes}
    </tr>`;
}

/** Строка платежа: номер, дата, расчётный период, суммы и остаток. */
function paymentRow(row, withVat) {
  const vatCells = withVat
    ? `<td class="num">${escapeHtml(formatScheduleAmount(row.vat))}</td>
      <td class="num">${escapeHtml(formatScheduleAmount(row.paymentWithVat))}</td>`
    : '';
  return `<tr>
      <td class="center">${row.number}</td>
      <td class="center">${escapeHtml(formatScheduleDate(row.date))}</td>
      <td>${escapeHtml(row.period)}</td>
      <td class="num">${escapeHtml(formatScheduleAmount(row.payment))}</td>
      <td class="num">${escapeHtml(formatScheduleAmount(row.principal))}</td>
      <td class="num">${escapeHtml(formatScheduleAmount(row.interest))}</td>
      <td class="num">${escapeHtml(formatScheduleAmount(row.balance))}</td>
      ${vatCells}
    </tr>`;
}

/** Итоговая строка: суммы по колонкам платежей, прочерк в остальных графах. */
function totalsRow(schedule, withVat) {
  const vatCells = withVat
    ? `<td class="num">${escapeHtml(formatScheduleAmount(schedule.totals.vat))}</td>
      <td class="num">${escapeHtml(formatScheduleAmount(schedule.totals.paymentWithVat))}</td>`
    : '';
  return `<tr class="totals">
      <td>ИТОГО</td>
      <td class="dash">${DASH}</td>
      <td class="dash">${DASH}</td>
      <td class="num">${escapeHtml(formatScheduleAmount(schedule.totals.payment))}</td>
      <td class="num">${escapeHtml(formatScheduleAmount(schedule.totals.principal))}</td>
      <td class="num">${escapeHtml(formatScheduleAmount(schedule.totals.interest))}</td>
      <td class="dash">${DASH}</td>
      ${vatCells}
    </tr>`;
}


/** Таблица параметров лизинга: значения жирным справа. */
function parametersTable(schedule) {
  const rows = [
    [PARAMETER_LABELS.valueWithVat, formatScheduleAmount(schedule.valueWithVat)],
    [PARAMETER_LABELS.vatMode, schedule.vatModeLabel],
    [PARAMETER_LABELS.vatAmount, formatScheduleAmount(schedule.vatAmount)],
    [PARAMETER_LABELS.termMonths, String(schedule.termMonths)],
    [PARAMETER_LABELS.advance, formatScheduleAmount(schedule.advanceWithVat)],
    [PARAMETER_LABELS.advanceDate, formatScheduleDate(schedule.advanceDate)],
    [PARAMETER_LABELS.redemption, formatScheduleAmount(0)],
  ];
  return `<table class="params">
      ${rows
        .map(
          ([label, value]) =>
            `<tr><td>${escapeHtml(label)}</td><td class="params__value">${escapeHtml(value)}</td></tr>`,
        )
        .join('')}
    </table>`;
}

/** Таблица графика: шапка повторяется на каждой странице, строки не рвутся. */
function scheduleTable(schedule) {
  const withVat = schedule.vatMode === '20';
  const widths = (withVat ? COLUMN_WIDTHS.vat : COLUMN_WIDTHS.base)
    .map((width) => `<col style="width: ${width}" />`)
    .join('');
  const rows = [
    advanceRow(schedule, withVat),
    ...schedule.payments.map((row) => paymentRow(row, withVat)),
    totalsRow(schedule, withVat),
  ].join('\n');

  return `<table class="schedule${withVat ? ' schedule--vat' : ''}">
      <colgroup>${widths}</colgroup>
      ${tableHead(withVat)}
      <tbody>${rows}</tbody>
    </table>`;
}

/** Блок подписей последней страницы: лизингодатель и лизингополучатель. */
function signBlock(deal) {
  const manager = dealScheduleManagerSignature(deal.manager_full_name);
  const client = String(deal.client_full_name ?? '').trim();
  return `<div class="sign-block">
      <div class="sign-col">
        <div class="sign-org">ЛИЗИНГОДАТЕЛЬ</div>
        <div class="sign-orgname">ООО «ФИНАНСОВЫЙ КОД»</div>
        <div class="sign-role">Специалист по лизингу</div>
        <div class="sign-line"></div>
        <div class="sign-name">${escapeHtml(manager)}</div>
      </div>
      <div class="sign-col">
        <div class="sign-org">ЛИЗИНГОПОЛУЧАТЕЛЬ</div>
        <div class="sign-line"></div>
        <div class="sign-name">${escapeHtml(client === '' ? '' : `/${client}/`)}</div>
      </div>
    </div>`;
}

/** Подвал страницы: подписи по краям и номер страницы посередине. */
function footerTemplate() {
  const style = 'font-family: Arial, sans-serif; font-size: 9px; color: #000; padding: 0 10mm;';
  return `<div style="${style} display: flex; justify-content: space-between; align-items: flex-end;">
      <span>ЛИЗИНГОДАТЕЛЬ________________</span>
      <span><span class="pageNumber"></span> / <span class="totalPages"></span></span>
      <span>ЛИЗИНГОПОЛУЧАТЕЛЬ________________</span>
    </div>`;
}

/** Стили документа: только чёрный цвет, сетка тонкая, фон белый. */
function documentStyles() {
  return `* { box-sizing: border-box; }
    body { margin: 0; color: #000; background: #fff; font-family: 'Times New Roman', 'Liberation Serif', serif; font-size: 11pt; }
    .appendix { text-align: right; }
    .appendix__title { font-family: Arial, sans-serif; font-weight: 700; }
    h1 { margin: 16px 0 20px; font-size: 13pt; font-weight: 700; text-align: center; }
    table { border-collapse: collapse; width: 100%; }
    .params { margin-bottom: 18px; }
    .params td { padding: 2px 0; vertical-align: top; }
    .params__value { text-align: right; font-weight: 700; white-space: nowrap; }
    .schedule { font-size: 8.5pt; table-layout: fixed; }
    .schedule th, .schedule td { border: 0.5pt solid #000; padding: 2px 3px; vertical-align: middle; }
    .schedule th { font-weight: 700; text-align: center; }
    .schedule td.center { text-align: center; }
    .schedule td.num { text-align: right; white-space: nowrap; }
    .schedule td.dash { text-align: center; }
    .schedule tr { break-inside: avoid; page-break-inside: avoid; }
    .schedule thead { display: table-header-group; }
    .schedule .totals td { font-weight: 700; }
    .sign-block { display: flex; justify-content: space-between; gap: 30px; margin-top: 28px; break-inside: avoid; page-break-inside: avoid; }
    .sign-col { width: 46%; }
    .sign-org { font-family: Arial, sans-serif; font-weight: 700; }
    .sign-orgname { margin-top: 2px; }
    .sign-role { margin-top: 16px; }
    .sign-line { width: 60%; margin-top: 4px; border-bottom: 0.75pt solid #000; }
    .sign-name { margin-top: 3px; }`;
}

/** Стили документа графика: используются и в договоре — вид тот же. */
export function dealScheduleStyles() {
  return documentStyles();
}

/** Тело документа графика: заголовок, параметры, таблица и подписи. */
export function dealScheduleBody({ schedule, deal }) {
  return `<div class="appendix">
      <div class="appendix__title">Приложение</div>
      <div class="appendix__note">к Информации о возможных условиях лизинга</div>
    </div>
    <h1>ПРЕДВАРИТЕЛЬНЫЙ ГРАФИК ЛИЗИНГОВЫХ ПЛАТЕЖЕЙ</h1>
    ${parametersTable(schedule)}
    ${scheduleTable(schedule)}
    ${signBlock(deal)}`;
}

/** HTML документа графика: единый шаблон и для PDF, и для проверки вида. */
export function dealScheduleHtml({ schedule, deal }) {
  return `<!doctype html>
<html lang="ru">
  <head>
    <meta charset="utf-8" />
    <title>ПРЕДВАРИТЕЛЬНЫЙ ГРАФИК ЛИЗИНГОВЫХ ПЛАТЕЖЕЙ</title>
    <style>${dealScheduleStyles()}</style>
  </head>
  <body>
    ${dealScheduleBody({ schedule, deal })}
  </body>
</html>`;
}

/**
 * Формирует PDF графика: A4 книжный, подписи в подвале каждой страницы,
 * шапка таблицы повторяется. Сохранённые файлы не хранятся.
 * @param {{ schedule: object, deal: object }} params
 * @returns {Promise<Buffer>} содержимое PDF
 */
export async function renderDealSchedulePdf({ schedule, deal }) {
  const { chromium } = await import('playwright');
  const html = dealScheduleHtml({ schedule, deal });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: false,
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate: footerTemplate(),
      margin: { top: '12mm', right: '10mm', bottom: '18mm', left: '12mm' },
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close().catch(() => {});
  }
}
