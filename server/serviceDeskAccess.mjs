/**
 * Проверки доступа Service Desk: единственное место с правилами видимости и
 * прав на изменения. Все проверки читают признак «Service Desk» пользователя
 * (`users.sd_role`), поэтому позже источник можно заменить ролями без правки
 * остальной логики: обработчики API вызывают только эти функции.
 *
 * Значения признака: `none` — нет, `it` — сотрудник IT, `full` — полный доступ.
 */

import { getDb } from './db.mjs';

export const SD_ROLE_NONE = 'none';
export const SD_ROLE_IT = 'it';
export const SD_ROLE_FULL = 'full';

/** Группы статусов: начало работы, работа, пауза, итог. */
export const SD_STATUS_GROUP_START = 'start';
export const SD_STATUS_GROUP_WORK = 'work';
export const SD_STATUS_GROUP_PAUSE = 'pause';
export const SD_STATUS_GROUP_FINAL = 'final';

/** Код начального статуса заявки. */
export const SD_STATUS_NEW = 'new';
/** Код статуса «Ожидаем ответ автора»: пауза, снимается ответом инициатора. */
export const SD_STATUS_AWAITING_AUTHOR = 'awaiting_author';

/** Признак «Service Desk» пользователя. */
export function serviceDeskRole(userId) {
  if (!userId) return SD_ROLE_NONE;
  const row = getDb().prepare('SELECT sd_role FROM users WHERE id = ?').get(userId);
  const role = row?.sd_role;
  return role === SD_ROLE_IT || role === SD_ROLE_FULL ? role : SD_ROLE_NONE;
}

/** Полный доступ: справочники, календарь, проекты, любые изменения заявок. */
export function canEditDictionaries(userId) {
  return serviceDeskRole(userId) === SD_ROLE_FULL;
}

/** Сотрудник IT или полный доступ: может взять заявку в работу. */
export function isServiceDeskStaff(userId) {
  const role = serviceDeskRole(userId);
  return role === SD_ROLE_IT || role === SD_ROLE_FULL;
}

/** Строка статуса заявки по коду: группа, цвет и влияние на SLA. */
export function serviceDeskStatus(statusCode) {
  if (!statusCode) return null;
  const row = getDb()
    .prepare(
      `SELECT id, code, title, meta_json
         FROM sd_catalog_items
        WHERE kind = 'status' AND code = ?`,
    )
    .get(statusCode);
  if (!row) return null;
  let meta = {};
  try {
    const parsed = JSON.parse(row.meta_json ?? '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) meta = parsed;
  } catch {
    meta = {};
  }
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    group: meta.group ?? SD_STATUS_GROUP_WORK,
    color: meta.color ?? null,
    sla: meta.sla ?? 'run',
  };
}

/** Статус итоговый: заявка считается решённой, комментарии только читаются. */
export function isFinalStatus(statusCode) {
  return serviceDeskStatus(statusCode)?.group === SD_STATUS_GROUP_FINAL;
}

/** Статус приостанавливает таймер SLA. */
export function isPauseStatus(statusCode) {
  const status = serviceDeskStatus(statusCode);
  return status?.group === SD_STATUS_GROUP_PAUSE || status?.sla === 'pause';
}

/** Наблюдатели заявки. */
export function isTicketObserver(ticketId, userId) {
  if (!ticketId || !userId) return false;
  const row = getDb()
    .prepare('SELECT 1 AS ok FROM sd_ticket_observers WHERE ticket_id = ? AND user_id = ?')
    .get(ticketId, userId);
  return Boolean(row);
}

/** Подзадачи заявки, где пользователь ответственный. */
export function hasResponsibleSubtask(ticketId, userId) {
  if (!ticketId || !userId) return false;
  const row = getDb()
    .prepare(
      'SELECT 1 AS ok FROM sd_subtasks WHERE ticket_id = ? AND responsible_user_id = ? LIMIT 1',
    )
    .get(ticketId, userId);
  return Boolean(row);
}

/**
 * Видимость заявки — единственная точка проверки, используется списком,
 * канбаном, поиском, карточкой по ссылке, уведомлениями и «Моими задачами»:
 *   инициатор — созданные им;
 *   сотрудник IT — новые заявки без ответственного и те, где он ответственный
 *     (в заявке или в подзадаче);
 *   полный доступ — все заявки;
 *   наблюдатель — заявки, где он наблюдатель.
 */
export function canViewTicket(userId, ticket) {
  if (!userId || !ticket) return false;
  const role = serviceDeskRole(userId);
  if (role === SD_ROLE_FULL) return true;
  if (ticket.initiator_user_id === userId) return true;
  if (isTicketObserver(ticket.id, userId)) return true;
  if (role !== SD_ROLE_IT) return false;
  if (ticket.responsible_user_id === userId) return true;
  if (hasResponsibleSubtask(ticket.id, userId)) return true;
  return ticket.status_code === SD_STATUS_NEW && !ticket.responsible_user_id;
}

/**
 * Подзадача видна ответственному заявки, наблюдателю, сотруднику IT и полному
 * доступу; инициатор видит подзадачи своей заявки.
 */
export function canViewSubtask(userId, subtask, ticket) {
  if (!userId || !subtask || !ticket) return false;
  if (subtask.responsible_user_id === userId) return true;
  return canViewTicket(userId, ticket);
}

/** Ответственный заявки и полный доступ: статус, назначение, срок, классификация. */
export function canEditTicketFields(userId, ticket) {
  if (!userId || !ticket) return false;
  if (serviceDeskRole(userId) === SD_ROLE_FULL) return true;
  return ticket.responsible_user_id === userId;
}

/** Смена статуса: ответственный и полный доступ. */
export function canChangeStatus(userId, ticket) {
  return canEditTicketFields(userId, ticket);
}

/** Назначение и смена ответственного: ответственный и полный доступ. */
export function canAssign(userId, ticket) {
  return canEditTicketFields(userId, ticket);
}

/** Взять в работу: сотрудник IT и полный доступ. */
export function canTakeToWork(userId) {
  return isServiceDeskStaff(userId);
}

/**
 * Наименование и описание: инициатор, пока заявка «Новая»; ответственный и
 * полный доступ — всегда.
 */
export function canEditTicketContent(userId, ticket) {
  if (!userId || !ticket) return false;
  if (canEditTicketFields(userId, ticket)) return true;
  return ticket.initiator_user_id === userId && ticket.status_code === SD_STATUS_NEW;
}

/**
 * Комментарий правит его автор, пока заявка не в итоговом статусе; после
 * итогового статуса комментарии только читаются.
 */
export function canEditComment(userId, comment, ticket) {
  if (!userId || !comment || !ticket) return false;
  if (comment.author_user_id !== userId) return false;
  return !isFinalStatus(ticket.status_code);
}

/** Подтверждение закрытия и возврат заявки: инициатор. */
export function canConfirmClosure(userId, ticket) {
  if (!userId || !ticket) return false;
  return ticket.initiator_user_id === userId;
}
