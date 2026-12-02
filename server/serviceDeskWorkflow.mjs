/**
 * Рабочие статусы, цепочки и переходы Service Desk.
 *
 * Цепочки статусов по типам заявок хранятся в данных (sd_status_chains) и в
 * интерфейсе не редактируются. Правила переходов собраны в одном месте:
 * список допустимых переходов отдаётся интерфейсу, а сервер проверяет право и
 * саму допустимость перехода.
 */

import { getDb } from './db.mjs';
import {
  SD_ROLE_FULL,
  SD_STATUS_AWAITING_AUTHOR,
  SD_STATUS_GROUP_FINAL,
  SD_STATUS_GROUP_PAUSE,
  SD_STATUS_GROUP_WORK,
  SD_STATUS_NEW,
  canConfirmClosure,
  canTakeToWork,
  serviceDeskRole,
  serviceDeskStatus,
} from './serviceDeskAccess.mjs';

/** Паузы: «Отложена» доступна всем типам, «Ожидает запчасти» — оргтехнике. */
export const SD_STATUS_POSTPONED = 'postponed';
export const SD_STATUS_AWAITING_PARTS = 'awaiting_parts';
export const SD_TICKET_TYPE_HARDWARE = 'hardware';

/** Итоговые статусы, из которых заявку можно вернуть. */
export const SD_STATUS_DONE = 'done';
export const SD_STATUS_CLOSED = 'closed';
export const SD_STATUS_REJECTED = 'rejected';
export const SD_STATUS_DUPLICATE = 'duplicate';
export const SD_STATUS_REOPENED = 'reopened';

/** Цепочка рабочих статусов типа заявки: список кодов по порядку. */
export function statusChain(typeCode) {
  if (!typeCode) return [];
  return getDb()
    .prepare(
      'SELECT status_code FROM sd_status_chains WHERE ticket_type_code = ? ORDER BY position',
    )
    .all(typeCode)
    .map((row) => row.status_code);
}

/** Первый рабочий статус типа заявки. */
export function firstWorkStatus(typeCode) {
  return statusChain(typeCode)[0] ?? null;
}

/** Последний рабочий статус цепочки: только из него заявка выполняется. */
export function lastWorkStatus(typeCode) {
  const work = statusChain(typeCode).filter(
    (code) => serviceDeskStatus(code)?.group === SD_STATUS_GROUP_WORK,
  );
  return work.length > 0 ? work[work.length - 1] : null;
}

/** Статус входит в цепочку типа заявки. */
function chainPosition(typeCode, statusCode) {
  return statusChain(typeCode).indexOf(statusCode);
}

/** Паузы, доступные типу заявки. */
export function pauseStatuses(typeCode) {
  return typeCode === SD_TICKET_TYPE_HARDWARE
    ? [SD_STATUS_AWAITING_AUTHOR, SD_STATUS_POSTPONED, SD_STATUS_AWAITING_PARTS]
    : [SD_STATUS_AWAITING_AUTHOR, SD_STATUS_POSTPONED];
}

/** Название статуса: для подписей переходов. */
export function statusTitle(statusCode) {
  return serviceDeskStatus(statusCode)?.title ?? statusCode;
}

/**
 * Допустимые переходы заявки для пользователя.
 * Каждый переход: код статуса, подпись, необходимость комментария или ссылки.
 */
export function allowedTransitions(ticket, actorUserId) {
  const role = serviceDeskRole(actorUserId);
  const isFull = role === SD_ROLE_FULL;
  const isResponsible = ticket.responsible_user_id === actorUserId;
  /** Статус меняют ответственный и полный доступ. */
  const canChange = isFull || isResponsible;
  const isInitiator = ticket.initiator_user_id === actorUserId;
  const group = serviceDeskStatus(ticket.status_code)?.group ?? SD_STATUS_GROUP_WORK;
  const typeCode = ticket.ticket_type_code;
  const chain = statusChain(typeCode);
  const transitions = [];

  const push = (code, extra = {}) =>
    transitions.push({ code, title: statusTitle(code), ...extra });

  if (ticket.status_code === SD_STATUS_NEW) {
    // «Новая» переходит в первый рабочий статус только через «Взять в работу».
    if (canChange) {
      push(SD_STATUS_REJECTED, { requires_comment: true });
      push(SD_STATUS_DUPLICATE, { requires_ticket: true });
    }
    return transitions;
  }

  if (group === SD_STATUS_GROUP_PAUSE) {
    // Из пауз возвращаются в рабочий статус вручную.
    if (canChange) {
      const target = ticket.pause_from_status_code ?? firstWorkStatus(typeCode);
      if (target) push(target);
      push(SD_STATUS_REJECTED, { requires_comment: true });
      push(SD_STATUS_DUPLICATE, { requires_ticket: true });
    }
    return transitions;
  }

  if (group === SD_STATUS_GROUP_FINAL) {
    if (ticket.status_code === SD_STATUS_DONE) {
      // Подтверждение закрытия и возврат заявки — инициатор.
      if (isInitiator || isFull) push(SD_STATUS_CLOSED);
      if (canConfirmClosure(actorUserId, ticket) || isFull) {
        push(SD_STATUS_REOPENED, { requires_comment: true });
      }
    }
    if (ticket.status_code === SD_STATUS_CLOSED && (isInitiator || isFull)) {
      push(SD_STATUS_REOPENED, { requires_comment: true });
    }
    if (
      (ticket.status_code === SD_STATUS_REJECTED || ticket.status_code === SD_STATUS_DUPLICATE) &&
      isFull
    ) {
      push(SD_STATUS_REOPENED, { requires_comment: true });
    }
    return transitions;
  }

  // Рабочие статусы: вперёд по цепочке, назад на шаг, паузы и итоговые отказы.
  if (canChange) {
    const position = chainPosition(typeCode, ticket.status_code);
    if (position !== -1) {
      if (position + 1 < chain.length) push(chain[position + 1]);
      if (position > 0) push(chain[position - 1]);
    }
    for (const pause of pauseStatuses(typeCode)) push(pause);
    push(SD_STATUS_REJECTED, { requires_comment: true });
    push(SD_STATUS_DUPLICATE, { requires_ticket: true });
  }
  return transitions;
}

/** Число незавершённых подзадач заявки (подзадачи появляются отдельным этапом). */
export function openSubtasksCount(ticketId) {
  const db = getDb();
  const table = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sd_subtasks'")
    .get();
  if (!table) return 0;
  const row = db
    .prepare(
      "SELECT COUNT(*) AS n FROM sd_subtasks WHERE ticket_id = ? AND status IN ('new', 'in_progress')",
    )
    .get(ticketId);
  return row?.n ?? 0;
}

/** Проверка конкретного перехода: возвращает причину отказа или null. */
export function transitionError(ticket, nextCode, actorUserId) {
  const allowed = allowedTransitions(ticket, actorUserId).some(
    (transition) => transition.code === nextCode,
  );
  if (!allowed) return 'Переход недоступен';
  if (nextCode === SD_STATUS_DONE) {
    // «Выполнена» — только из последнего рабочего статуса цепочки.
    if (ticket.status_code !== lastWorkStatus(ticket.ticket_type_code)) {
      return 'Выполнить заявку можно только из последнего рабочего статуса';
    }
    if (openSubtasksCount(ticket.id) > 0) return 'Есть незавершённые подзадачи';
  }
  return null;
}

/** Смена типа разрешена, пока заявка в первом рабочем статусе типа. */
export function canChangeTicketType(ticket) {
  return ticket.status_code === firstWorkStatus(ticket.ticket_type_code);
}

/** Сотрудник может взять заявку в работу: заявка «Новая» и есть право. */
export function canTakeTicket(ticket, actorUserId) {
  return ticket.status_code === SD_STATUS_NEW && canTakeToWork(actorUserId);
}

/** Колонки канбана: рабочие статусы типа, паузы и итоговые статусы. */
export function boardColumns(typeCode) {
  if (!typeCode) return [];
  const work = statusChain(typeCode).filter(
    (code) => serviceDeskStatus(code)?.group === SD_STATUS_GROUP_WORK,
  );
  const finals =
    typeCode === SD_TICKET_TYPE_HARDWARE
      ? [SD_STATUS_DONE, SD_STATUS_CLOSED, SD_STATUS_REJECTED, SD_STATUS_DUPLICATE]
      : [
          SD_STATUS_DONE,
          SD_STATUS_CLOSED,
          SD_STATUS_REJECTED,
          SD_STATUS_DUPLICATE,
          'not_reproducible',
        ];
  return [...work, ...pauseStatuses(typeCode), ...finals];
}

