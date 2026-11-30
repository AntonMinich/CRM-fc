/** Тип CRM на вкладке «Сделки» и наборы столбцов канбана (пока заглушки). */

import type { KanbanColumnConfig } from '../types';

export type DealsCrmType = 'auto' | 'other';

/** Варианты выпадающего списка «CRM» на вкладке «Сделки». */
export const DEALS_CRM_TYPES: readonly { value: DealsCrmType; label: string }[] = [
  { value: 'auto', label: 'Авто' },
  { value: 'other', label: 'Иные' },
];

/** Зелёный и красный закреплены за частями «Выиграна» и «Проиграна». */
export const DEALS_WIN_COLOR = '#2E7D4F';
export const DEALS_LOSS_COLOR = '#B0413E';

/**
 * Цвета шапок столбцов. Внутри одной CRM цвета не повторяются, зелёный и
 * красный не используются: они зарезервированы под «Выиграна» и «Проиграна».
 */
const DEALS_CRM_COLUMN_COLORS: Record<DealsCrmType, readonly string[]> = {
  auto: ['#3459BD', '#307CA0', '#22827C', '#8E5FA6'],
  other: ['#3459BD', '#307CA0', '#22827C', '#8E5FA6'],
};

/** Заголовок объединённого столбца «Завершено». */
const DEALS_DONE_COLOR = '#917025';

/** Названия столбцов CRM «Иные»: не меняются. */
const DEALS_OTHER_TITLES: readonly string[] = [
  'Столбец 1',
  'Столбец 2',
  'Столбец 3',
  'Столбец 4',
];

/**
 * Столбцы канбана для выбранного типа CRM — единый источник и для канбана, и
 * для списка статусов карточки сделки.
 *
 * У CRM «Авто» последний столбец — «Завершено»: он делится на «Выиграна» и
 * «Проиграна». У «Иные» названия и число столбцов не меняются.
 */
export function dealsCrmColumns(crmType: DealsCrmType): readonly KanbanColumnConfig[] {
  if (crmType === 'auto') {
    const colors = DEALS_CRM_COLUMN_COLORS.auto;
    return [
      { id: 'auto-1', title: 'Новая', order: 1, headerColor: colors[0] },
      { id: 'auto-2', title: 'Коммерческое предложение', order: 2, headerColor: colors[1] },
      { id: 'auto-3', title: 'Столбец 3', order: 3, headerColor: colors[2] },
      { id: 'auto-4', title: 'Столбец 4', order: 4, headerColor: colors[3] },
      {
        id: 'auto-5',
        title: 'Завершено',
        order: 5,
        headerColor: DEALS_DONE_COLOR,
        children: [
          { id: 'auto-5-win', title: 'Выиграна', order: 1, headerColor: DEALS_WIN_COLOR },
          { id: 'auto-5-loss', title: 'Проиграна', order: 2, headerColor: DEALS_LOSS_COLOR },
        ],
      },
    ];
  }

  const colors = DEALS_CRM_COLUMN_COLORS.other;
  return DEALS_OTHER_TITLES.map((title, index) => ({
    id: `other-${index + 1}`,
    title,
    order: index + 1,
    headerColor: colors[index],
  }));
}

/** Статус «Проиграна»: для него обязательна причина проигрыша. */
export const DEALS_LOSS_STATUS = 'auto-5-loss';

/**
 * Статусы для выпадающего списка карточки: у столбца с частями берутся сами
 * части («Выиграна», «Проиграна»), а не объединяющий столбец «Завершено».
 */
export function dealStatuses(crmType: DealsCrmType): readonly KanbanColumnConfig[] {
  const result: KanbanColumnConfig[] = [];
  for (const column of dealsCrmColumns(crmType)) {
    if (column.children?.length) result.push(...column.children);
    else result.push(column);
  }
  return result;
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

/** Ключ хранения свёрнутой части «Завершено»: свой для каждой CRM. */
const DEALS_COLLAPSED_STORAGE_PREFIX = 'fincode-deals-collapsed-';

/** Идентификатор свёрнутой части или null, если обе развёрнуты. */
export function readCollapsedPart(crmType: DealsCrmType): string | null {
  try {
    return window.localStorage.getItem(DEALS_COLLAPSED_STORAGE_PREFIX + crmType);
  } catch {
    return null;
  }
}

/** Сохранение свёрнутой части: null — обе части развёрнуты. */
export function storeCollapsedPart(crmType: DealsCrmType, partId: string | null): void {
  try {
    if (partId === null) {
      window.localStorage.removeItem(DEALS_COLLAPSED_STORAGE_PREFIX + crmType);
    } else {
      window.localStorage.setItem(DEALS_COLLAPSED_STORAGE_PREFIX + crmType, partId);
    }
  } catch {
    /* сохранение между сеансами не гарантируется */
  }
}