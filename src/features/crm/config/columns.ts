import type { ColumnTotals } from '../types';

/**
 * Итоги пустого столбца: явный числовой ноль, а не отсутствие данных.
 * Столбцы канбана заданы в config/dealsColumns.json и читаются через
 * crmType.ts — второй копии названий и цветов здесь нет.
 */
export const EMPTY_COLUMN_TOTALS: ColumnTotals = {
  totalContractValueBYN: 0,
  state: 'ready',
};

