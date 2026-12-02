/**
 * Тип CRM на вкладке «Сделки» и наборы столбцов канбана.
 *
 * Названия и цвета столбцов заданы один раз — в общем конфиге
 * config/dealsColumns.json: его же читает сервер, поэтому названия статусов в
 * канбане, в списке статусов карточки и в истории сделки не расходятся.
 */

import dealsColumns from '../../../../config/dealsColumns.json';
import type { KanbanColumnConfig } from '../types';

export type DealsCrmType = 'auto' | 'other';

/** Описание столбца в общем конфиге. */
interface DealColumnConfig {
  id: string;
  title: string;
  headerColor: string;
  /** Этап «Коммерческое предложение»: с него доступна вкладка «График». */
  scheduleStage?: boolean;
  /** Статус «Проиграна»: для него обязательна причина проигрыша. */
  lossStatus?: boolean;
  children?: readonly DealColumnConfig[];
}

const DEAL_COLUMNS = dealsColumns as unknown as Record<DealsCrmType, readonly DealColumnConfig[]>;

/** Варианты выпадающего списка «CRM» на вкладке «Сделки». */
export const DEALS_CRM_TYPES: readonly { value: DealsCrmType; label: string }[] = [
  { value: 'auto', label: 'Авто' },
  { value: 'other', label: 'Иные' },
];

/** Конфигурация столбца: порядок задаётся позицией в общем конфиге. */
function toColumnConfig(column: DealColumnConfig, index: number): KanbanColumnConfig {
  const config: KanbanColumnConfig = {
    id: column.id,
    title: column.title,
    order: index + 1,
    headerColor: column.headerColor,
  };
  if (column.children?.length) {
    config.children = column.children.map((child, childIndex) =>
      toColumnConfig(child, childIndex),
    );
  }
  return config;
}

/** Все столбцы CRM, включая части: нужны для поиска отметок конфига. */
function allColumns(crmType: DealsCrmType): readonly DealColumnConfig[] {
  return (DEAL_COLUMNS[crmType] ?? []).flatMap((column) => [column, ...(column.children ?? [])]);
}

/**
 * Столбцы канбана для выбранного типа CRM — единый источник и для канбана, и
 * для списка статусов карточки сделки.
 *
 * У CRM «Авто» последний столбец — «Завершено»: он делится на «Выиграна» и
 * «Проиграна». У «Иные» названия и число столбцов не меняются.
 */
export function dealsCrmColumns(crmType: DealsCrmType): readonly KanbanColumnConfig[] {
  return (DEAL_COLUMNS[crmType] ?? []).map((column, index) => toColumnConfig(column, index));
}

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

/** Идентификаторы статусов CRM по порядку воронки. */
export function dealsCrmStatusIds(crmType: DealsCrmType): readonly string[] {
  return dealStatuses(crmType).map((column) => column.id);
}

/**
 * Первый этап воронки («Новая»): на нём сумма карточки и столбца берётся из
 * «Потенциала» сделки, а не из стоимости действующего графика.
 */
export function isDealInitialStage(crmType: DealsCrmType, status: string): boolean {
  return dealsCrmStatusIds(crmType)[0] === status;
}

/** Статус «Проиграна»: для него обязательна причина проигрыша. */
export const DEALS_LOSS_STATUS =
  allColumns('auto').find((column) => column.lossStatus)?.id ?? 'auto-5-loss';

/** Этап «Коммерческое предложение»: с него доступна вкладка «График». */
export function dealScheduleStageId(crmType: DealsCrmType): string | null {
  return allColumns(crmType).find((column) => column.scheduleStage)?.id ?? null;
}

/**
 * Доступна ли вкладка «График» для сделки: этап «Коммерческое предложение» и
 * последующие этапы воронки. До этого этапа вкладки нет; введённые значения
 * хранятся в сделке и при возврате на прежний этап не теряются.
 */
export function dealScheduleAvailable(crmType: DealsCrmType, status: string): boolean {
  const stageId = dealScheduleStageId(crmType);
  if (!stageId) return false;
  const statuses = dealsCrmStatusIds(crmType);
  const startIndex = statuses.indexOf(stageId);
  return startIndex >= 0 && statuses.indexOf(status) >= startIndex;
}

/**
 * Редактируется ли стоимость предмета лизинга: на этапе «Коммерческое
 * предложение» и на этапе «Комитет» — при пересмотре комитета стоимость
 * и график можно менять.
 */
export function dealScheduleCostEditable(crmType: DealsCrmType, status: string): boolean {
  if (dealScheduleStageId(crmType) === status) return true;
  return dealCommitteeStageId(crmType) === status;
}

/**
 * Обязателен ли предмет лизинга: поля вкладки обязательны на всех этапах, кроме
 * «Проиграна». Отметка «Предмет лизинга неизвестен» снимает обязательность.
 */
export function dealLeaseItemRequired(crmType: DealsCrmType, status: string): boolean {
  return status !== dealLossStatusId(crmType);
}

/** Статус «Проиграна» выбранной CRM: у «Иных» такого статуса нет. */
export function dealLossStatusId(crmType: DealsCrmType): string | null {
  return allColumns(crmType).find((column) => column.lossStatus)?.id ?? null;
}

/** Этап «Комитет» выбранной CRM: у «Иных» такого этапа нет. */
export function dealCommitteeStageId(crmType: DealsCrmType): string | null {
  return allColumns(crmType).find((column) => column.title === 'Комитет')?.id ?? null;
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
