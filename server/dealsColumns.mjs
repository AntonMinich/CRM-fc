/**
 * Столбцы сделок CRM: читаются из общего конфига config/dealsColumns.json.
 * Тот же файл использует интерфейс, поэтому названия статусов, порядок воронки
 * и этап «Коммерческое предложение» заданы один раз и не дублируются.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER_DIR = dirname(fileURLToPath(import.meta.url));
const CONFIG_FILE = join(SERVER_DIR, '..', 'config', 'dealsColumns.json');

/** Конфигурация столбцов по типам CRM. */
const COLUMNS = JSON.parse(readFileSync(CONFIG_FILE, 'utf8'));

/** Типы CRM в порядке объявления. */
export const DEAL_CRM_TYPES = Object.keys(COLUMNS);

/** Все столбцы CRM, включая части объединяющих столбцов. */
function allColumns(crmType) {
  return (COLUMNS[crmType] ?? []).flatMap((column) => [column, ...(column.children ?? [])]);
}

/**
 * Статусы CRM: у столбца с частями («Завершено») статусами служат сами части.
 * @returns {object[]} столбцы в порядке воронки
 */
function statusColumns(crmType) {
  const result = [];
  for (const column of COLUMNS[crmType] ?? []) {
    if (column.children?.length) result.push(...column.children);
    else result.push(column);
  }
  return result;
}

/** Допустимые статусы по типам CRM: идентификаторы столбцов в порядке воронки. */
export const DEAL_CRM_COLUMNS = Object.fromEntries(
  DEAL_CRM_TYPES.map((crmType) => [crmType, statusColumns(crmType).map((column) => column.id)]),
);

/** Названия статусов: в базе статус хранится идентификатором столбца. */
export const DEAL_STATUS_LABELS = Object.fromEntries(
  DEAL_CRM_TYPES.flatMap((crmType) =>
    statusColumns(crmType).map((column) => [column.id, column.title]),
  ),
);

/** Статус «Проиграна»: для него обязательна причина проигрыша. */
export const DEAL_LOSS_STATUS =
  DEAL_CRM_TYPES.flatMap((crmType) => allColumns(crmType)).find((column) => column.lossStatus)?.id ??
  'auto-5-loss';

/** Этап «Коммерческое предложение»: с него доступна вкладка «График». */
export const DEAL_SCHEDULE_STAGE = Object.fromEntries(
  DEAL_CRM_TYPES.map((crmType) => [
    crmType,
    allColumns(crmType).find((column) => column.scheduleStage)?.id ?? null,
  ]),
);

/**
 * Доступна ли вкладка «График» для сделки: этап «Коммерческое предложение» и
 * последующие этапы воронки выбранной CRM.
 */
export function dealScheduleAvailable(crmType, status) {
  const columns = DEAL_CRM_COLUMNS[crmType];
  const start = DEAL_SCHEDULE_STAGE[crmType];
  if (!columns || !start || !status) return false;
  const startIndex = columns.indexOf(start);
  return startIndex >= 0 && columns.indexOf(status) >= startIndex;
}

/**
 * Редактируется ли стоимость предмета лизинга: только на этапе «Коммерческое
 * предложение». На последующих этапах поле графика только для чтения.
 */
export function dealScheduleCostEditable(crmType, status) {
  return DEAL_SCHEDULE_STAGE[crmType] === status;
}

/** Этап «Комитет»: при переходе на него создаётся запись комитета. */
export const DEAL_COMMITTEE_TITLE = 'Комитет';

/**
 * Обязателен ли предмет лизинга: с этапа «Коммерческое предложение» и далее по
 * порядку этапов, кроме статуса «Проиграна».
 */
export function dealLeaseItemRequired(crmType, status) {
  return dealScheduleAvailable(crmType, status) && status !== dealLossStatus(crmType);
}

/** Этап «Подготовка документов»: на него переводится одобренная комитетом сделка. */
export const DEAL_DOCS_STAGE_TITLE = 'Подготовка документов';

/** Статус этапа по названию столбца: у CRM без такого столбца — null. */
export function dealStatusByTitle(crmType, title) {
  return statusColumns(crmType).find((column) => column.title === title)?.id ?? null;
}

/** Этап «Комитет» выбранной CRM: у «Иных» такого этапа нет. */
export function dealCommitteeStage(crmType) {
  return dealStatusByTitle(crmType, DEAL_COMMITTEE_TITLE);
}

/** Статус «Проиграна» выбранной CRM. */
export function dealLossStatus(crmType) {
  return statusColumns(crmType).find((column) => column.lossStatus)?.id ?? DEAL_LOSS_STATUS;
}
