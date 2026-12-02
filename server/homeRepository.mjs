/**
 * Главная страница: лёгкие выборки блоков по текущему пользователю.
 * Отбор по пользователю выполняется здесь, на сервере; данные не кэшируются.
 */

import { getDb } from './db.mjs';
import { DEAL_STATUS_LABELS, dealLossStatus, dealStatusByTitle } from './dealsColumns.mjs';
import { listAllInteractions } from './interactionsRepository.mjs';
import { listOpenTasksForUser } from './tasksRepository.mjs';
import { committeeParticipant, listPendingCommitteesForUser } from './committeesRepository.mjs';

/** Сколько времени сделка без изменений считается «без движения». */
export const HOME_STALE_MS = 24 * 60 * 60 * 1000;

/** Календарная дата (ГГГГ-ММ-ДД) момента в часовом поясе приложения. */
function dayKey(time) {
  return new Date(time).toISOString().slice(0, 10);
}

/** Блок «Задачи»: открытые задачи пользователя, от ближайшего срока. */
export function homeTasks(userId, now = Date.now()) {
  return listOpenTasksForUser(userId, now).map((task) => ({
    id: task.id,
    title: task.title,
    due_at: task.due_at,
    status_view: task.status_view,
    deal_id: task.deal_id,
    deal_title: task.deal_title,
    /** Задача поставлена комитетом: на «Главной» открывается его карточка. */
    committee_id: task.committee_id ?? null,
  }));
}

/**
 * Кому блок «Комитеты» показывается даже без участия в комитете
 * (специальное правило для администратора).
 */
const HOME_COMMITTEE_VIEWER_USER_ID = 'usr-minich-anton-andreevich';

/**
 * Блок «Комитеты»: только для участников комитета и замещающих; Миничу
 * показывается и без участия в комитете. Содержимое — комитеты «На рассмотрении»,
 * где пользователь ещё не проголосовал.
 */
export function homeCommittees(userId, now = Date.now()) {
  if (!userId) return { visible: false, items: [] };
  const participant = committeeParticipant(userId, new Date(now).toISOString());
  if (!participant && userId !== HOME_COMMITTEE_VIEWER_USER_ID) {
    return { visible: false, items: [] };
  }
  return { visible: true, items: listPendingCommitteesForUser(userId) };
}

/**
 * Блоки «Взаимодействия на сегодня» и «Взаимодействия»: назначенные записи
 * пользователя. `scope` = 'today' — только текущая дата, 'other' — все остальные.
 */
export function homeInteractions(userId, scope = 'today', now = Date.now()) {
  if (!userId) return [];
  const day = dayKey(now);
  const page = listAllInteractions(
    { status: 'all', responsible: [userId], page: 1, pageSize: 200 },
    { currentUserId: userId },
  );
  return page.items
    .filter((item) => item.status !== 'cancelled')
    .filter((item) => {
      const isToday = (item.planned_at ?? '').slice(0, 10) === day;
      return scope === 'other' ? !isToday : isToday;
    })
    .sort(
      (left, right) => Date.parse(left.planned_at ?? '') - Date.parse(right.planned_at ?? ''),
    )
    .map((item) => ({
      id: item.id,
      type: item.type,
      planned_at: item.planned_at,
      counterparty_name: item.client_name ?? item.supplier_name ?? '',
      title: item.title,
      deal_title: item.deal_title,
    }));
}

/**
 * Блок «Сделки без движения»: сделки пользователя (ответственный) на этапах
 * кроме «Выиграна» и «Проиграна», последнее изменение которых — более 24 часов
 * назад (учитываются правки полей, смена статуса и записи истории).
 */
export function homeStaleDeals(userId, now = Date.now()) {
  if (!userId) return [];
  const rows = getDb()
    .prepare(
      `SELECT d.id, d.title, d.crm_type, d.status, d.updated_at,
              c.last_name AS client_last_name, c.first_name AS client_first_name,
              c.middle_name AS client_middle_name,
              (SELECT MAX(h.created_at) FROM deal_history h WHERE h.deal_id = d.id) AS last_history_at
         FROM deals d
         JOIN clients c ON c.id = d.client_id
        WHERE d.manager_user_id = ?`,
    )
    .all(userId);

  const result = [];
  for (const row of rows) {
    if (row.status === dealStatusByTitle(row.crm_type, 'Выиграна')) continue;
    if (row.status === dealLossStatus(row.crm_type)) continue;
    const lastActivity = Math.max(
      Date.parse(row.updated_at ?? '') || 0,
      Date.parse(row.last_history_at ?? '') || 0,
    );
    if (!(lastActivity > 0) || now - lastActivity <= HOME_STALE_MS) continue;
    result.push({
      id: row.id,
      title: row.title,
      status: row.status,
      status_label: DEAL_STATUS_LABELS[row.status] ?? row.status,
      client_name: [row.client_last_name, row.client_first_name, row.client_middle_name]
        .filter(Boolean)
        .join(' '),
      changed_at: new Date(lastActivity).toISOString(),
    });
  }
  return result.sort((left, right) => Date.parse(left.changed_at) - Date.parse(right.changed_at));
}
