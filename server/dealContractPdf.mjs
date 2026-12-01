/**
 * Формирование PDF «Договор лизинга».
 *
 * Страница 1 — данные сделки (без данных комитета и его результата): клиент,
 * поставщик, канал, менеджер, суммы и параметры лизинга; дата формирования — в
 * шапке. Страницы 2 и далее — действующий график лизинговых платежей тем же
 * видом, что и PDF графика: тело графика берётся из модуля графика, второй
 * функции формирования нет. PDF собирает Chromium — как и для графика.
 */

import { ADDRESS_COLUMNS } from './validation.mjs';
import { formatScheduleAmount, formatScheduleDate } from './dealSchedule.mjs';
import { dealScheduleBody, dealScheduleStyles } from './dealSchedulePdf.mjs';

/** Подписи адресных полей клиента: ключи совпадают с колонками базы. */
const ADDRESS_LABELS = {
  reg_postal_code: 'Индекс (регистрация)',
  reg_country: 'Страна (регистрация)',
  reg_city: 'Город (регистрация)',
  reg_street: 'Улица (регистрация)',
  reg_house: 'Дом (регистрация)',
  reg_building: 'Корпус (регистрация)',
  reg_apartment: 'Квартира (регистрация)',
  res_postal_code: 'Индекс (проживание)',
  res_country: 'Страна (проживание)',
  res_city: 'Город (проживание)',
  res_street: 'Улица (проживание)',
  res_house: 'Дом (проживание)',
  res_building: 'Корпус (проживание)',
  res_apartment: 'Квартира (проживание)',
};

/** Экранирование текста для HTML. */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Число с двумя знаками и запятой: ставка и срок в договоре. */
function numberText(value) {
  if (value === null || value === undefined || value === '') return '';
  return String(value).replace('.', ',');
}

/** Строка таблицы «подпись — значение»; пустое значение пропускается. */
function dataRow(label, value) {
  const text = value === null || value === undefined ? '' : String(value).trim();
  if (text === '') return '';
  return `<tr><td class="contract__label">${escapeHtml(label)}</td><td class="contract__value">${escapeHtml(text)}</td></tr>`;
}

/** Строки данных страницы 1: сделка, клиент (с адресами), поставщик и лизинг. */
function dealRows({ deal, client }) {
  const rows = [
    ['Наименование сделки', deal.title],
    ['Клиент', deal.client_full_name],
    ['Телефон', client?.phone],
    ['E-mail', client?.email],
    ['Поставщик', deal.supplier_name],
    ['Канал', deal.channel_value],
    ['Ответственный менеджер', deal.manager_full_name],
    ['Потенциал, BYN', formatScheduleAmount(deal.potential)],
    ['Стоимость предмета лизинга, BYN', formatScheduleAmount(deal.lease_value)],
    ['Срок лизинга, мес', numberText(deal.lease_term_months)],
    ['Ставка, %', numberText(deal.lease_rate_percent)],
    ['Аванс, BYN', formatScheduleAmount(deal.advance_amount)],
    ['Дата оплаты аванса', deal.advance_date ? formatScheduleDate(deal.advance_date) : ''],
    ['Ставка НДС, %', deal.vat_mode === '20' ? '20' : 'Без НДС'],
    ['Комментарий', deal.comment],
  ];
  for (const field of ADDRESS_COLUMNS) {
    rows.push([ADDRESS_LABELS[field] ?? field, client?.[field]]);
  }
  return rows.map(([label, value]) => dataRow(label, value)).join('');
}

/** Стили страницы договора: значения переносятся, страница одна. */
function contractStyles() {
  return `.contract { font-size: 10.5pt; }
    .contract__head { margin-bottom: 12px; }
    .contract h1 { margin: 0 0 4px; font-size: 13pt; font-weight: 700; text-align: center; }
    .contract__formed { text-align: center; font-size: 10pt; }
    .contract table { border-collapse: collapse; width: 100%; }
    .contract td { border: 0.5pt solid #000; padding: 3px 5px; vertical-align: top; }
    .contract__label { width: 42%; font-weight: 700; }
    .contract__value { word-break: break-word; overflow-wrap: anywhere; }
    .contract__break { break-before: page; page-break-before: always; }`;
}

/** HTML договора: страница данных сделки и график со следующей страницы. */
export function dealContractHtml({ deal, client, schedule, formedAt }) {
  return `<!doctype html>
<html lang="ru">
  <head>
    <meta charset="utf-8" />
    <title>ДОГОВОР ЛИЗИНГА</title>
    <style>${contractStyles()}${dealScheduleStyles()}</style>
  </head>
  <body>
    <section class="contract">
      <div class="contract__head">
        <h1>ДОГОВОР ЛИЗИНГА</h1>
        <div class="contract__formed">Дата формирования: ${escapeHtml(formatScheduleDate(formedAt))} ${escapeHtml(formatScheduleTime(formedAt))}</div>
      </div>
      <table><tbody>${dealRows({ deal, client })}</tbody></table>
    </section>
    <div class="contract__break"></div>
    ${dealScheduleBody({ schedule, deal })}
  </body>
</html>`;
}

/** Время формирования «чч:мм» для шапки договора. */
function formatScheduleTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (part) => String(part).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Формирует PDF договора: A4 книжный, страница данных и страницы графика.
 * @param {{ deal: object, client: object|null, schedule: object, formedAt: string }} params
 * @returns {Promise<Buffer>} содержимое PDF
 */
export async function renderDealContractPdf({ deal, client, schedule, formedAt }) {
  const { chromium } = await import('playwright');
  const html = dealContractHtml({ deal, client, schedule, formedAt });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: false,
      displayHeaderFooter: false,
      margin: { top: '12mm', right: '10mm', bottom: '12mm', left: '12mm' },
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close().catch(() => {});
  }
}
