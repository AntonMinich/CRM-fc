/** Тип CRM на вкладке «Сделки» и наборы столбцов канбана (пока заглушки). */

import type { KanbanColumnConfig } from '../types';
import { KANBAN_COLUMNS } from './columns';

export type DealsCrmType = 'auto' | 'other';

/** Варианты выпадающего списка «CRM» на вкладке «Сделки». */
export const DEALS_CRM_TYPES: readonly { value: DealsCrmType; label: string }[] = [
  { value: 'auto', label: 'Авто' },
  { value: 'other', label: 'Иные' },
];

/** Цвета шапок берутся из согласованной палитры канбана сделок. */
const HEADER_COLORS = KANBAN_COLUMNS.map((column) => column.headerColor);

/**
 * Названия столбцов по типу CRM: заглушки, которые позже заменяются реальными
 * без правки логики доски.
 */
export const DEALS_CRM_COLUMN_TITLES: Record<DealsCrmType, readonly string[]> = {
  auto: ['Столбец 1', 'Столбец 2', 'Столбец 3', 'Столбец 4', 'Столбец 5'],
  other: ['Столбец 1', 'Столбец 2', 'Столбец 3', 'Столбец 4'],
};

/** Конфигурация столбцов для выбранного типа CRM. */
export function dealsCrmColumns(crmType: DealsCrmType): readonly KanbanColumnConfig[] {
  return DEALS_CRM_COLUMN_TITLES[crmType].map((title, index) => ({
    id: `${crmType}-${index + 1}`,
    title,
    order: index + 1,
    headerColor: HEADER_COLORS[index] ?? HEADER_COLORS[0],
  }));
}

/** Значение по умолчанию и ключ сохранения выбора в браузере. */
export const DEFAULT_DEALS_CRM: DealsCrmType = 'auto';
export const DEALS_CRM_STORAGE_KEY = 'fincode-deals-crm';

/** Сохранённый выбор CRM или значение по умолчанию. */
export function readDealsCrm(): DealsCrmType {
  try {
    const saved = window.localStorage.getItem(DEALS_CRM_STORAGE_KEY);
    return DEALS_CRM_TYPES.some((item) => item.value === saved)
      ? (saved as DealsCrmType)
      : DEFAULT_DEALS_CRM;
  } catch {
    return DEFAULT_DEALS_CRM;
  }
}

/** Сохранение выбора CRM: ошибка хранилища не прерывает работу. */
export function storeDealsCrm(type: DealsCrmType): void {
  try {
    window.localStorage.setItem(DEALS_CRM_STORAGE_KEY, type);
  } catch {
    /* сохранение между сеансами не гарантируется */
  }
}