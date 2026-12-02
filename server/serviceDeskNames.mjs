/**
 * ФИО из частей: незаполненные части пропускаются.
 * Общий помощник для запросов Service Desk.
 */

export function fullName(lastName, firstName, middleName) {
  return [lastName, firstName, middleName]
    .map((part) => (part ?? '').trim())
    .filter((part) => part !== '')
    .join(' ');
}
