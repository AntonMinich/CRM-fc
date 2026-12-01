/**
 * Проверка серверной логики модуля «Комитет».
 * Запуск: npm run check:committees
 *
 * Сервер поднимается на временной базе, сценарии проходят через реальные
 * HTTP-запросы от имени разных пользователей: создание комитета при переходе
 * сделки на этап со снимком действующего графика, расчёт итога голосования,
 * перевод сделки с причиной «Комитет» и доступ к чатам по ролям.
 */

import { rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DB_FILE = join(PROJECT_ROOT, 'data', `_check-committees-${process.pid}.db`);
process.env.FINCODE_DB = DB_FILE;

for (const suffix of ['', '-wal', '-shm']) {
  rmSync(`${DB_FILE}${suffix}`, { force: true });
}

const { startAppServer } = await import('../server/index.mjs');
const { hashPassword } = await import('../server/passwords.mjs');
const { loginCookie } = await import('./_auth.mjs');

const results = [];
let failed = 0;

function check(condition, title, detail = '') {
  const ok = Boolean(condition);
  if (!ok) failed += 1;
  results.push({ ok, title, detail });
}

const app = await startAppServer({ port: 0, staticDir: null });
const base = app.url;

/** Запрос от имени пользователя: сессия передаётся cookie. */
async function api(cookie, method, path, body) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      Cookie: cookie,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }
  return { status: response.status, payload };
}

/** Пользователь вне состава комитета: нужен проверкам доступа к чатам. */
function insertOutsiderUser() {
  const db = new DatabaseSync(DB_FILE);
  try {
    const columns = db.prepare("PRAGMA table_info('users')").all().map((column) => column.name);
    const source = db.prepare('SELECT * FROM users LIMIT 1').get();
    const row = {
      ...source,
      id: 'usr-check-committee-outsider',
      last_name: 'Посторонний',
      first_name: 'Олег',
      middle_name: null,
      login: 'outsider',
      password_hash: hashPassword('666666'),
      selectable_as_responsible: 0,
    };
    db.prepare(
      `INSERT INTO users (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    ).run(...columns.map((name) => row[name] ?? null));
  } finally {
    db.close();
  }
}

/**
 * Текущий пользователь приложения: колокольчик читает уведомления именно его.
 * Инициатором комитета назначается этот пользователь, поэтому проверка
 * уведомления идёт через API от его имени.
 */
function makeCurrentUser(userId) {
  const db = new DatabaseSync(DB_FILE);
  try {
    db.prepare('UPDATE users SET selectable_as_responsible = 0').run();
    db.prepare('UPDATE users SET selectable_as_responsible = 1 WHERE id = ?').run(userId);
  } finally {
    db.close();
  }
}

const hours = (count) => count * 60 * 60 * 1000;
const iso = (offset) => new Date(Date.now() + offset).toISOString();

/** Чтение рабочей базы проверки: нужны записи, недоступные текущему пользователю. */
function withDb(run) {
  const db = new DatabaseSync(DB_FILE);
  try {
    return run(db);
  } finally {
    db.close();
  }
}

try {
  insertOutsiderUser();

  // --- Пользователи и участники комитета -----------------------------------
  const ADMIN = await loginCookie(base, 'minich', '111111');
  const VOTER_1 = await loginCookie(base, 'minich', '111111');
  const VOTER_2 = await loginCookie(base, 'nikitin', '222222');
  const VOTER_3 = await loginCookie(base, 'nazarov', '333333');
  const VOTER_4 = await loginCookie(base, 'dikan', '444444');
  const INITIATOR = await loginCookie(base, 'morozov', '555555');
  const OUTSIDER = await loginCookie(base, 'outsider', '666666');

  const users = await api(ADMIN, 'GET', '/api/users');
  const userIds = new Map((users.payload?.items ?? []).map((item) => [item.full_name, item.id]));
  const minichId = userIds.get('Минич Антон Андреевич');
  const nikitinId = userIds.get('Никитин Спартак Сергеевич');
  const nazarovId = userIds.get('Назаров Максим Викторович');
  const dikanId = userIds.get('Дикан Владимир Владимирович');
  const morozovId = userIds.get('Морозов Артем Александрович');
  check(
    Boolean(minichId && nikitinId && nazarovId && dikanId && morozovId),
    'Пользователи системы доступны для выбора участников',
    `${userIds.size} записей`,
  );
  // Инициатор комитета — текущий пользователь приложения: так уведомление
  // о результате читается через API колокольчика.
  makeCurrentUser(morozovId);

  const members = [];
  for (const [userId] of [
    [minichId],
    [nikitinId],
    [nazarovId],
    [dikanId],
  ]) {
    members.push(await api(ADMIN, 'POST', '/api/committee/members', { user_id: userId }));
  }
  check(
    members.every((item) => item.status === 201),
    'Участники комитета добавляются',
    members.map((item) => item.status).join('/'),
  );

  const future = await api(ADMIN, 'POST', '/api/committee/members', {
    user_id: 'usr-check-committee-outsider',
    starts_at: iso(hours(24)),
  });
  check(
    future.status === 201 && future.payload?.starts_at !== null,
    'Период участия сохраняется',
    `${future.status} ${future.payload?.starts_at}`,
  );

  const duplicate = await api(ADMIN, 'POST', '/api/committee/members', { user_id: minichId });
  check(
    duplicate.status === 422 && Boolean(duplicate.payload?.error?.fieldErrors?.user_id),
    'Повторное добавление участника отклонено',
    `статус ${duplicate.status}`,
  );

  const badPeriod = await api(ADMIN, 'PATCH', `/api/committee/members/${future.payload.id}`, {
    starts_at: iso(hours(24)),
    ends_at: iso(hours(1)),
  });
  check(
    badPeriod.status === 422 && badPeriod.payload?.error?.fieldErrors?.ends_at === '«По» не раньше «С»',
    'Период «по» раньше «с» отклонён',
    `${badPeriod.status} ${JSON.stringify(badPeriod.payload?.error?.fieldErrors)}`,
  );

  const memberList = await api(ADMIN, 'GET', '/api/committee/members');
  check(
    (memberList.payload?.items ?? []).length === 5,
    'Справочник участников отдаёт список',
    `элементов ${(memberList.payload?.items ?? []).length}`,
  );

  // --- Сделка с графиком ----------------------------------------------------
  const client = await api(ADMIN, 'POST', '/api/clients', {
    last_name: 'Комитетов',
    first_name: 'Иван',
    phone: '+375291234501',
    responsible_user_id: morozovId,
  });
  check(client.status === 201, 'Клиент для сделки создан', `статус ${client.status}`);

  /** Поля графика обязательны: сделка создаётся на этапе «Коммерческое предложение». */
  const scheduleFields = {
    potential: 15000,
    lease_term_months: 36,
    lease_rate_percent: 20,
    advance_amount: 3000,
    advance_date: '2026-01-15',
    vat_mode: 'none',
    lease_value: 15000,
  };
  const dealBase = {
    title: 'Лизинг станка',
    client_id: client.payload.id,
    manager_user_id: morozovId,
    crm_type: 'auto',
    comment: null,
    supplier_id: null,
    channel_value_id: null,
    loss_reason_value_id: null,
    ...scheduleFields,
  };

  const deal = await api(ADMIN, 'POST', '/api/deals', { ...dealBase, status: 'auto-2' });
  check(deal.status === 201, 'Сделка создана на этапе «Коммерческое предложение»', `статус ${deal.status}`);

  const createdAtCommittee = await api(ADMIN, 'POST', '/api/deals', {
    ...dealBase,
    title: 'Без графика',
    status: 'auto-komitet',
  });
  check(
    createdAtCommittee.status === 422 &&
      Boolean(createdAtCommittee.payload?.error?.fieldErrors?.status),
    'Новая сделка не создаётся сразу на этапе «Комитет»',
    `${createdAtCommittee.status} ${JSON.stringify(createdAtCommittee.payload?.error?.fieldErrors)}`,
  );

  const withoutSchedule = await api(ADMIN, 'PATCH', `/api/deals/${deal.payload.id}`, {
    ...dealBase,
    status: 'auto-komitet',
  });
  check(
    withoutSchedule.status === 422 &&
      withoutSchedule.payload?.error?.fieldErrors?.status ===
        'Для этапа «Комитет» нужен действующий график',
    'Без действующего графика переход на этап «Комитет» запрещён',
    `${withoutSchedule.status} ${JSON.stringify(withoutSchedule.payload?.error?.fieldErrors)}`,
  );
  const afterRefuse = await api(ADMIN, 'GET', `/api/deals/${deal.payload.id}`);
  check(afterRefuse.payload?.status === 'auto-2', 'Отклонённый переход статус сделки не меняет');

  const schedule = await api(ADMIN, 'POST', `/api/deals/${deal.payload.id}/schedules`);
  check(
    schedule.status === 201 && schedule.payload?.is_active === true,
    'Действующий график сформирован',
    `${schedule.status} активен ${schedule.payload?.is_active}`,
  );

  const moved = await api(ADMIN, 'PATCH', `/api/deals/${deal.payload.id}`, {
    ...dealBase,
    status: 'auto-komitet',
  });
  check(
    moved.payload?.status === 'auto-komitet',
    'Сделка переходит на этап «Комитет»',
    `статус ${moved.payload?.status} ${JSON.stringify(moved.payload).slice(0, 300)}`,
  );

  const list = await api(ADMIN, 'GET', '/api/committees');
  const committee = (list.payload?.items ?? [])[0];
  check(
    list.status === 200 &&
      (list.payload?.items ?? []).length === 1 &&
      committee?.title === 'Комитет - Лизинг станка' &&
      committee?.status === 'pending' &&
      committee?.status_label === 'На рассмотрении' &&
      committee?.initiator_user_id === morozovId &&
      committee?.client_full_name === 'Комитетов Иван',
    'Переход на этап создаёт запись комитета с инициатором и клиентом',
    `${committee?.title} / ${committee?.status_label} / ${committee?.client_full_name}`,
  );

  const card = await api(ADMIN, 'GET', `/api/committees/${committee.id}`);
  const snapshot = card.payload?.snapshot ?? {};
  check(
    card.status === 200 &&
      snapshot.client?.full_name === 'Комитетов Иван' &&
      snapshot.client?.phone === '+375291234501' &&
      snapshot.schedule?.id === schedule.payload.id &&
      snapshot.schedule?.number === 1 &&
      snapshot.schedule?.value_with_vat === 15000 &&
      snapshot.schedule?.lease_term_months === 36 &&
      snapshot.initiator?.user_id === morozovId,
    'В снимке комитета — данные клиента и действующий график',
    `график № ${snapshot.schedule?.number}, клиент ${snapshot.client?.full_name}`,
  );
  check(
    (card.payload?.voters ?? []).length === 4 &&
      !(card.payload?.voters ?? []).some(
        (voter) => voter.user_id === 'usr-check-committee-outsider',
      ),
    'В состав голосующих попадают только участники со своим периодом',
    `голосующих ${(card.payload?.voters ?? []).length}`,
  );

  const outsiderCard = await api(OUTSIDER, 'GET', `/api/committees/${committee.id}`);
  const initiatorCard = await api(INITIATOR, 'GET', `/api/committees/${committee.id}`);
  check(
    card.payload?.access?.can_vote === true &&
      outsiderCard.payload?.access?.can_vote === false &&
      initiatorCard.payload?.access?.can_vote === false,
    'Голосовать может только участник комитета',
    `${card.payload?.access?.can_vote}/${outsiderCard.payload?.access?.can_vote}/${initiatorCard.payload?.access?.can_vote}`,
  );

  // --- Задача участнику и уведомление о создании ----------------------------
  const voterTasks = await api(ADMIN, 'GET', `/api/tasks?responsible=${minichId}`);
  const committeeTask = (voterTasks.payload?.items ?? []).find(
    (task) => task.committee_id === committee.id,
  );
  const taskLeadMinutes = committeeTask
    ? Math.round((Date.parse(committeeTask.due_at) - Date.parse(committee.created_at)) / 60000)
    : null;
  check(
    Boolean(committeeTask) &&
      committeeTask.title === 'Принять решение: Комитет - Лизинг станка' &&
      committeeTask.responsible_user_id === minichId &&
      taskLeadMinutes === 15,
    'При создании комитета участнику ставится задача со сроком 15 минут',
    `${committeeTask?.title} · срок ${taskLeadMinutes} мин`,
  );

  const createdNotices = withDb((db) =>
    db
      .prepare(
        "SELECT user_id, link FROM notifications WHERE title = 'Комитет создан: примите решение'",
      )
      .all(),
  );
  check(
    createdNotices.length === 4 &&
      createdNotices.every((item) => item.link === `/committees?open=${committee.id}`) &&
      createdNotices.some((item) => item.user_id === minichId),
    'Участникам приходит уведомление о создании комитета',
    `${createdNotices.length} уведомлений`,
  );

  // --- Чаты: доступ по ролям -----------------------------------------------
  const memberChat = await api(VOTER_1, 'POST', `/api/committees/${committee.id}/messages`, {
    chat: 'members',
    body: 'График проверил',
  });
  const generalChat = await api(VOTER_1, 'POST', `/api/committees/${committee.id}/messages`, {
    chat: 'general',
    body: 'Вопрос по авансу',
  });
  check(
    memberChat.status === 201 && generalChat.status === 201,
    'Участник пишет в оба чата',
    `${memberChat.status}/${generalChat.status}`,
  );

  const initiatorMembers = await api(INITIATOR, 'POST', `/api/committees/${committee.id}/messages`, {
    chat: 'members',
    body: 'Лишнее сообщение',
  });
  const initiatorGeneral = await api(INITIATOR, 'POST', `/api/committees/${committee.id}/messages`, {
    chat: 'general',
    body: 'Прошу учесть условия',
  });
  check(
    initiatorMembers.status === 403 && initiatorGeneral.status === 201,
    'Инициатор пишет только в общий чат',
    `${initiatorMembers.status}/${initiatorGeneral.status}`,
  );

  const outsiderMembers = await api(OUTSIDER, 'POST', `/api/committees/${committee.id}/messages`, {
    chat: 'members',
    body: 'Лишнее сообщение',
  });
  const outsiderGeneral = await api(OUTSIDER, 'POST', `/api/committees/${committee.id}/messages`, {
    chat: 'general',
    body: 'Лишнее сообщение',
  });
  check(
    outsiderMembers.status === 403 && outsiderGeneral.status === 403,
    'Посторонний в чаты не пишет',
    `${outsiderMembers.status}/${outsiderGeneral.status}`,
  );

  const emptyMessage = await api(VOTER_1, 'POST', `/api/committees/${committee.id}/messages`, {
    chat: 'general',
    body: '   ',
  });
  const unknownChat = await api(VOTER_1, 'POST', `/api/committees/${committee.id}/messages`, {
    chat: 'unknown',
    body: 'Текст',
  });
  check(
    emptyMessage.status === 422 &&
      Boolean(emptyMessage.payload?.error?.fieldErrors?.body) &&
      unknownChat.status === 422 &&
      Boolean(unknownChat.payload?.error?.fieldErrors?.chat),
    'Пустое сообщение и неизвестный чат отклонены',
    `${emptyMessage.status}/${unknownChat.status}`,
  );

  // --- Итог: один отказ при остальных одобрениях ----------------------------
  const voteReject = await api(VOTER_1, 'POST', `/api/committees/${committee.id}/vote`, {
    decision: 'rejected',
  });
  const voteApprove1 = await api(VOTER_2, 'POST', `/api/committees/${committee.id}/vote`, {
    decision: 'approved',
  });
  const voteApprove2 = await api(VOTER_3, 'POST', `/api/committees/${committee.id}/vote`, {
    decision: 'approved',
  });
  check(
    [voteReject, voteApprove1, voteApprove2].every(
      (item) => item.status === 200 && item.payload?.status === 'pending',
    ),
    'Пока проголосовали не все, итог — «На рассмотрении»',
    `${voteReject.payload?.status}/${voteApprove1.payload?.status}/${voteApprove2.payload?.status}`,
  );
  const pendingCard = await api(ADMIN, 'GET', `/api/committees/${committee.id}`);
  check(
    (pendingCard.payload?.votes ?? []).length === 3 &&
      (pendingCard.payload?.voters ?? []).filter((voter) => voter.has_voted).length === 3 &&
      (pendingCard.payload?.voters ?? []).filter((voter) => !voter.has_voted).length === 1,
    'В карточке видны проголосовавшие и ожидающие',
    `голосов ${(pendingCard.payload?.votes ?? []).length}`,
  );
  check(
    (pendingCard.payload?.votes ?? []).some(
      (vote) => vote.decision === 'rejected' && vote.decision_label === 'Отказано' && vote.full_name !== '',
    ),
    'Голос сохраняет участника, решение и время',
    `${(pendingCard.payload?.votes ?? [])[0]?.full_name} ${(pendingCard.payload?.votes ?? [])[0]?.created_at}`,
  );

  const voteApprove3 = await api(VOTER_4, 'POST', `/api/committees/${committee.id}/vote`, {
    decision: 'approved',
  });
  check(
    voteApprove3.payload?.status === 'approved' &&
      voteApprove3.payload?.status_label === 'Одобрено',
    'Один отказ при остальных одобрениях: итог «Одобрено»',
    `${voteApprove3.payload?.status}`,
  );

  const approvedDeal = await api(ADMIN, 'GET', `/api/deals/${deal.payload.id}`);
  check(
    approvedDeal.payload?.status === 'auto-3',
    'Одобренная сделка переходит на «Подготовку документов»',
    `статус ${approvedDeal.payload?.status}`,
  );

  const afterDecisionVote = await api(VOTER_1, 'POST', `/api/committees/${committee.id}/vote`, {
    decision: 'approved',
  });
  const afterDecisionMessage = await api(VOTER_1, 'POST', `/api/committees/${committee.id}/messages`, {
    chat: 'general',
    body: 'Сообщение после итога',
  });
  check(
    afterDecisionVote.status === 409 && afterDecisionMessage.status === 409,
    'После принятого итога голоса и сообщения запрещены',
    `${afterDecisionVote.status}/${afterDecisionMessage.status}`,
  );

  const notice = await api(INITIATOR, 'GET', '/api/notifications?filter=all&limit=20&offset=0');
  const committeeNotice = (notice.payload?.items ?? []).find((item) => item.type === 'committee');
  check(
    Boolean(committeeNotice) &&
      committeeNotice.link === `/committees?open=${committee.id}` &&
      committeeNotice.title.includes('Одобрено') &&
      (committeeNotice.body ?? '').includes('Комитет - Лизинг станка'),
    'Инициатору приходит уведомление о результате со ссылкой на карточку',
    `${committeeNotice?.title} / ${committeeNotice?.link}`,
  );

  /** Возврат сделки на этап «Комитет»: создаётся новая запись комитета. */
  const reopenCommittee = async () => {
    await api(ADMIN, 'PATCH', `/api/deals/${deal.payload.id}`, { ...dealBase, status: 'auto-2' });
    await api(ADMIN, 'PATCH', `/api/deals/${deal.payload.id}`, {
      ...dealBase,
      status: 'auto-komitet',
    });
    const page = await api(ADMIN, 'GET', '/api/committees');
    return { items: page.payload?.items ?? [], current: (page.payload?.items ?? [])[0] };
  };

  // --- Итог с дополнительными условиями -------------------------------------
  const second = await reopenCommittee();
  check(
    second.items.length === 2 &&
      second.current.id !== committee.id &&
      second.current.status === 'pending',
    'Повторный переход на этап создаёт новую запись комитета',
    `комитетов ${second.items.length}`,
  );

  await api(VOTER_1, 'POST', `/api/committees/${second.current.id}/vote`, { decision: 'rejected' });
  await api(VOTER_2, 'POST', `/api/committees/${second.current.id}/vote`, {
    decision: 'approved_with_conditions',
    conditions: ['advance'],
  });
  await api(VOTER_3, 'POST', `/api/committees/${second.current.id}/vote`, { decision: 'approved' });

  const noConditions = await api(VOTER_4, 'POST', `/api/committees/${second.current.id}/vote`, {
    decision: 'approved_with_conditions',
    conditions: [],
  });
  check(
    noConditions.status === 422 && Boolean(noConditions.payload?.error?.fieldErrors?.conditions),
    'Решение «с доп. условиями» без условий не сохраняется',
    `${noConditions.status} ${JSON.stringify(noConditions.payload?.error?.fieldErrors)}`,
  );

  const withConditions = await api(VOTER_4, 'POST', `/api/committees/${second.current.id}/vote`, {
    decision: 'approved_with_conditions',
    conditions: ['pdk', 'guarantor'],
  });
  check(
    withConditions.payload?.status === 'approved_with_conditions' &&
      JSON.stringify(withConditions.payload?.result_conditions) ===
        JSON.stringify(['advance', 'pdk', 'guarantor']),
    'Итог «Одобрено с доп. условиями» объединяет условия всех голосов',
    `${withConditions.payload?.status} ${JSON.stringify(withConditions.payload?.result_conditions)}`,
  );
  const conditionsDeal = await api(ADMIN, 'GET', `/api/deals/${deal.payload.id}`);
  check(
    conditionsDeal.payload?.status === 'auto-3',
    'Сделка с условиями переходит на «Подготовку документов»',
    `статус ${conditionsDeal.payload?.status}`,
  );

  // --- Два отказа: итог фиксируется сразу -----------------------------------
  const third = await reopenCommittee();
  const firstReject = await api(VOTER_1, 'POST', `/api/committees/${third.current.id}/vote`, {
    decision: 'rejected',
  });
  const secondReject = await api(VOTER_2, 'POST', `/api/committees/${third.current.id}/vote`, {
    decision: 'rejected',
  });
  check(
    firstReject.payload?.status === 'pending' && secondReject.payload?.status === 'rejected',
    'Два отказа фиксируют итог, не дожидаясь остальных голосов',
    `${firstReject.payload?.status}/${secondReject.payload?.status}`,
  );
  const rejectedDeal = await api(ADMIN, 'GET', `/api/deals/${deal.payload.id}`);
  check(
    rejectedDeal.payload?.status === 'auto-5-loss' &&
      rejectedDeal.payload?.loss_reason_value === 'Комитет',
    'Отказ переводит сделку в «Проиграна» с причиной «Комитет»',
    `${rejectedDeal.payload?.status} / ${rejectedDeal.payload?.loss_reason_value}`,
  );

  // --- Единственный участник: его отказ становится итогом -------------------
  const currentMembers = await api(ADMIN, 'GET', '/api/committee/members');
  for (const member of currentMembers.payload?.items ?? []) {
    if (member.user_id !== minichId) {
      await api(ADMIN, 'DELETE', `/api/committee/members/${member.id}`);
    }
  }
  const fourth = await reopenCommittee();
  const singleCard = await api(ADMIN, 'GET', `/api/committees/${fourth.current.id}`);
  const singleVote = await api(VOTER_1, 'POST', `/api/committees/${fourth.current.id}/vote`, {
    decision: 'rejected',
  });
  check(
    (singleCard.payload?.voters ?? []).length === 1 && singleVote.payload?.status === 'rejected',
    'Отказ единственного участника — итог «Отказано»',
    `участников ${(singleCard.payload?.voters ?? []).length}, итог ${singleVote.payload?.status}`,
  );
  check(
    (singleVote.payload?.votes ?? []).length === 1 &&
      (singleVote.payload?.voters ?? [])[0]?.has_voted === true,
    'Голос единственного участника виден в карточке',
  );

  const journalActions = (singleVote.payload?.history ?? []).map((entry) => entry.action);
  check(
    journalActions.includes('create') &&
      journalActions.includes('vote') &&
      journalActions.includes('result') &&
      journalActions.includes('deal_status'),
    'Журнал комитета: создание, голоса, итог и смена статуса сделки',
    journalActions.join('/'),
  );

  // --- Замены участников ----------------------------------------------------
  const membersWithSubstitutions = await api(ADMIN, 'GET', '/api/committee/members');
  check(
    Array.isArray(membersWithSubstitutions.payload?.substitutions),
    'Список участников отдаёт замены',
    `${(membersWithSubstitutions.payload?.substitutions ?? []).length} записей`,
  );

  await api(ADMIN, 'POST', '/api/committee/members', { user_id: dikanId });
  const fifth = await reopenCommittee();
  const fifthId = fifth.current.id;
  check(
    (await api(ADMIN, 'GET', `/api/committees/${fifthId}`)).payload.voters.length === 2,
    'Комитет собран из двух участников',
  );

  const substitution = await api(ADMIN, 'POST', '/api/committee/substitutions', {
    replaced_user_id: dikanId,
    substitute_user_id: nikitinId,
    starts_at: iso(-hours(1)),
    ends_at: iso(hours(1)),
  });
  check(
    substitution.status === 201 && substitution.payload?.is_active === true,
    'Замена участника создана',
    `${substitution.status} активна ${substitution.payload?.is_active}`,
  );

  const notMember = await api(ADMIN, 'POST', '/api/committee/substitutions', {
    replaced_user_id: 'usr-check-committee-outsider',
    substitute_user_id: nikitinId,
  });
  const sameUser = await api(ADMIN, 'POST', '/api/committee/substitutions', {
    replaced_user_id: dikanId,
    substitute_user_id: dikanId,
  });
  const overlap = await api(ADMIN, 'POST', '/api/committee/substitutions', {
    replaced_user_id: dikanId,
    substitute_user_id: nazarovId,
  });
  check(
    notMember.status === 422 &&
      Boolean(notMember.payload?.error?.fieldErrors?.replaced_user_id) &&
      sameUser.status === 422 &&
      Boolean(sameUser.payload?.error?.fieldErrors?.substitute_user_id) &&
      overlap.status === 422 &&
      Boolean(overlap.payload?.error?.fieldErrors?.starts_at),
    'Замена проверяет участника, заменяющего и пересечение сроков',
    `${notMember.status}/${sameUser.status}/${overlap.status}`,
  );

  const substitutedCard = await api(ADMIN, 'GET', `/api/committees/${fifthId}`);
  const seat = (substitutedCard.payload?.voters ?? []).find(
    (voter) => voter.original_user_id === dikanId,
  );
  check(
    seat?.user_id === nikitinId && seat?.substituted === true,
    'В карточке комитета голосует замещающий',
    `${seat?.full_name} вместо ${seat?.original_full_name}`,
  );

  const substituteVote = await api(VOTER_2, 'POST', `/api/committees/${fifthId}/vote`, {
    decision: 'approved',
  });
  const replacedVote = await api(VOTER_4, 'POST', `/api/committees/${fifthId}/vote`, {
    decision: 'approved',
  });
  check(
    substituteVote.status === 200 && replacedVote.status === 403,
    'Голосует замещающий, заменяемый голосовать не может',
    `${substituteVote.status}/${replacedVote.status}`,
  );

  const shortened = await api(
    ADMIN,
    'PATCH',
    `/api/committee/substitutions/${substitution.payload.id}`,
    {
      substitute_user_id: nikitinId,
      starts_at: iso(-hours(3)),
      ends_at: iso(-hours(2)),
    },
  );
  const afterShorten = await api(ADMIN, 'GET', `/api/committees/${fifthId}`);
  const seatAfter = (afterShorten.payload?.voters ?? []).find(
    (voter) => voter.original_user_id === dikanId,
  );
  check(
    shortened.status === 200 &&
      seatAfter?.substituted === false &&
      seatAfter?.user_id === dikanId &&
      seatAfter?.has_voted === true,
    'После окончания срока подмена исчезает, голос места сохраняется',
    `${seatAfter?.full_name}, проголосовал ${seatAfter?.has_voted}`,
  );

  await api(ADMIN, 'POST', '/api/committee/substitutions', {
    replaced_user_id: dikanId,
    substitute_user_id: nazarovId,
    starts_at: iso(-hours(5)),
    ends_at: iso(-hours(4)),
  });
  const logAfterAuto = await api(ADMIN, 'GET', '/api/committee/log');
  const autoEntry = (logAfterAuto.payload?.items ?? []).find(
    (item) => item.action === 'substitution_end',
  );
  check(
    Boolean(autoEntry) && autoEntry.user_full_name === 'Система',
    'Журнал: окончание срока отмечено автоматически',
    `${autoEntry?.description}`,
  );

  const planned = await api(ADMIN, 'POST', '/api/committee/substitutions', {
    replaced_user_id: dikanId,
    substitute_user_id: nazarovId,
    starts_at: iso(hours(2)),
    ends_at: iso(hours(3)),
  });
  const cancelled = await api(
    ADMIN,
    'DELETE',
    `/api/committee/substitutions/${planned.payload.id}`,
  );
  const logAfterCancel = await api(ADMIN, 'GET', '/api/committee/log');
  const actions = (logAfterCancel.payload?.items ?? []).map((item) => item.action);
  check(
    cancelled.status === 200 &&
      actions.includes('member_add') &&
      actions.includes('substitution_create') &&
      actions.includes('substitution_manual_end') &&
      actions.includes('substitution_cancel'),
    'Журнал справочника: участники, замены, ручное завершение и отмена',
    actions.slice(0, 6).join('/'),
  );

  // --- Отборы списка комитетов ---------------------------------------------
  const today = new Date().toISOString().slice(0, 10);
  const byStatus = await api(ADMIN, 'GET', '/api/committees?status=rejected');
  const byInitiator = await api(ADMIN, 'GET', `/api/committees?initiator=${morozovId}`);
  const byOtherInitiator = await api(
    ADMIN,
    'GET',
    '/api/committees?initiator=usr-check-committee-outsider',
  );
  const byDate = await api(ADMIN, 'GET', `/api/committees?dateFrom=${today}&dateTo=${today}`);
  const bySearch = await api(ADMIN, 'GET', '/api/committees?search=Комитетов');
  check(
    (byStatus.payload?.items ?? []).length === 2 &&
      (byStatus.payload?.items ?? []).every((item) => item.status === 'rejected'),
    'Отбор по статусу комитета',
    `элементов ${(byStatus.payload?.items ?? []).length}`,
  );
  check(
    (byInitiator.payload?.items ?? []).length === 5 &&
      (byOtherInitiator.payload?.items ?? []).length === 0,
    'Отбор по инициатору',
    `${(byInitiator.payload?.items ?? []).length}/${(byOtherInitiator.payload?.items ?? []).length}`,
  );
  check(
    (byDate.payload?.items ?? []).length === 5,
    'Отбор по дате создания',
    `элементов ${(byDate.payload?.items ?? []).length}`,
  );
  check(
    (bySearch.payload?.items ?? []).length === 5,
    'Поиск по клиенту в списке комитетов',
    `элементов ${(bySearch.payload?.items ?? []).length}`,
  );
} catch (error) {
  // Сценарий прерывается, но отчёт печатается: видно, на каком шаге сбой.
  failed += 1;
  results.push({ ok: false, title: 'Сценарий прерван', detail: String(error?.stack ?? error) });
} finally {
  await app.close().catch(() => {});
}

for (const { ok, title, detail } of results) {
  console.log(`${ok ? 'ок  ' : 'ОШИБКА'} ${title}${detail ? ` — ${detail}` : ''}`);
}

console.log(
  failed === 0
    ? `\nВсе проверки комитета пройдены (${results.length}).`
    : `\nОшибок: ${failed} из ${results.length}`,
);

for (const suffix of ['', '-wal', '-shm']) {
  rmSync(`${DB_FILE}${suffix}`, { force: true });
}

process.exitCode = failed === 0 ? 0 : 1;






