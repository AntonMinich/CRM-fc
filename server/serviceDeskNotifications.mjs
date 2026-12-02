/**
 * Уведомления Service Desk: используются существующий колокольчик и таблица
 * notifications. Получатель уведомления обязан видеть заявку по функции
 * видимости, поэтому все списки получателей проходят проверку canViewTicket.
 */

import { getDb } from './db.mjs';
import { canViewTicket } from './serviceDeskAccess.mjs';
import { createNotification } from './notificationsRepository.mjs';
import { listTicketObservers } from './serviceDeskTicketsRepository.mjs';

/** Пользователи с признаком «сотрудник IT» или «полный доступ». */
export function serviceDeskStaffIds() {
  return getDb()
    .prepare("SELECT id FROM users WHERE sd_role IN ('it', 'full')")
    .all()
    .map((row) => row.id);
}

/** Ключ источника: повторное уведомление по тому же событию не создаётся. */
function sourceKey(kind, ticketId, extra = '') {
  return `sd-${kind}:${ticketId}${extra ? `:${extra}` : ''}`;
}

/** Уведомление одному получателю: заявка должна быть ему видна. */
function notifyUser(userId, ticket, { kind, title, body, extra = '' }) {
  if (!userId) return false;
  if (!canViewTicket(userId, ticket)) return false;
  createNotification({
    userId,
    type: 'service-desk',
    title,
    body,
    entityType: 'service-desk',
    entityId: ticket.id,
    link: '/service-desk',
    sourceKey: sourceKey(kind, ticket.id, extra),
  });
  return true;
}

/** Инициатор, ответственный и наблюдатели заявки. */
function participantIds(ticket) {
  const ids = new Set();
  if (ticket.initiator_user_id) ids.add(ticket.initiator_user_id);
  if (ticket.responsible_user_id) ids.add(ticket.responsible_user_id);
  for (const observer of listTicketObservers(ticket.id)) ids.add(observer.user_id);
  return [...ids];
}

/** Новая заявка: уведомляются сотрудники IT и полный доступ. */
export function notifyNewTicket(ticket) {
  for (const userId of serviceDeskStaffIds()) {
    notifyUser(userId, ticket, {
      kind: 'new',
      title: 'Новая заявка Service Desk',
      body: `${ticket.number_label} · ${ticket.title}`,
    });
  }
}

/** Назначение ответственным: в заявке и в подзадаче. */
export function notifyAssignment(ticket, assigneeId, { subtaskTitle = null } = {}) {
  notifyUser(assigneeId, ticket, {
    kind: subtaskTitle ? 'subtask-assign' : 'assign',
    title: subtaskTitle ? 'Назначена подзадача Service Desk' : 'Вы назначены ответственным',
    body: subtaskTitle
      ? `${ticket.number_label} · ${subtaskTitle}`
      : `${ticket.number_label} · ${ticket.title}`,
    extra: subtaskTitle ?? '',
  });
}

/** Взятие в работу и смена статуса: инициатор, ответственный и наблюдатели. */
export function notifyStatusChange(ticket, { actorUserId = null, statusTitle = '' } = {}) {
  for (const userId of participantIds(ticket)) {
    if (userId === actorUserId) continue;
    notifyUser(userId, ticket, {
      kind: `status-${ticket.status_code}`,
      title: `Заявка ${ticket.number_label}: ${statusTitle || ticket.status_title}`,
      body: ticket.title,
      extra: ticket.status_code,
    });
  }
}

/** Новый комментарий и упоминание: участникам заявки и упомянутому. */
export function notifyComment(ticket, { authorUserId, mentionUserIds = [], text = '' }) {
  const body = text.length > 120 ? `${text.slice(0, 120)}…` : text;
  for (const userId of participantIds(ticket)) {
    if (userId === authorUserId) continue;
    notifyUser(userId, ticket, {
      kind: 'comment',
      title: `Новый комментарий: ${ticket.number_label}`,
      body,
      extra: String(Date.now()),
    });
  }
  for (const userId of mentionUserIds) {
    if (userId === authorUserId) continue;
    notifyUser(userId, ticket, {
      kind: 'mention',
      title: `Вас упомянули в заявке ${ticket.number_label}`,
      body,
      extra: `${userId}-${Date.now()}`,
    });
  }
}

/** Ответ инициатора в статусе «Ожидаем ответ автора»: уведомляется ответственный. */
export function notifyInitiatorReply(ticket) {
  if (!ticket.responsible_user_id) return;
  notifyUser(ticket.responsible_user_id, ticket, {
    kind: 'initiator-reply',
    title: `Инициатор ответил по заявке ${ticket.number_label}`,
    body: ticket.title,
    extra: String(ticket.sla_cycle ?? 1),
  });
}

/**
 * Риск нарушения и нарушение SLA, просрочка планового срока.
 * Проверка выполняется при обращении к списку заявок — как и автоматическое
 * закрытие, отдельного фонового сервиса нет.
 */
export function notifySlaIssues(tickets) {
  for (const ticket of tickets) {
    if (ticket.status_group === 'final') continue;
    const solutionState = ticket.sla?.solution?.state;
    const reactionState = ticket.sla?.reaction?.state;
    const recipients = ticket.responsible_user_id
      ? [ticket.responsible_user_id]
      : serviceDeskStaffIds();
    const cycle = ticket.sla?.cycle ?? 1;

    if (solutionState === 'risk' || solutionState === 'violated') {
      const violated = solutionState === 'violated';
      for (const userId of recipients) {
        notifyUser(userId, ticket, {
          kind: violated ? 'sla-violated' : 'sla-risk',
          title: violated
            ? `Нарушен срок решения: ${ticket.number_label}`
            : `Риск нарушения SLA: ${ticket.number_label}`,
          body: ticket.title,
          extra: `${cycle}-${solutionState}`,
        });
      }
    }

    if (reactionState === 'risk' || reactionState === 'violated') {
      const violated = reactionState === 'violated';
      for (const userId of recipients) {
        notifyUser(userId, ticket, {
          kind: violated ? 'reaction-violated' : 'reaction-risk',
          title: violated
            ? `Просрочена реакция на заявку ${ticket.number_label}`
            : `Риск нарушения реакции: ${ticket.number_label}`,
          body: ticket.title,
          extra: reactionState,
        });
      }
    }

    // Просрочка планового срока: уведомляется ответственный.
    const plannedDue = Date.parse(ticket.planned_due_at ?? '');
    if (
      ticket.responsible_user_id &&
      ticket.status_code !== 'new' &&
      Number.isFinite(plannedDue) &&
      plannedDue <= Date.now()
    ) {
      notifyUser(ticket.responsible_user_id, ticket, {
        kind: 'due-overdue',
        title: `Просрочен плановый срок: ${ticket.number_label}`,
        body: ticket.title,
        extra: String(cycle),
      });
    }
  }
}
