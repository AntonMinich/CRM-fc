/**
 * Поиск и отбор сделок CRM: диапазон дат создания, поиск по наименованию сделки,
 * ФИО клиента и цифрам телефона. Отбор и поиск применяются вместе.
 */

import { extractNationalDigits } from './phone.mjs';

/** В запросе есть буквы: значит, это поиск по тексту (наименование, ФИО). */
const LETTERS = /[a-zа-яё]/i;

/**
 * Разбирает поисковый запрос.
 *
 * Цифры телефона приводятся той же функцией, что в форме клиента, поэтому
 * `+375 (44) 757-40-55`, `375447574055` и `8 044 757-40-55` дают один набор цифр.
 *
 * @param {unknown} value значение параметра `search`
 * @returns {{ text: string, tokens: string[], digits: string, byPhone: boolean }}
 */
export function parseDealQuery(value) {
  const text = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  return {
    text,
    tokens: text === '' ? [] : text.toLocaleLowerCase('ru').split(' '),
    digits: extractNationalDigits(text),
    byPhone: text !== '' && !LETTERS.test(text),
  };
}

/** Дата создания сделки в формате YYYY-MM-DD. */
function createdDate(deal) {
  return String(deal.created_at ?? '').slice(0, 10);
}

/**
 * Сделка попадает в диапазон дат создания (границы включительно).
 * Пустая граница не ограничивает.
 */
export function matchesDateRange(deal, dateFrom, dateTo) {
  const date = createdDate(deal);
  if (date === '') return true;
  if (dateFrom !== '' && date < dateFrom) return false;
  if (dateTo !== '' && date > dateTo) return false;
  return true;
}

/** Текстовое совпадение: наименование сделки и ФИО клиента, без учёта регистра. */
function matchesText(deal, tokens) {
  const haystack = [deal.title, deal.client_full_name]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase('ru');
  return tokens.every((token) => haystack.includes(token));
}

/**
 * Поиск по наименованию, ФИО клиента и цифрам телефона. Номер сравнивается по
 * цифрам: маска и пробелы не важны.
 */
export function matchesDealSearch(deal, query) {
  if (query.text === '') return true;
  if (matchesText(deal, query.tokens)) return true;
  return (
    query.digits !== '' &&
    extractNationalDigits(deal.client_phone ?? '').includes(query.digits)
  );
}

/**
 * Отбор сделок: диапазон дат, поиск и отбор по ответственным применяются вместе.
 * Ответственный сделки — её менеджер (`manager_user_id`).
 */
export function filterDeals(
  deals,
  { search = '', dateFrom = '', dateTo = '', responsible = [] } = {},
) {
  const query = parseDealQuery(search);
  const byResponsible =
    responsible.length === 0
      ? deals
      : deals.filter((deal) => responsible.includes(deal.manager_user_id));
  return byResponsible.filter(
    (deal) => matchesDateRange(deal, dateFrom, dateTo) && matchesDealSearch(deal, query),
  );
}
