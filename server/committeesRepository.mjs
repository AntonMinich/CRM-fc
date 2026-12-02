/**
 * Модуль «Комитет»: участники голосования, записи комитетов, голоса, чаты и журнал.
 *
 * Участники задаются в «Справочнике»: у каждого необязательный период участия,
 * пустые границы периода не ограничивают. Состав голосующих фиксируется в записи
 * комитета снимком при создании, поэтому правка справочника задним числом
 * результат не меняет. Данные клиента, условия и график тоже копируются снимком.
 */

import { randomUUID } from 'node:crypto';

import { getDb } from './db.mjs';
import {
  DEAL_COMMITTEE_TITLE,
  DEAL_DOCS_STAGE_TITLE,
  DEAL_STATUS_LABELS,
  dealCommitteeStage,
  dealLeaseItemFilled,
  dealLossStatus,
  dealStatusByTitle,
} from './dealsColumns.mjs';
import { getDealById, updateDeal } from './dealsRepository.mjs';
import { formatHistoryDateTime } from './dealHistoryRepository.mjs';
import { listDealSchedules } from './dealSchedulesRepository.mjs';
import { createNotification, markNotificationsReadBySourcePrefix } from './notificationsRepository.mjs';
import { buildFullName, getClientById } from './repository.mjs';
import { createTask, closeCommitteeTasks } from './tasksRepository.mjs';
import { ADDRESS_COLUMNS } from './validation.mjs';

export { DEAL_COMMITTEE_TITLE, dealCommitteeStage };

/** Итог комитета: пока решение не принято — «На рассмотрении». */
export const COMMITTEE_STATUS_PENDING = 'pending';

/** Итоговые решения комитета. */
export const COMMITTEE_STATUS_APPROVED = 'approved';
export const COMMITTEE_STATUS_CONDITIONS = 'approved_with_conditions';
export const COMMITTEE_STATUS_REJECTED = 'rejected';

/** Все статусы комитета в порядке отображения. */
export const COMMITTEE_STATUSES = [
  COMMITTEE_STATUS_PENDING,
  COMMITTEE_STATUS_APPROVED,
  COMMITTEE_STATUS_CONDITIONS,
  COMMITTEE_STATUS_REJECTED,
];

/** Подписи статусов для интерфейса и журнала. */
export const COMMITTEE_STATUS_LABELS = {
  [COMMITTEE_STATUS_PENDING]: 'На рассмотрении',
  [COMMITTEE_STATUS_APPROVED]: 'Одобрено',
  [COMMITTEE_STATUS_CONDITIONS]: 'Одобрено с условиями',
  [COMMITTEE_STATUS_REJECTED]: 'Отказано',
};

/** Решение участника: значения совпадают с итоговыми статусами. */
export const COMMITTEE_DECISIONS = [
  COMMITTEE_STATUS_REJECTED,
  COMMITTEE_STATUS_APPROVED,
  COMMITTEE_STATUS_CONDITIONS,
];

/** Подписи решений участника. */
export const COMMITTEE_DECISION_LABELS = {
  [COMMITTEE_STATUS_REJECTED]: 'Отказано',
  [COMMITTEE_STATUS_APPROVED]: 'Одобрено',
  [COMMITTEE_STATUS_CONDITIONS]: 'Одобрено с доп. условиями',
};

/** Дополнительные условия решения «Одобрено с доп. условиями». */
export const COMMITTEE_CONDITIONS = ['advance', 'pdk', 'guarantor'];

/** Подписи условий. */
export const COMMITTEE_CONDITION_LABELS = {
  advance: 'Аванс',
  pdk: 'ПДК',
  guarantor: 'Поручитель',
};

/** Чаты карточки комитета: участников и общий. */
export const COMMITTEE_CHAT_MEMBERS = 'members';
export const COMMITTEE_CHAT_GENERAL = 'general';
export const COMMITTEE_CHATS = [COMMITTEE_CHAT_MEMBERS, COMMITTEE_CHAT_GENERAL];

/** Подписи чатов. */
export const COMMITTEE_CHAT_LABELS = {
  [COMMITTEE_CHAT_MEMBERS]: 'Чат участников комитета',
  [COMMITTEE_CHAT_GENERAL]: 'Общий чат',
};

/** Сколько отказов фиксируют итог «Отказано» сразу, не дожидаясь остальных. */
export const COMMITTEE_REJECTS_FOR_DECISION = 2;

/** Сообщение чата: ограничение длины. */
export const COMMITTEE_MESSAGE_LIMIT = 1000;

/** Срок задачи участника комитета: 15 минут от создания записи. */
export const COMMITTEE_TASK_LEAD_MS = 15 * 60 * 1000;

/** Подписи адресных полей клиента для снимка: ключи совпадают с колонками базы. */
const ADDRESS_LABELS = {
  reg_postal_code: 'Индекс (регистрация)',
  reg_country: 'Страна (регистрация)',
  reg_city: 'Город (регистрация)',
  reg_street: 'Улица (регистрация)',
  reg_house: 'Дом (регистрация)',
  reg_building: 'Корпус (регистрация)',
  reg_apartment: 'Квартира (регистрация)',
  res_postal_code: 'Индекс (проживание)',
  res_country: 'Страна (проживание)',
  res_city: 'Город (проживание)',
  res_street: 'Улица (проживание)',
  res_house: 'Дом (проживание)',
  res_building: 'Корпус (проживание)',
  res_apartment: 'Квартира (проживание)',
};

const MEMBER_SELECT = `
  SELECT m.id, m.user_id, m.starts_at, m.ends_at, m.created_at,
         u.last_name, u.first_name, u.middle_name
    FROM committee_members m
    JOIN users u ON u.id = m.user_id`;

/** Строка базы -> участник комитета для API. */
function toMemberResponse(row) {
  return {
    id: row.id,
    user_id: row.user_id,
    full_name: buildFullName({
      last_name: row.last_name,
      first_name: row.first_name,
      middle_name: row.middle_name,
    }),
    starts_at: row.starts_at ?? null,
    ends_at: row.ends_at ?? null,
  };
}

/** Участники комитета в порядке справочника: по ФИО. */
export function listCommitteeMembers() {
  return getDb()
    .prepare(`${MEMBER_SELECT} ORDER BY u.last_name, u.first_name, m.id`)
    .all()
    .map(toMemberResponse);
}

/** Участник комитета по идентификатору записи. */
export function getCommitteeMemberById(id) {
  const row = getDb().prepare(`${MEMBER_SELECT} WHERE m.id = ?`).get(id);
  return row ? toMemberResponse(row) : null;
}

/**
 * Участники, чей период участия содержит указанный момент: пустые границы
 * не ограничивают. Такой список фиксируется в комитете при создании.
 */
export function votingCommitteeMembers(atIso) {
  const time = Date.parse(atIso ?? '');
  if (!Number.isFinite(time)) return listCommitteeMembers();
  return listCommitteeMembers().filter((member) => {
    const start = Date.parse(member.starts_at ?? '');
    const end = Date.parse(member.ends_at ?? '');
    if (Number.isFinite(start) && time < start) return false;
    if (Number.isFinite(end) && time > end) return false;
    return true;
  });
}

/** Участник с таким пользователем уже есть: повторное добавление отклоняется. */
export function findCommitteeMemberByUser(userId) {
  const row = getDb().prepare('SELECT id FROM committee_members WHERE user_id = ?').get(userId);
  return row ? getCommitteeMemberById(row.id) : null;
}

/** Добавление участника: пользователь обязателен, период необязателен. */
export function createCommitteeMember({ userId, startsAt = null, endsAt = null }, { actorUserId = null } = {}) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = randomUUID();
  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO committee_members (id, user_id, starts_at, ends_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(id, userId, startsAt, endsAt, now, now);
    insertMemberLog(
      db,
      {
        action: COMMITTEE_LOG_ACTIONS.memberAdd,
        description: `Добавлен участник: ${fullNameOf(userId)}`,
        userId: actorUserId,
      },
      now,
    );
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return getCommitteeMemberById(id);
}

/** Правка периода участия: пользователь записи не меняется. */
export function updateCommitteeMember(id, { startsAt = null, endsAt = null }) {
  const result = getDb()
    .prepare('UPDATE committee_members SET starts_at = ?, ends_at = ?, updated_at = ? WHERE id = ?')
    .run(startsAt, endsAt, new Date().toISOString(), id);
  return result.changes === 0 ? null : getCommitteeMemberById(id);
}

/** Удаление участника: запись остаётся в журнале справочника. */
export function deleteCommitteeMember(id, { actorUserId = null } = {}) {
  const db = getDb();
  const member = getCommitteeMemberById(id);
  if (!member) return false;
  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM committee_members WHERE id = ?').run(id);
    insertMemberLog(
      db,
      {
        action: COMMITTEE_LOG_ACTIONS.memberRemove,
        description: `Удалён участник: ${member.full_name}`,
        userId: actorUserId,
      },
      now,
    );
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return true;
}

const COMMITTEE_SELECT = `
  SELECT c.id, c.deal_id, c.title, c.status, c.initiator_user_id, c.created_at,
         c.decided_at, c.snapshot_json,
         d.title AS deal_title, d.crm_type, d.status AS deal_status,
         d.manager_user_id,
         cl.last_name AS client_last_name, cl.first_name AS client_first_name,
         cl.middle_name AS client_middle_name,
         u.last_name AS initiator_last_name, u.first_name AS initiator_first_name,
         u.middle_name AS initiator_middle_name
    FROM committees c
    JOIN deals d ON d.id = c.deal_id
    JOIN clients cl ON cl.id = d.client_id
    LEFT JOIN users u ON u.id = c.initiator_user_id`;

/** Строка базы -> запись комитета для API (без голосов и журнала). */
function toCommitteeResponse(row) {
  return {
    id: row.id,
    deal_id: row.deal_id,
    title: row.title,
    status: row.status,
    status_label: COMMITTEE_STATUS_LABELS[row.status] ?? row.status,
    deal_title: row.deal_title,
    crm_type: row.crm_type,
    deal_status: row.deal_status,
    client_full_name: buildFullName({
      last_name: row.client_last_name,
      first_name: row.client_first_name,
      middle_name: row.client_middle_name,
    }),
    initiator_user_id: row.initiator_user_id ?? null,
    initiator_full_name: buildFullName({
      last_name: row.initiator_last_name,
      first_name: row.initiator_first_name,
      middle_name: row.initiator_middle_name,
    }),
    created_at: row.created_at,
    decided_at: row.decided_at ?? null,
  };
}

/** Снимок комитета из базы: повреждённое значение не ломает карточку. */
function parseSnapshot(value) {
  try {
    const parsed = JSON.parse(value ?? '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/** Строка базы -> запись комитета со снимком: нужна внутренним проверкам. */
function getCommitteeRow(id) {
  const row = getDb().prepare(`${COMMITTEE_SELECT} WHERE c.id = ?`).get(id);
  if (!row) return null;
  const committee = toCommitteeResponse(row);
  return { ...committee, manager_user_id: row.manager_user_id, snapshot: parseSnapshot(row.snapshot_json) };
}

/** Действующий график сделки: в комитет попадает только он. */
export function activeDealSchedule(dealId) {
  return listDealSchedules(dealId).find((schedule) => schedule.is_active === true) ?? null;
}

/** Данные клиента для снимка: установочные данные и адреса из карточки. */
function clientSnapshot(clientId) {
  const client = getClientById(clientId);
  if (!client) return null;
  const address = ADDRESS_COLUMNS.map((field) => ({
    label: ADDRESS_LABELS[field] ?? field,
    value: client[field],
  })).filter((item) => typeof item.value === 'string' && item.value.trim() !== '');

  return {
    id: client.id,
    full_name: buildFullName({
      last_name: client.last_name,
      first_name: client.first_name,
      middle_name: client.middle_name,
    }),
    phone: client.phone,
    email: client.email ?? null,
    comment: client.comment ?? null,
    address,
  };
}

/**
 * Создаёт запись комитета при переходе сделки на этап «Комитет».
 *
 * Снимок фиксирует данные клиента, условия и действующий график, инициатора и
 * состав голосующих: правка сделки или справочника задним числом карточку
 * комитета не меняет. Повторный переход на этап создаёт новую запись.
 *
 * @param {object} deal сохранённая сделка
 * @param {{ userId?: string|null, atIso?: string }} [actor] автор действия и момент создания
 * @returns {object|null} созданный комитет или null, если действующего графика нет
 */
export function createCommitteeForDeal(deal, { userId = null, atIso = null } = {}) {
  if (!deal) return null;
  const schedule = activeDealSchedule(deal.id);
  if (!schedule) return null;

  const createdAt = atIso ?? new Date().toISOString();
  const voters = votingCommitteeMembers(createdAt);
  // Инициатор комитета — тот, кто запустил комитет; ответственный за сделку
  // сохраняется отдельно, поэтому в карточке видны оба.
  const initiatorUserId = userId ?? deal.manager_user_id ?? null;
  const snapshot = {
    client: clientSnapshot(deal.client_id),
    deal: {
      title: deal.title,
      created_at: deal.created_at ?? null,
      manager_user_id: deal.manager_user_id ?? null,
      manager_full_name: deal.manager_full_name ?? '',
    },
    // Предмет лизинга фиксируется наименованиями: правка справочника задним
    // числом карточку комитета не меняет.
    lease_item: {
      mark_name: deal.lease_item_mark_name ?? null,
      model_name: deal.lease_item_model_name ?? null,
      year: deal.lease_item_year ?? null,
      mileage: deal.lease_item_mileage ?? null,
    },
    schedule: {
      id: schedule.id,
      number: schedule.number,
      created_at: schedule.created_at,
      value_with_vat: schedule.value_with_vat,
      vat_mode: schedule.vat_mode,
      lease_term_months: schedule.lease_term_months,
      lease_rate_percent: schedule.lease_rate_percent,
      advance_amount: schedule.advance_amount,
      advance_date: schedule.advance_date,
      user_full_name: schedule.user_full_name,
    },
    initiator: { user_id: initiatorUserId, full_name: fullNameOf(initiatorUserId) },
    voters: voters.map((member) => ({ user_id: member.user_id, full_name: member.full_name })),
  };

  const db = getDb();
  const id = randomUUID();
  const title = `${DEAL_COMMITTEE_TITLE} - ${deal.title}`;
  const clientName = snapshot.client?.full_name ?? '';
  const taskDueAt = new Date(Date.parse(createdAt) + COMMITTEE_TASK_LEAD_MS).toISOString();

  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO committees
         (id, deal_id, title, status, initiator_user_id, snapshot_json, created_at, decided_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
    ).run(
      id,
      deal.id,
      title,
      COMMITTEE_STATUS_PENDING,
      initiatorUserId,
      JSON.stringify(snapshot),
      createdAt,
    );
    insertCommitteeHistory(
      db,
      {
        committeeId: id,
        userId,
        action: 'create',
        description: `Создан комитет «${deal.title}»`,
      },
      createdAt,
    );

    // Участнику ставится задача «Принять решение» и приходит уведомление
    // о создании комитета: решение нужно принять в срок задачи.
    for (const voter of voters) {
      createTask(
        {
          title: `Принять решение: ${title}`,
          description: clientName === '' ? null : `Сделка: ${deal.title}. Клиент: ${clientName}.`,
          due_at: taskDueAt,
          responsible_user_id: voter.user_id,
          committee_id: id,
        },
        userId,
      );
      createNotification({
        userId: voter.user_id,
        type: 'committee',
        title: 'Комитет создан: примите решение',
        body: title,
        entityType: 'committee',
        entityId: id,
        link: `/committees?open=${encodeURIComponent(id)}`,
        sourceKey: `committee-created:${id}:${voter.user_id}`,
      });
    }

    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return getCommitteeById(id);
}

/**
 * Запись журнала комитета. Вызывается внутри транзакции действия, поэтому
 * неудачное сохранение следов в журнале не оставляет.
 */
export function insertCommitteeHistory(
  db,
  { committeeId, userId = null, action, description },
  createdAt,
) {
  db.prepare(
    `INSERT INTO committee_history (id, committee_id, user_id, action, description, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    randomUUID(),
    committeeId,
    userId ?? null,
    action,
    description,
    createdAt ?? new Date().toISOString(),
  );
}

/** Замещающие участника: нужны, чтобы голос места не терялся после замены. */
function committeeSubstituteIds(replacedUserId) {
  return getDb()
    .prepare('SELECT DISTINCT substitute_user_id AS id FROM committee_substitutions WHERE replaced_user_id = ?')
    .all(replacedUserId)
    .map((row) => row.id);
}

/**
 * Все непрочитанные сообщения комитета: для отметки в списке.
 * Чат участников учитывается только у того, кто его видит: иначе у инициатора
 * счётчик никогда не сбрасывается — открыв карточку, он эти сообщения не видит.
 */
export function committeeUnreadTotal(committeeId, userId, includeMembersChat = true) {
  return (
    (includeMembersChat ? committeeChatUnread(committeeId, COMMITTEE_CHAT_MEMBERS, userId) : 0) +
    committeeChatUnread(committeeId, COMMITTEE_CHAT_GENERAL, userId)
  );
}

/**
 * Непрочитанные сообщения чата: чужие сообщения без отметки просмотра.
 * Отметка хранится по сообщению, поэтому у каждого свой счётчик, а непоказанные
 * сообщения остаются непрочитанными.
 */
export function committeeChatUnread(committeeId, chat, userId) {
  if (!userId) return 0;
  return (
    getDb()
      .prepare(
        `SELECT COUNT(*) AS n
           FROM committee_messages m
          WHERE m.committee_id = ? AND m.chat = ? AND m.user_id <> ?
            AND NOT EXISTS (
                  SELECT 1
                    FROM committee_message_reads r
                   WHERE r.message_id = m.id AND r.user_id = ?
                )`,
      )
      .get(committeeId, chat, userId, userId)?.n ?? 0
  );
}

/** Идентификаторы непрочитанных сообщений чата: чат открывается на первом из них. */
export function listCommitteeUnreadMessageIds(committeeId, chat, userId) {
  if (!userId) return [];
  return getDb()
    .prepare(
      `SELECT m.id
         FROM committee_messages m
        WHERE m.committee_id = ? AND m.chat = ? AND m.user_id <> ?
          AND NOT EXISTS (
                SELECT 1
                  FROM committee_message_reads r
                 WHERE r.message_id = m.id AND r.user_id = ?
              )
        ORDER BY m.created_at, m.rowid`,
    )
    .all(committeeId, chat, userId, userId)
    .map((row) => row.id);
}

/**
 * Отметка сообщений прочитанными: только те, что попали в зону отображения.
 * Свои сообщения и сообщения другого чата не отмечаются.
 *
 * @returns {number} сколько сообщений чата осталось непрочитанными
 */
export function markCommitteeMessagesRead(committeeId, chat, messageIds, userId) {
  if (!userId) return 0;
  const ids = (Array.isArray(messageIds) ? messageIds : []).filter(
    (id) => typeof id === 'string' && id.trim() !== '',
  );
  const db = getDb();
  const now = new Date().toISOString();
  const insert = db.prepare(
    `INSERT OR IGNORE INTO committee_message_reads (message_id, user_id, read_at)
     SELECT m.id, ?, ?
       FROM committee_messages m
      WHERE m.id = ? AND m.committee_id = ? AND m.chat = ? AND m.user_id <> ?`,
  );
  for (const id of ids) {
    insert.run(userId, now, id, committeeId, chat, userId);
  }
  return committeeChatUnread(committeeId, chat, userId);
}

/** Журнал комитета: от новых к старым. */
export function listCommitteeHistory(committeeId) {
  return getDb()
    .prepare(
      `SELECT h.id, h.action, h.description, h.created_at,
              u.last_name, u.first_name, u.middle_name
         FROM committee_history h
         LEFT JOIN users u ON u.id = h.user_id
        WHERE h.committee_id = ?
        ORDER BY h.created_at DESC, h.rowid DESC`,
    )
    .all(committeeId)
    .map((row) => ({
      id: row.id,
      action: row.action,
      description: row.description,
      // Системные записи (без пользователя) подписываются «Система».
      user_full_name:
        buildFullName({
          last_name: row.last_name,
          first_name: row.first_name,
          middle_name: row.middle_name,
        }) || 'Система',
      created_at: row.created_at,
    }));
}

/** Строка базы -> голос участника для API. */
function toVoteResponse(row) {
  let conditions = [];
  try {
    const parsed = JSON.parse(row.conditions_json ?? '[]');
    if (Array.isArray(parsed)) conditions = parsed.filter((item) => COMMITTEE_CONDITIONS.includes(item));
  } catch {
    conditions = [];
  }
  return {
    id: row.id,
    user_id: row.user_id,
    full_name: buildFullName({
      last_name: row.last_name,
      first_name: row.first_name,
      middle_name: row.middle_name,
    }),
    decision: row.decision,
    decision_label: COMMITTEE_DECISION_LABELS[row.decision] ?? row.decision,
    conditions,
    conditions_labels: conditions.map((item) => COMMITTEE_CONDITION_LABELS[item] ?? item),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/** Голоса комитета: по времени последнего изменения. */
export function listCommitteeVotes(committeeId) {
  return getDb()
    .prepare(
      `SELECT v.id, v.user_id, v.decision, v.conditions_json, v.created_at, v.updated_at,
              u.last_name, u.first_name, u.middle_name
         FROM committee_votes v
         JOIN users u ON u.id = v.user_id
        WHERE v.committee_id = ?
        ORDER BY v.updated_at, v.id`,
    )
    .all(committeeId)
    .map(toVoteResponse);
}

/**
 * Итог голосования.
 *
 * Решение принимается только после того, как проголосовали все участники. Итог:
 * «Отказано» при двух и более отказах; иначе «с условиями» сильнее одобрения,
 * одобрение сильнее единственного отказа; все отказы (например, единственный
 * участник) — «Отказано». Пока голосов меньше числа участников, итог не принят.
 *
 * @param {object[]} votes голоса участников
 * @param {number} voterCount число голосующих в составе комитета
 * @returns {string|null} итоговый статус или null, пока решение не принято
 */
export function committeeResult(votes, voterCount) {
  // Решение принимается только после того, как проголосовали все участники.
  if (votes.length < voterCount) return null;

  const rejected = votes.filter((vote) => vote.decision === COMMITTEE_STATUS_REJECTED).length;
  if (rejected >= COMMITTEE_REJECTS_FOR_DECISION) return COMMITTEE_STATUS_REJECTED;

  const withConditions = votes.filter(
    (vote) => vote.decision === COMMITTEE_STATUS_CONDITIONS,
  );
  if (withConditions.length > 0) return COMMITTEE_STATUS_CONDITIONS;
  if (votes.some((vote) => vote.decision === COMMITTEE_STATUS_APPROVED)) {
    return COMMITTEE_STATUS_APPROVED;
  }
  return COMMITTEE_STATUS_REJECTED;
}

/** Условия итога: объединение условий всех голосов «с доп. условиями». */
export function committeeResultConditions(votes) {
  const result = new Set();
  for (const vote of votes) {
    if (vote.decision !== COMMITTEE_STATUS_CONDITIONS) continue;
    for (const condition of vote.conditions ?? []) result.add(condition);
  }
  return COMMITTEE_CONDITIONS.filter((condition) => result.has(condition));
}

/** Дата создания записи: сравнение диапазона идёт по календарной дате. */
function committeeDate(committee) {
  return String(committee.created_at ?? '').slice(0, 10);
}

/**
 * Список комитетов: отбор по дате создания, инициатору и статусу, поиск по
 * наименованию, сделке и клиенту. Показываются только комитеты, в которых
 * пользователь участвует: согласующие лица (в том числе замещающие) и инициатор.
 */
export function listCommittees(
  { search = '', dateFrom = '', dateTo = '', initiator = [], status = '' } = {},
  { userId = null } = {},
) {
  const committees = getDb()
    .prepare(`${COMMITTEE_SELECT} ORDER BY c.created_at DESC, c.id DESC`)
    .all()
    .map((row) => ({ ...toCommitteeResponse(row), snapshot: parseSnapshot(row.snapshot_json) }));

  const tokens =
    typeof search === 'string' && search.trim() !== ''
      ? search.trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru').split(' ')
      : [];
  const wantedStatus = COMMITTEE_STATUSES.includes(status) ? status : '';

  return (
    committees
      // Доступ к комитету — только у его участников.
      .filter((committee) => committeeAccess(committee, userId).is_participant)
      .filter((committee) => {
        if (initiator.length > 0 && !initiator.includes(committee.initiator_user_id)) return false;
        if (wantedStatus !== '' && committee.status !== wantedStatus) return false;
        const date = committeeDate(committee);
        if (date !== '' && dateFrom !== '' && date < dateFrom) return false;
        if (date !== '' && dateTo !== '' && date > dateTo) return false;
        if (tokens.length > 0) {
          const haystack = [committee.title, committee.deal_title, committee.client_full_name]
            .filter(Boolean)
            .join(' ')
            .toLocaleLowerCase('ru');
          if (!tokens.every((token) => haystack.includes(token))) return false;
        }
        return true;
      })
      .map((committee) => {
        const { snapshot, ...rest } = committee;
        const access = committeeAccess(committee, userId);
        return {
          ...rest,
          // Непрочитанные сообщения: отметка в таблице комитетов. Чат участников
          // не учитывается у того, кто его не видит (например, у инициатора).
          unread_messages: committeeUnreadTotal(
            committee.id,
            userId,
            access.can_view_members_chat,
          ),
        };
      })
  );
}

/**
 * Полная карточка комитета: снимок, состав голосующих с их голосами, итог,
 * чаты и журнал. Информация берётся из снимка, поэтому правки сделки её не меняют.
 */
/**
 * Место голосующего с его голосом: голос места — голос замещающего или самого
 * участника (в том числе замещавшего раньше), поэтому результат голосования не
 * теряется после окончания срока замены.
 */
function committeeVotersWithVotes(committee, votes = listCommitteeVotes(committee.id)) {
  const byUser = new Map(votes.map((vote) => [vote.user_id, vote]));
  return effectiveCommitteeVoters(committee).map((voter) => {
    const vote =
      byUser.get(voter.user_id) ??
      byUser.get(voter.original_user_id) ??
      committeeSubstituteIds(voter.original_user_id)
        .map((id) => byUser.get(id))
        .find(Boolean) ??
      null;
    return { ...voter, has_voted: Boolean(vote), vote };
  });
}

export function getCommitteeById(id) {
  const committee = getCommitteeRow(id);
  if (!committee) return null;

  const votes = listCommitteeVotes(id);
  const snapshot = committee.snapshot ?? {};

  return {
    ...committee,
    snapshot,
    votes,
    voters: committeeVotersWithVotes(committee, votes),
    result_conditions: committeeResultConditions(votes),
    history: listCommitteeHistory(id),
    messages: {
      [COMMITTEE_CHAT_MEMBERS]: listCommitteeMessages(id, COMMITTEE_CHAT_MEMBERS),
      [COMMITTEE_CHAT_GENERAL]: listCommitteeMessages(id, COMMITTEE_CHAT_GENERAL),
    },
  };
}

/**
 * Комитеты сделки: от новых к старым, с составом голосующих и их голосами.
 * Нужны вкладке «Комитет» карточки сделки; снимок в ответ не попадает.
 */
export function listDealCommittees(dealId) {
  const rows = getDb()
    .prepare(`${COMMITTEE_SELECT} WHERE c.deal_id = ? ORDER BY c.created_at DESC, c.id DESC`)
    .all(dealId);
  return rows.map((row) => {
    const committee = { ...toCommitteeResponse(row), snapshot: parseSnapshot(row.snapshot_json) };
    const { snapshot, ...summary } = committee;
    return { ...summary, voters: committeeVotersWithVotes(committee) };
  });
}

/**
 * Ждёт ли решения последний комитет сделки: пока итог не принят, переход на
 * следующие этапы запрещён. Комитета у сделки нет — решения тоже нет.
 */
export function dealCommitteePending(dealId) {
  const row = getDb()
    .prepare(`${COMMITTEE_SELECT} WHERE c.deal_id = ? ORDER BY c.created_at DESC, c.id DESC LIMIT 1`)
    .get(dealId);
  return !row || row.status === COMMITTEE_STATUS_PENDING;
}

/**
 * Комитет сделки на рассмотрении: пока итог не принят, сделка доступна только
 * для просмотра — изменения полей и этапа запрещены.
 */
export function dealCommitteeOnReview(dealId) {
  const row = getDb()
    .prepare(`${COMMITTEE_SELECT} WHERE c.deal_id = ? ORDER BY c.created_at DESC, c.id DESC LIMIT 1`)
    .get(dealId);
  return Boolean(row) && row.status === COMMITTEE_STATUS_PENDING;
}

/** Статус последнего комитета сделки: null — комитетов у сделки нет. */
export function lastDealCommitteeStatus(dealId) {
  const row = getDb()
    .prepare(`${COMMITTEE_SELECT} WHERE c.deal_id = ? ORDER BY c.created_at DESC, c.id DESC LIMIT 1`)
    .get(dealId);
  return row ? row.status : null;
}

/**
 * Сделки, по которым последний комитет одобрен, а предмет лизинга не заполнен:
 * они остаются на этапе «Комитет» и ждут перезапуска — карточка в канбане
 * выделяется жёлтой рамкой.
 */
export function dealIdsAwaitingRestart() {
  const rows = getDb()
    .prepare(
      `SELECT d.id AS deal_id
         FROM deals d
         JOIN committees c
           ON c.id = (
                SELECT c2.id
                  FROM committees c2
                 WHERE c2.deal_id = d.id
                 ORDER BY c2.created_at DESC, c2.id DESC
                 LIMIT 1
              )
        WHERE c.status IN (?, ?)
          AND (d.lease_item_mark_id IS NULL
               OR d.lease_item_model_id IS NULL
               OR d.lease_item_year IS NULL
               OR d.lease_item_mileage IS NULL)`,
    )
    .all(COMMITTEE_STATUS_APPROVED, COMMITTEE_STATUS_CONDITIONS);
  return new Set(rows.map((row) => row.deal_id));
}

/** Активный участник справочника комитета: период участия содержит момент. */
function isActiveCommitteeMember(userId, atIso) {
  const time = Date.parse(atIso ?? '');
  return listCommitteeMembers().some((member) => {
    if (member.user_id !== userId) return false;
    const start = Date.parse(member.starts_at ?? '');
    const end = Date.parse(member.ends_at ?? '');
    if (Number.isFinite(start) && Number.isFinite(time) && time < start) return false;
    if (Number.isFinite(end) && Number.isFinite(time) && time > end) return false;
    return true;
  });
}

/**
 * Участник комитета: входит в настроенный состав справочника с учётом периода
 * участия либо является голосующим хотя бы в одном комитете. Такому
 * пользователю на «Главной» показывается блок «Комитеты».
 */
export function committeeParticipant(userId, atIso = new Date().toISOString()) {
  if (!userId) return false;
  if (isActiveCommitteeMember(userId, atIso)) return true;
  return getDb()
    .prepare(COMMITTEE_SELECT)
    .all()
    .map((row) => ({ ...toCommitteeResponse(row), snapshot: parseSnapshot(row.snapshot_json) }))
    .some((committee) =>
      effectiveCommitteeVoters(committee, atIso).some((voter) => voter.user_id === userId),
    );
}

/** Проголосовал ли пользователь в комитете (место с учётом замен). */
function userVotedInCommittee(committee, userId) {
  const byUser = new Map(listCommitteeVotes(committee.id).map((vote) => [vote.user_id, vote]));
  const seat = effectiveCommitteeVoters(committee).find(
    (voter) =>
      voter.user_id === userId ||
      voter.original_user_id === userId ||
      committeeSubstituteIds(voter.original_user_id).includes(userId),
  );
  if (!seat) return null;
  const vote =
    byUser.get(seat.user_id) ??
    byUser.get(seat.original_user_id) ??
    committeeSubstituteIds(seat.original_user_id)
      .map((id) => byUser.get(id))
      .find(Boolean) ??
    null;
  return Boolean(vote);
}

/**
 * Комитеты «На рассмотрении», где пользователь — голосующий и ещё не отдал
 * голос: блок «Комитеты» на «Главной». От новых к старым.
 */
export function listPendingCommitteesForUser(userId) {
  if (!userId) return [];
  return getDb()
    .prepare(`${COMMITTEE_SELECT} ORDER BY c.created_at DESC, c.id DESC`)
    .all()
    .map((row) => ({ ...toCommitteeResponse(row), snapshot: parseSnapshot(row.snapshot_json) }))
    .filter((committee) => committee.status === COMMITTEE_STATUS_PENDING)
    .filter((committee) => userVotedInCommittee(committee, userId) === false)
    .map((committee) => ({
      id: committee.id,
      title: committee.title,
      initiator_full_name: committee.initiator_full_name,
      created_at: committee.created_at,
    }));
}

/**
 * Права текущего пользователя в комитете: голосовать и писать в чаты можно
 * только участникам (в общий чат — ещё инициатору), и только пока итог не принят.
 * Итог фиксируется после голосов всех участников, поэтому до этого голос можно
 * менять, а два отказа итог не фиксируют.
 */
export function committeeAccess(committee, userId) {
  const voters = effectiveCommitteeVoters(committee);
  const isVoter = Boolean(userId) && voters.some((voter) => voter.user_id === userId);
  const isInitiator = Boolean(userId) && committee?.initiator_user_id === userId;
  // Замещающий участника тоже участник комитета: он видит карточку и чат
  // участников, даже если срок замены ещё не начался.
  const isSubstitute = Boolean(userId) && committeeSubstitutes(committee).has(userId);
  // Участники комитета: согласующие лица (в том числе замещающие) и инициатор.
  const isParticipant = isVoter || isInitiator || isSubstitute;
  const pending = committee?.status === COMMITTEE_STATUS_PENDING;
  return {
    is_voter: isVoter,
    is_initiator: isInitiator,
    is_participant: isParticipant,
    /** Доступ к карточке комитета: только у его участников. */
    can_view: isParticipant,
    /** Чат участников: у инициатора его нет. */
    can_view_members_chat: isVoter || isSubstitute,
    can_vote: pending && isVoter,
    can_write_members_chat: pending && isVoter,
    can_write_general_chat: pending && isParticipant,
  };
}

/** Замещающие участников комитета: по любым срокам замен этого состава. */
function committeeSubstitutes(committee) {
  const voters = Array.isArray(committee?.snapshot?.voters) ? committee.snapshot.voters : [];
  const substitutes = new Set();
  for (const voter of voters) {
    for (const id of committeeSubstituteIds(voter.user_id)) substitutes.add(id);
  }
  return substitutes;
}

/** Значение справочника «Причины проигрыша» с текстом «Комитет». */
function committeeLossReasonId() {
  const row = getDb()
    .prepare(
      `SELECT v.id
         FROM dictionary_values v
         JOIN dictionaries d ON d.id = v.dictionary_id
        WHERE d.code = 'loss_reasons' AND v.value = 'Комитет'
        ORDER BY v.sort_order, v.id
        LIMIT 1`,
    )
    .get();
  return row?.id ?? null;
}

/** Строка базы -> сообщение чата для API. */
function toMessageResponse(row) {
  return {
    id: row.id,
    chat: row.chat,
    user_id: row.user_id,
    author_full_name: buildFullName({
      last_name: row.last_name,
      first_name: row.first_name,
      middle_name: row.middle_name,
    }),
    body: row.body,
    created_at: row.created_at,
  };
}

/** Сообщения одного чата: от старых к новым, как в переписке. */
export function listCommitteeMessages(committeeId, chat) {
  return getDb()
    .prepare(
      `SELECT m.id, m.chat, m.user_id, m.body, m.created_at,
              u.last_name, u.first_name, u.middle_name
         FROM committee_messages m
         JOIN users u ON u.id = m.user_id
        WHERE m.committee_id = ? AND m.chat = ?
        ORDER BY m.created_at, m.rowid`,
    )
    .all(committeeId, chat)
    .map(toMessageResponse);
}

/** Части ФИО пользователя: нужны для ответа на создание сообщения. */
function userNameRow(userId) {
  const row = getDb()
    .prepare('SELECT last_name, first_name, middle_name FROM users WHERE id = ?')
    .get(userId);
  return {
    last_name: row?.last_name ?? null,
    first_name: row?.first_name ?? null,
    middle_name: row?.middle_name ?? null,
  };
}

/**
 * Сообщение в чат комитета. Доступ проверяется по роли: в чат участников пишут
 * только участники, в общий — участники и инициатор. После принятого итога
 * переписка доступна только для чтения.
 */
export function createCommitteeMessage(committeeId, { userId, chat, body }) {
  const committee = getCommitteeRow(committeeId);
  if (!committee) return { status: 'not_found' };

  const access = committeeAccess(committee, userId);
  const allowed =
    chat === COMMITTEE_CHAT_MEMBERS
      ? access.can_write_members_chat
      : access.can_write_general_chat;
  if (!allowed) {
    return { status: committee.status === COMMITTEE_STATUS_PENDING ? 'forbidden' : 'decided' };
  }

  const createdAt = new Date().toISOString();
  const id = randomUUID();
  getDb()
    .prepare(
      `INSERT INTO committee_messages (id, committee_id, chat, user_id, body, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(id, committeeId, chat, userId, body, createdAt);
  return {
    status: 'ok',
    message: toMessageResponse({
      id,
      chat,
      user_id: userId,
      body,
      created_at: createdAt,
      ...userNameRow(userId),
    }),
  };
}

/** Текст решения для журнала: условия перечисляются словами. */
function decisionText(decision, conditions = []) {
  const label = COMMITTEE_DECISION_LABELS[decision] ?? decision;
  if (conditions.length === 0) return label;
  return `${label} (${conditions.map((item) => COMMITTEE_CONDITION_LABELS[item] ?? item).join(', ')})`;
}

/** Итог комитета и его условия одной строкой. */
function resultText(result, conditions = []) {
  const label = COMMITTEE_STATUS_LABELS[result] ?? result;
  if (conditions.length === 0) return label;
  return `${label} (${conditions.map((item) => COMMITTEE_CONDITION_LABELS[item] ?? item).join(', ')})`;
}

/**
 * Голос участника: один голос на участника, пока итог не принят, повторный
 * голос заменяет прежний. Когда итог определён, он фиксируется в записи
 * комитета, сделка переводится на следующий этап, а инициатор получает
 * уведомление в колокольчик.
 *
 * @returns {{ status: 'ok', committee: object, decided: string|null }
 *   | { status: 'not_found' | 'forbidden' | 'decided' }}
 */
export function castCommitteeVote(committeeId, { userId, decision, conditions = [] }) {
  const committee = getCommitteeRow(committeeId);
  if (!committee) return { status: 'not_found' };
  if (!committeeAccess(committee, userId).can_vote) {
    return { status: committee.status === COMMITTEE_STATUS_PENDING ? 'forbidden' : 'decided' };
  }

  const now = new Date().toISOString();
  const db = getDb();
  const existing = db
    .prepare('SELECT id FROM committee_votes WHERE committee_id = ? AND user_id = ?')
    .get(committeeId, userId);

  db.exec('BEGIN');
  try {
    if (existing) {
      db.prepare(
        'UPDATE committee_votes SET decision = ?, conditions_json = ?, updated_at = ? WHERE id = ?',
      ).run(decision, JSON.stringify(conditions), now, existing.id);
    } else {
      db.prepare(
        `INSERT INTO committee_votes
           (id, committee_id, user_id, decision, conditions_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(randomUUID(), committeeId, userId, decision, JSON.stringify(conditions), now, now);
    }

    insertCommitteeHistory(
      db,
      { committeeId, userId, action: 'vote', description: `Голос: ${decisionText(decision, conditions)}` },
      now,
    );
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  const votes = listCommitteeVotes(committeeId);
  const voterCount = Array.isArray(committee.snapshot?.voters)
    ? committee.snapshot.voters.length
    : 0;
  const decided = committeeResult(votes, voterCount);

  // Задача участника закрывается после его голоса: уведомления о сроке и
  // напоминание «примите решение» участнику снимаются.
  closeCommitteeTasksWithNotices(committeeId, userId);
  markCommitteeDecisionRemindersRead(committeeId, userId);

  if (decided) decideCommittee(committee, decided, { userId, decidedAt: now });

  return { status: 'ok', committee: getCommitteeById(committeeId), decided };
}

/**
 * Задачи комитета закрываются автоматически, а уведомления «срок скоро истекает»
 * и «просрочена» по этим задачам отмечаются прочитанными: решать больше нечего.
 */
function closeCommitteeTasksWithNotices(committeeId, responsibleUserId = null) {
  for (const taskId of closeCommitteeTasks(committeeId, responsibleUserId)) {
    markNotificationsReadBySourcePrefix(`task-soon:${taskId}`);
    markNotificationsReadBySourcePrefix(`task-overdue:${taskId}`);
  }
}

/**
 * Напоминание «примите решение» снимается у того участника, который сам отдал
 * голос по этому комитету (уведомление о создании комитета и о замещении).
 * Остальным напоминание НЕ снимается: даже если итог уже зафиксирован (например,
 * два отказа), остальные участники всё равно должны проголосовать.
 */
function markCommitteeDecisionRemindersRead(committeeId, userId) {
  markNotificationsReadBySourcePrefix(`committee-created:${committeeId}:${userId}`);
  markNotificationsReadBySourcePrefix(`committee-substitute:${committeeId}:${userId}`);
}

/** Фиксация итога: статус комитета и запись в журнале. */
function decideCommittee(committee, result, { userId, decidedAt }) {
  const conditions = committeeResultConditions(listCommitteeVotes(committee.id));
  const db = getDb();

  db.exec('BEGIN');
  try {
    db.prepare('UPDATE committees SET status = ?, decided_at = ? WHERE id = ?').run(
      result,
      decidedAt,
      committee.id,
    );
    insertCommitteeHistory(
      db,
      {
        committeeId: committee.id,
        userId,
        action: 'result',
        description: `Итог комитета: ${resultText(result, conditions)}`,
      },
      decidedAt,
    );
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  // Итог принят: задачи комитета закрываются, напоминания о сроке снимаются.
  // Напоминания «примите решение» остаются: остальные участники ещё голосуют.
  closeCommitteeTasksWithNotices(committee.id);

  applyCommitteeResultToDeal(committee, result, { userId, decidedAt });
}

/**
 * Результат комитета в сделке: одобрение переводит её на «Подготовку
 * документов», отказ — в «Проиграна» с причиной «Комитет». Смена статуса
 * пишется и в журнал комитета, и в журнал сделки; инициатор получает
 * уведомление в колокольчик со ссылкой на карточку комитета.
 */
function applyCommitteeResultToDeal(committee, result, { userId, decidedAt }) {
  const deal = getDealById(committee.deal_id);
  if (!deal) return;

  const conditions = committeeResultConditions(listCommitteeVotes(committee.id));
  const approved = result !== COMMITTEE_STATUS_REJECTED;
  // Одобрение переводит сделку на «Подготовку документов» только с заполненным
  // предметом лизинга: иначе сделка остаётся на «Комитете» и получает плашку,
  // а после заполнения предмета комитет перезапускается.
  const leaseItemReady = dealLeaseItemFilled(deal);
  const status = approved
    ? leaseItemReady
      ? dealStatusByTitle(deal.crm_type, DEAL_DOCS_STAGE_TITLE)
      : deal.status
    : dealLossStatus(deal.crm_type);

  if (status && status !== deal.status) {
    const resultLabel = COMMITTEE_STATUS_LABELS[result] ?? result;
    const fromLabel = DEAL_STATUS_LABELS[deal.status] ?? deal.status;
    const toLabel = DEAL_STATUS_LABELS[status] ?? status;
    updateDeal(
      deal.id,
      {
        title: deal.title,
        client_id: deal.client_id,
        manager_user_id: deal.manager_user_id,
        status,
        comment: deal.comment,
        potential: deal.potential,
        supplier_id: deal.supplier_id,
        channel_value_id: deal.channel_value_id,
        loss_reason_value_id: approved ? null : committeeLossReasonId(),
        lease_term_months: deal.lease_term_months,
        lease_rate_percent: deal.lease_rate_percent,
        advance_amount: deal.advance_amount,
        advance_date: deal.advance_date,
        vat_mode: deal.vat_mode,
        lease_value: deal.lease_value,
        // Предмет лизинга решением комитета не сбрасывается.
        lease_item_mark_id: deal.lease_item_mark_id,
        lease_item_model_id: deal.lease_item_model_id,
        lease_item_year: deal.lease_item_year,
        lease_item_mileage: deal.lease_item_mileage,
        lease_item_unknown: deal.lease_item_unknown,
      },
      {
        // Запись в истории сделки — от имени «Комитет», а не проголосовавшего.
        userId: null,
        history: {
          action: 'committee_decision',
          description:
            `Комитет принял решение: ${resultLabel}. ` +
            `Статус изменён: ${fromLabel} → ${toLabel}` +
            (approved ? '' : '. Причина: Комитет'),
        },
      },
    );
    insertCommitteeHistory(
      getDb(),
      {
        committeeId: committee.id,
        userId: null,
        action: 'deal_status',
        description: `Сделка переведена в «${DEAL_STATUS_LABELS[status] ?? status}»`,
      },
      decidedAt,
    );
  }

  // Одобрено, но предмет лизинга не заполнен: сделка осталась на «Комитете».
  // Причина фиксируется в журнале комитета — карточка сделки показывает плашку.
  if (approved && !leaseItemReady) {
    insertCommitteeHistory(
      getDb(),
      {
        committeeId: committee.id,
        userId: null,
        action: 'lease_item_missing',
        description:
          'Предмет лизинга не заполнен: сделка не переведена на «Подготовка документов»',
      },
      decidedAt,
    );
  }

  const initiator = committee.initiator_user_id ?? deal.manager_user_id;
  const bodyText = conditions.length
    ? `${committee.title} · Условия: ${conditions.map((item) => COMMITTEE_CONDITION_LABELS[item] ?? item).join(', ')}`
    : committee.title;
  // Результат рассмотрения получают инициатор комитета и лица, принимающие
  // решение. Ключ источника — на каждого получателя: прочтение одним
  // пользователем не влияет на уведомление другого.
  const recipients = new Set();
  if (initiator) recipients.add(initiator);
  for (const voter of committee.snapshot?.voters ?? []) recipients.add(voter.user_id);
  for (const voter of effectiveCommitteeVoters(committee)) recipients.add(voter.user_id);

  for (const recipient of recipients) {
    createNotification({
      userId: recipient,
      type: 'committee',
      title: `Комитет: ${COMMITTEE_STATUS_LABELS[result] ?? result}`,
      body: bodyText,
      entityType: 'committee',
      entityId: committee.id,
      link: `/committees?open=${encodeURIComponent(committee.id)}`,
      sourceKey: `committee-result:${committee.id}:${recipient}`,
    });
  }
}

/** Записи журнала справочника «Комитет»: участники и замены. */
export const COMMITTEE_LOG_ACTIONS = {
  memberAdd: 'member_add',
  memberRemove: 'member_remove',
  substitutionCreate: 'substitution_create',
  substitutionUpdate: 'substitution_update',
  /** Срок сокращён правкой: подмена перестала действовать вручную. */
  substitutionManualEnd: 'substitution_manual_end',
  /** Подмена отменена кнопкой. */
  substitutionCancel: 'substitution_cancel',
  /** Срок истёк: подмена завершилась автоматически. */
  substitutionEnd: 'substitution_end',
};

/** Сколько записей журнала отдаётся за один запрос. */
export const COMMITTEE_LOG_LIMIT = 100;

/** ФИО пользователя по идентификатору: пустая строка, если записи нет. */
function fullNameOf(userId) {
  const row = userNameRow(userId);
  return buildFullName(row);
}

/** Период подмены одной строкой: пустые границы не ограничивают. */
function substitutionPeriodText(startsAt, endsAt) {
  if (!startsAt && !endsAt) return 'без ограничения срока';
  const from = startsAt ? `с ${formatHistoryDateTime(startsAt)}` : 'с начала';
  const to = endsAt ? `по ${formatHistoryDateTime(endsAt)}` : 'без ограничения';
  return `${from} ${to}`;
}

const SUBSTITUTION_SELECT = `
  SELECT s.id, s.replaced_user_id, s.substitute_user_id, s.starts_at, s.ends_at,
         s.created_at, s.ended_at,
         r.last_name  AS replaced_last_name,
         r.first_name AS replaced_first_name,
         r.middle_name AS replaced_middle_name,
         p.last_name  AS substitute_last_name,
         p.first_name AS substitute_first_name,
         p.middle_name AS substitute_middle_name
    FROM committee_substitutions s
    JOIN users r ON r.id = s.replaced_user_id
    JOIN users p ON p.id = s.substitute_user_id`;

/** Действует ли подмена в указанный момент: пустые границы не ограничивают. */
function substitutionActiveAt(row, atIso) {
  const time = Date.parse(atIso ?? '');
  if (!Number.isFinite(time)) return false;
  const start = Date.parse(row.starts_at ?? '');
  const end = Date.parse(row.ends_at ?? '');
  if (Number.isFinite(start) && time < start) return false;
  if (Number.isFinite(end) && time > end) return false;
  return true;
}

/** Строка базы -> замена участника для API. */
function toSubstitutionResponse(row, atIso) {
  const start = Date.parse(row.starts_at ?? '');
  const end = Date.parse(row.ends_at ?? '');
  const time = Date.parse(atIso ?? '');
  return {
    id: row.id,
    replaced_user_id: row.replaced_user_id,
    replaced_full_name: buildFullName({
      last_name: row.replaced_last_name,
      first_name: row.replaced_first_name,
      middle_name: row.replaced_middle_name,
    }),
    substitute_user_id: row.substitute_user_id,
    substitute_full_name: buildFullName({
      last_name: row.substitute_last_name,
      first_name: row.substitute_first_name,
      middle_name: row.substitute_middle_name,
    }),
    starts_at: row.starts_at ?? null,
    ends_at: row.ends_at ?? null,
    created_at: row.created_at,
    is_active: substitutionActiveAt(row, atIso),
    is_planned: Number.isFinite(start) && Number.isFinite(time) && time < start,
    is_finished: Number.isFinite(end) && Number.isFinite(time) && time > end,
  };
}

/** Все замены участников: по заменяемому пользователю и началу срока. */
export function listCommitteeSubstitutions(atIso = new Date().toISOString()) {
  return getDb()
    .prepare(`${SUBSTITUTION_SELECT} ORDER BY r.last_name, r.first_name, s.starts_at, s.id`)
    .all()
    .map((row) => toSubstitutionResponse(row, atIso));
}

/** Замена по идентификатору. */
export function getCommitteeSubstitutionById(id, atIso = new Date().toISOString()) {
  const row = getDb().prepare(`${SUBSTITUTION_SELECT} WHERE s.id = ?`).get(id);
  return row ? toSubstitutionResponse(row, atIso) : null;
}

/** Действующая замена участника: во время её срока голосует замещающий. */
export function activeCommitteeSubstitution(userId, atIso = new Date().toISOString()) {
  const rows = getDb()
    .prepare(`${SUBSTITUTION_SELECT} WHERE s.replaced_user_id = ?`)
    .all(userId);
  const active = rows.find((row) => substitutionActiveAt(row, atIso));
  return active ? toSubstitutionResponse(active, atIso) : null;
}

/**
 * Голосующие комитета с учётом замен: у участника, для которого действует
 * подмена, голосует замещающий. Снимок состава не меняется — замены
 * применяются при чтении карточки, поэтому сделка всегда показывает того,
 * кто голосует сейчас.
 */
export function effectiveCommitteeVoters(committee, atIso = new Date().toISOString()) {
  const voters = Array.isArray(committee?.snapshot?.voters) ? committee.snapshot.voters : [];
  return voters.map((voter) => {
    const substitution = activeCommitteeSubstitution(voter.user_id, atIso);
    return {
      user_id: substitution ? substitution.substitute_user_id : voter.user_id,
      full_name: substitution ? substitution.substitute_full_name : voter.full_name,
      original_user_id: voter.user_id,
      original_full_name: voter.full_name,
      substituted: Boolean(substitution),
      substitution_id: substitution?.id ?? null,
    };
  });
}

/** Запись журнала справочника. Вызывается внутри транзакции действия. */
export function insertMemberLog(db, { action, description, userId = null }, createdAt) {
  db.prepare(
    `INSERT INTO committee_member_log (id, action, description, user_id, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(
    randomUUID(),
    action,
    description,
    userId ?? null,
    createdAt ?? new Date().toISOString(),
  );
}

/**
 * Автоматическая запись об окончании срока замены: по одной на подмену.
 * Вызывается при чтении журнала — планировщика в приложении нет.
 */
function closeFinishedSubstitutions(now = new Date().toISOString()) {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT s.id, s.starts_at, s.ends_at,
              r.last_name AS replaced_last_name, r.first_name AS replaced_first_name,
              r.middle_name AS replaced_middle_name,
              p.last_name AS substitute_last_name, p.first_name AS substitute_first_name,
              p.middle_name AS substitute_middle_name
         FROM committee_substitutions s
         JOIN users r ON r.id = s.replaced_user_id
         JOIN users p ON p.id = s.substitute_user_id
        WHERE s.ends_at IS NOT NULL AND s.ends_at <= ? AND s.ended_at IS NULL`,
    )
    .all(now);

  for (const row of rows) {
    const replaced = buildFullName({
      last_name: row.replaced_last_name,
      first_name: row.replaced_first_name,
      middle_name: row.replaced_middle_name,
    });
    const substitute = buildFullName({
      last_name: row.substitute_last_name,
      first_name: row.substitute_first_name,
      middle_name: row.substitute_middle_name,
    });
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE committee_substitutions SET ended_at = ? WHERE id = ? AND ended_at IS NULL').run(
        now,
        row.id,
      );
      insertMemberLog(
        db,
        {
          action: COMMITTEE_LOG_ACTIONS.substitutionEnd,
          description: `Замена завершена автоматически: ${substitute} заменял ${replaced} ${substitutionPeriodText(
            row.starts_at,
            row.ends_at,
          )}`,
        },
        now,
      );
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
}

/** Журнал справочника «Комитет»: от новых записей к старым. */
export function listCommitteeMemberLog({ limit = COMMITTEE_LOG_LIMIT } = {}) {
  // Истёкшие замены отмечаются автоматически при чтении журнала.
  closeFinishedSubstitutions();
  const size = Number.isInteger(limit) && limit > 0 ? Math.min(limit, COMMITTEE_LOG_LIMIT) : COMMITTEE_LOG_LIMIT;
  return getDb()
    .prepare(
      `SELECT l.id, l.action, l.description, l.created_at,
              u.last_name, u.first_name, u.middle_name
         FROM committee_member_log l
         LEFT JOIN users u ON u.id = l.user_id
        ORDER BY l.created_at DESC, l.rowid DESC
        LIMIT ?`,
    )
    .all(size)
    .map((row) => ({
      id: row.id,
      action: row.action,
      description: row.description,
      user_full_name:
        buildFullName({
          last_name: row.last_name,
          first_name: row.first_name,
          middle_name: row.middle_name,
        }) || 'Система',
      created_at: row.created_at,
    }));
}

/** Пересечение сроков замен одного участника: две подмены одновременно нельзя. */
export function findOverlappingSubstitution({
  replacedUserId,
  startsAt = null,
  endsAt = null,
  excludeId = null,
}) {
  const start = Date.parse(startsAt ?? '');
  const end = Date.parse(endsAt ?? '');
  const startA = Number.isFinite(start) ? start : -Infinity;
  const endA = Number.isFinite(end) ? end : Infinity;

  const rows = getDb()
    .prepare(`${SUBSTITUTION_SELECT} WHERE s.replaced_user_id = ?`)
    .all(replacedUserId);
  const found = rows.find((row) => {
    if (excludeId && row.id === excludeId) return false;
    const rowStart = Date.parse(row.starts_at ?? '');
    const rowEnd = Date.parse(row.ends_at ?? '');
    const startB = Number.isFinite(rowStart) ? rowStart : -Infinity;
    const endB = Number.isFinite(rowEnd) ? rowEnd : Infinity;
    // Пустая граница означает бесконечность: периоды пересекаются, если
    // начало одного не позже конца другого.
    return startA <= endB && startB <= endA;
  });
  return found ? toSubstitutionResponse(found, new Date().toISOString()) : null;
}

/** Новая замена участника: во время срока вместо него голосует замещающий. */
export function createCommitteeSubstitution(
  { replacedUserId, substituteUserId, startsAt = null, endsAt = null },
  { actorUserId = null } = {},
) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = randomUUID();
  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO committee_substitutions
         (id, replaced_user_id, substitute_user_id, starts_at, ends_at, created_at, updated_at, ended_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
    ).run(id, replacedUserId, substituteUserId, startsAt, endsAt, now, now);
    insertMemberLog(
      db,
      {
        action: COMMITTEE_LOG_ACTIONS.substitutionCreate,
        description: `Замена: ${fullNameOf(substituteUserId)} заменяет ${fullNameOf(
          replacedUserId,
        )} ${substitutionPeriodText(startsAt, endsAt)}`,
        userId: actorUserId,
      },
      now,
    );
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  notifySubstituteInCommittees(replacedUserId, substituteUserId, { actorUserId });
  return getCommitteeSubstitutionById(id);
}

/**
 * Правка замены. Если после правки срок больше не покрывает текущий момент,
 * подмена завершается вручную — об этом отдельная запись в журнале.
 */
export function updateCommitteeSubstitution(
  id,
  { substituteUserId, startsAt = null, endsAt = null },
  { actorUserId = null } = {},
) {
  const db = getDb();
  const before = db.prepare(`${SUBSTITUTION_SELECT} WHERE s.id = ?`).get(id);
  if (!before) return { status: 'not_found' };

  const now = new Date().toISOString();
  const wasActive = substitutionActiveAt(before, now);
  // Ручное завершение (срок сокращён) отмечается сразу, чтобы по этому же
  // сроку не появилась ещё и автоматическая запись.
  const manualEnd =
    wasActive &&
    !substitutionActiveAt(
      { ...before, substitute_user_id: substituteUserId, starts_at: startsAt, ends_at: endsAt },
      now,
    );

  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE committee_substitutions
          SET substitute_user_id = ?, starts_at = ?, ends_at = ?, updated_at = ?, ended_at = ?
        WHERE id = ?`,
    ).run(substituteUserId, startsAt, endsAt, now, manualEnd ? now : null, id);

    const period = substitutionPeriodText(startsAt, endsAt);
    insertMemberLog(
      db,
      {
        action: manualEnd
          ? COMMITTEE_LOG_ACTIONS.substitutionManualEnd
          : COMMITTEE_LOG_ACTIONS.substitutionUpdate,
        description: manualEnd
          ? `Замена завершена вручную (срок сокращён): ${fullNameOf(
              substituteUserId,
            )} заменял ${fullNameOf(before.replaced_user_id)} ${period}`
          : `Замена изменена: ${fullNameOf(substituteUserId)} заменяет ${fullNameOf(
              before.replaced_user_id,
            )} ${period}`,
        userId: actorUserId,
      },
      now,
    );
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  // Заменяющий изменился: новому участнику нужны задача и уведомление.
  if (before.substitute_user_id !== substituteUserId) {
    notifySubstituteInCommittees(before.replaced_user_id, substituteUserId, { actorUserId });
  }
  return { status: 'ok', substitution: getCommitteeSubstitutionById(id) };
}

/** Отмена замены: подмена перестаёт действовать сразу, запись остаётся в журнале. */
export function deleteCommitteeSubstitution(id, { actorUserId = null } = {}) {
  const db = getDb();
  const before = db.prepare(`${SUBSTITUTION_SELECT} WHERE s.id = ?`).get(id);
  if (!before) return { status: 'not_found' };

  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM committee_substitutions WHERE id = ?').run(id);
    insertMemberLog(
      db,
      {
        action: COMMITTEE_LOG_ACTIONS.substitutionCancel,
        description: `Замена отменена вручную: ${fullNameOf(
          before.substitute_user_id,
        )} заменял ${fullNameOf(before.replaced_user_id)} ${substitutionPeriodText(
          before.starts_at,
          before.ends_at,
        )}`,
        userId: actorUserId,
      },
      now,
    );
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return { status: 'ok' };
}

/**
 * Замена в уже созданных комитетах: замещающему ставится задача и приходит
 * уведомление о необходимости принять решение. Срок задачи остаётся прежним —
 * он берётся у задачи места (иначе 15 минут от создания комитета).
 */
function notifySubstituteInCommittees(replacedUserId, substituteUserId, { actorUserId = null } = {}) {
  const db = getDb();
  const committees = db.prepare('SELECT id, title, created_at, snapshot_json FROM committees').all();

  for (const row of committees) {
    const snapshot = parseSnapshot(row.snapshot_json);
    const seat = (snapshot.voters ?? []).find((voter) => voter.user_id === replacedUserId);
    if (!seat) continue;

    const seatTask = db
      .prepare(
        `SELECT due_at
           FROM tasks
          WHERE committee_id = ? AND responsible_user_id = ?
          ORDER BY created_at
          LIMIT 1`,
      )
      .get(row.id, replacedUserId);
    const dueAt =
      seatTask?.due_at ??
      new Date(Date.parse(row.created_at) + COMMITTEE_TASK_LEAD_MS).toISOString();

    const already = db
      .prepare('SELECT 1 AS found FROM tasks WHERE committee_id = ? AND responsible_user_id = ?')
      .get(row.id, substituteUserId);
    if (!already) {
      createTask(
        {
          title: `Принять решение: ${row.title}`,
          description: 'Замена участника комитета: примите решение.',
          due_at: dueAt,
          responsible_user_id: substituteUserId,
          committee_id: row.id,
        },
        actorUserId,
      );
    }

    createNotification({
      userId: substituteUserId,
      type: 'committee',
      title: 'Комитет: вы замещаете участника',
      body: `${row.title}: примите решение`,
      entityType: 'committee',
      entityId: row.id,
      link: `/committees?open=${encodeURIComponent(row.id)}`,
      sourceKey: `committee-substitute:${row.id}:${substituteUserId}`,
    });
  }
}









