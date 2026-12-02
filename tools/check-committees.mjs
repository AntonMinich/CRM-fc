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
    // Предмет лизинга: с этапа КП поля обязательны.
    lease_item_mark_id: 'veh-mark-byd',
    lease_item_model_id: 'veh-model-byd-song-plus',
    lease_item_year: 2020,
    lease_item_mileage: 30000,
  };

  /** Причина проигрыша «Комитет»: нужна для ручного перевода в «Проиграна». */
  const lossReasonId = withDb(
    (db) =>
      db
        .prepare(
          `SELECT v.id FROM dictionary_values v
             JOIN dictionaries d ON d.id = v.dictionary_id
            WHERE d.code = 'loss_reasons' AND v.value = 'Комитет'`,
        )
        .get()?.id ?? null,
  );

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
      // Инициатор комитета — тот, кто запустил комитет (вошедший пользователь).
      committee?.initiator_user_id === minichId &&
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
      snapshot.initiator?.user_id === minichId &&
      snapshot.deal?.manager_user_id === morozovId,
    'В снимке комитета — данные клиента и действующий график',
    `график № ${snapshot.schedule?.number}, клиент ${snapshot.client?.full_name}`,
  );
  check(
    snapshot.lease_item?.mark_name === 'BYD' &&
      snapshot.lease_item?.model_name === 'Song Plus' &&
      snapshot.lease_item?.year === 2020 &&
      snapshot.lease_item?.mileage === 30000,
    'В снимке комитета — предмет лизинга сделки',
    JSON.stringify(snapshot.lease_item),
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
  const managerCard = await api(INITIATOR, 'GET', `/api/committees/${committee.id}`);
  check(
    card.payload?.access?.can_vote === true &&
      card.payload?.access?.can_view_members_chat === true &&
      // Посторонний и ответственный за сделку (не участники) карточку не видят.
      outsiderCard.status === 403 &&
      managerCard.status === 403,
    'Доступ к комитету открыт только его участникам',
    `${card.payload?.access?.can_vote}/${outsiderCard.status}/${managerCard.status}`,
  );

  const outsiderList = await api(OUTSIDER, 'GET', '/api/committees');
  const managerList = await api(INITIATOR, 'GET', '/api/committees');
  check(
    (outsiderList.payload?.items ?? []).length === 0 &&
      (managerList.payload?.items ?? []).length === 0,
    'В списке комитетов видны только свои комитеты',
    `${(outsiderList.payload?.items ?? []).length}/${(managerList.payload?.items ?? []).length}`,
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
    initiatorMembers.status === 403 && initiatorGeneral.status === 403,
    'Посторонний в чаты не пишет',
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
  // До голоса напоминание «примите решение» у участника ещё не прочитано.
  const createdNoticeKey = `committee-created:${committee.id}:${minichId}`;
  const noticeBeforeVote = withDb((db) =>
    db.prepare('SELECT read_at FROM notifications WHERE source_key = ?').get(createdNoticeKey),
  );
  check(
    Boolean(noticeBeforeVote) && noticeBeforeVote.read_at === null,
    'До голоса напоминание «Комитет создан: примите решение» не прочитано',
    `${noticeBeforeVote?.read_at}`,
  );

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

  // После голоса напоминание «примите решение» становится прочитанным: решать
  // больше нечего, даже если участник не открывал колокольчик.
  const noticeAfterVote = withDb((db) =>
    db.prepare('SELECT read_at FROM notifications WHERE source_key = ?').get(createdNoticeKey),
  );
  check(
    Boolean(noticeAfterVote) && noticeAfterVote.read_at !== null,
    'Напоминание «Комитет создан: примите решение» прочитано после голоса участника',
    `${noticeAfterVote?.read_at}`,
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

  // Задача участника закрывается автоматически после его голоса.
  const votedTasks = await api(ADMIN, 'GET', `/api/tasks?responsible=${minichId}`);
  const votedTask = (votedTasks.payload?.items ?? []).find(
    (task) => task.committee_id === committee.id,
  );
  const waitingTasks = await api(ADMIN, 'GET', `/api/tasks?responsible=${dikanId}`);
  const waitingTask = (waitingTasks.payload?.items ?? []).find(
    (task) => task.committee_id === committee.id,
  );
  check(
    votedTask?.status === 'done' && waitingTask?.status === 'open',
    'Задача участника закрывается после его голоса',
    `${votedTask?.status}/${waitingTask?.status}`,
  );

  // Задача комитета живёт 15 минут: предупреждение о скором сроке приходит
  // за 5 минут до конца, а не сразу после создания записи.
  const soonKey = `task-soon:${waitingTask?.id}`;
  const soonCount = () =>
    withDb(
      (db) =>
        db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE source_key = ?').get(soonKey)
          ?.n ?? 0,
    );
  await api(VOTER_4, 'GET', '/api/interactions/reminders');
  const soonEarly = soonCount();
  withDb((db) => {
    db.prepare('UPDATE tasks SET due_at = ? WHERE id = ?').run(
      new Date(Date.now() + 4 * 60 * 1000).toISOString(),
      waitingTask?.id,
    );
  });
  await api(VOTER_4, 'GET', '/api/interactions/reminders');
  const soonLate = soonCount();
  check(
    soonEarly === 0 && soonLate > 0,
    'Задача комитета: предупреждение о сроке приходит за 5 минут до конца',
    `${soonEarly}/${soonLate}`,
  );

  // Уведомление о сроке задачи: после голосования задача закрывается,
  // поэтому предупреждение о сроке становится прочитанным автоматически.
  const waitingTaskNoticeKey = `task-soon:${waitingTask?.id}`;
  withDb((db) => {
    db.prepare(
      `INSERT OR IGNORE INTO notifications (id, user_id, type, title, created_at, read_at, source_key)
       VALUES (?, ?, 'task', 'Срок задачи скоро истекает', ?, NULL, ?)`,
    ).run('notif-check-task-soon', dikanId, new Date().toISOString(), waitingTaskNoticeKey);
  });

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

  // Решение комитета пишется в историю сделки от имени «Комитет», а не проголосовавшего.
  const approvedHistory = await api(ADMIN, 'GET', `/api/deals/${deal.payload.id}/history`);
  const committeeEntry = (approvedHistory.payload?.items ?? []).find(
    (item) => item.action === 'committee_decision',
  );
  check(
    Boolean(committeeEntry) &&
      committeeEntry.user_full_name === 'Комитет' &&
      committeeEntry.description.includes('Комитет принял решение: Одобрено') &&
      committeeEntry.description.includes('Статус изменён: Комитет → Подготовка документов'),
    'Решение комитета пишется в историю сделки от имени «Комитет»',
    `${committeeEntry?.user_full_name} / ${committeeEntry?.description}`,
  );

  // Решение комитета не сбрасывает предмет лизинга.
  check(
    approvedDeal.payload?.lease_item_mark_id === 'veh-mark-byd' &&
      approvedDeal.payload?.lease_item_model_id === 'veh-model-byd-song-plus' &&
      approvedDeal.payload?.lease_item_year === 2020 &&
      approvedDeal.payload?.lease_item_mileage === 30000,
    'Решение комитета не сбрасывает предмет лизинга',
    `${approvedDeal.payload?.lease_item_mark_id}/${approvedDeal.payload?.lease_item_model_id}`,
  );

  // Вкладка «Комитет» карточки сделки: комитеты сделки с голосами.
  const dealCommittees = await api(ADMIN, 'GET', `/api/deals/${deal.payload.id}/committees`);
  const firstDealCommittee = (dealCommittees.payload?.items ?? [])[0];
  check(
    dealCommittees.status === 200 &&
      firstDealCommittee?.id === committee.id &&
      (firstDealCommittee?.voters ?? []).length === 4 &&
      (firstDealCommittee?.voters ?? []).every((voter) => voter.has_voted === true),
    'Вкладка «Комитет» отдаёт список комитетов сделки с голосами',
    `${(dealCommittees.payload?.items ?? []).length} комитетов, ${(firstDealCommittee?.voters ?? []).length} голосующих`,
  );

  // После принятого итога закрываются все задачи комитета.
  const closedTasks = await api(ADMIN, 'GET', `/api/tasks?responsible=${dikanId}`);
  const closedTask = (closedTasks.payload?.items ?? []).find(
    (task) => task.committee_id === committee.id,
  );
  check(
    closedTask?.status === 'done',
    'Задачи комитета закрываются после принятого итога',
    `статус ${closedTask?.status}`,
  );

  const taskNotice = withDb((db) =>
    db.prepare('SELECT read_at FROM notifications WHERE source_key = ?').get(waitingTaskNoticeKey),
  );
  check(
    Boolean(taskNotice) && taskNotice.read_at !== null,
    'Уведомление о сроке закрытой задачи считается прочитанным',
    `${taskNotice?.read_at}`,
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

  const notice = await api(ADMIN, 'GET', '/api/notifications?filter=all&limit=20&offset=0');
  const committeeNotice = (notice.payload?.items ?? []).find((item) => item.type === 'committee');
  check(
    Boolean(committeeNotice) &&
      committeeNotice.link === `/committees?open=${committee.id}` &&
      committeeNotice.title.includes('Одобрено') &&
      (committeeNotice.body ?? '').includes('Комитет - Лизинг станка'),
    'Инициатору приходит уведомление о результате со ссылкой на карточку',
    `${committeeNotice?.title} / ${committeeNotice?.link}`,
  );

  // Результат рассмотрения получают инициатор комитета и лица, принимающие решение.
  const resultRecipients = withDb((db) =>
    db
      .prepare('SELECT user_id FROM notifications WHERE title = ? AND created_at >= ?')
      .all('Комитет: Одобрено', committee.created_at),
  );
  check(
    [minichId, nikitinId, nazarovId, dikanId].every((id) =>
      resultRecipients.some((item) => item.user_id === id),
    ),
    'Результат рассмотрения получают инициатор и лица, принимающие решение',
    `${resultRecipients.length} получателей`,
  );

  /**
   * Возврат сделки на этап «Комитет»: создаётся новая запись комитета. Пока
   * комитет на рассмотрении, сделка доступна только для просмотра, поэтому
   * сначала уводим её в «Проиграна» (этот переход разрешён), затем — на
   * «Коммерческое предложение» и «Комитет».
   */
  const reopenCommittee = async () => {
    await api(ADMIN, 'PATCH', `/api/deals/${deal.payload.id}`, {
      ...dealBase,
      status: 'auto-5-loss',
      loss_reason_value_id: lossReasonId,
    });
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

  // Прежний комитет сохраняется и виден на вкладке «Комитет» карточки сделки.
  const afterReopenCommittees = await api(ADMIN, 'GET', `/api/deals/${deal.payload.id}/committees`);
  check(
    (afterReopenCommittees.payload?.items ?? []).length === 2 &&
      (afterReopenCommittees.payload?.items ?? []).some((item) => item.id === committee.id),
    'При возврате на «Комитет» прежний комитет сохраняется',
    `${(afterReopenCommittees.payload?.items ?? []).length} комитетов`,
  );

  // Пока новый комитет не принял решение, переход дальше отклоняется.
  const blockedMove = await api(ADMIN, 'PATCH', `/api/deals/${deal.payload.id}`, {
    ...dealBase,
    status: 'auto-3',
  });
  check(
    blockedMove.status === 409 &&
      /Комитет ещё не принял решение/.test(blockedMove.payload?.error?.message ?? ''),
    'Пока комитет не принял решение, переход на «Подготовку документов» отклонён',
    `${blockedMove.status} ${blockedMove.payload?.error?.message}`,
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

  // --- Два отказа: итог принимается только после голосов всех ----------------
  const third = await reopenCommittee();
  const firstReject = await api(VOTER_1, 'POST', `/api/committees/${third.current.id}/vote`, {
    decision: 'rejected',
  });
  const secondReject = await api(VOTER_2, 'POST', `/api/committees/${third.current.id}/vote`, {
    decision: 'rejected',
  });
  check(
    firstReject.payload?.status === 'pending' && secondReject.payload?.status === 'pending',
    'Два отказа не фиксируют итог, пока голосуют не все',
    `${firstReject.payload?.status}/${secondReject.payload?.status}`,
  );
  // Напоминание «примите решение» снимается только у проголосовавших.
  const decidedNotices = withDb((db) =>
    db
      .prepare('SELECT user_id, read_at FROM notifications WHERE source_key LIKE ?')
      .all(`committee-created:${third.current.id}:%`),
  );
  const votedVoters = new Set([minichId, nikitinId]);
  check(
    decidedNotices.length === 4 &&
      decidedNotices
        .filter((item) => votedVoters.has(item.user_id))
        .every((item) => item.read_at !== null) &&
      decidedNotices
        .filter((item) => !votedVoters.has(item.user_id))
        .every((item) => item.read_at === null),
    'Напоминание снимается только у проголосовавших, остальным остаётся',
    decidedNotices
      .map((item) => `${item.user_id}:${item.read_at ? 'read' : 'unread'}`)
      .join(', '),
  );
  // Оставшиеся участники голосуют: итог фиксируется, только когда голосуют все.
  const thirdVote = await api(VOTER_3, 'POST', `/api/committees/${third.current.id}/vote`, {
    decision: 'approved',
  });
  check(
    thirdVote.status === 200 && thirdVote.payload?.status === 'pending',
    'Пока проголосовали не все, итог не фиксируется',
    `${thirdVote.payload?.status}`,
  );
  const fourthVote = await api(VOTER_4, 'POST', `/api/committees/${third.current.id}/vote`, {
    decision: 'approved',
  });
  check(
    fourthVote.status === 200 && fourthVote.payload?.status === 'rejected',
    'После голосов всех участников два отказа дают итог «Отказано»',
    `${fourthVote.payload?.status}`,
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

  // Замещающему ставится задача с прежним сроком и приходит уведомление.
  const seatTask = withDb((db) =>
    db
      .prepare('SELECT due_at FROM tasks WHERE committee_id = ? AND responsible_user_id = ?')
      .get(fifthId, dikanId),
  );
  const substituteTask = withDb((db) =>
    db
      .prepare('SELECT due_at FROM tasks WHERE committee_id = ? AND responsible_user_id = ?')
      .get(fifthId, nikitinId),
  );
  const substituteNotice = withDb((db) =>
    db
      .prepare(
        "SELECT 1 AS found FROM notifications WHERE title = 'Комитет: вы замещаете участника' AND user_id = ?",
      )
      .get(nikitinId),
  );
  check(
    Boolean(seatTask) && Boolean(substituteTask) && seatTask.due_at === substituteTask.due_at,
    'Замещающему создаётся задача с прежним сроком',
    `${substituteTask?.due_at}`,
  );
  check(Boolean(substituteNotice), 'Замещающему приходит уведомление о замене');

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

  // --- Инициатор комитета: доступ без чата участников ------------------------
  // Состав меняется: комитет запускает вошедший пользователь, которого нет
  // в списке участников, — он инициатор комитета.
  const membersBeforeInitiator = await api(ADMIN, 'GET', '/api/committee/members');
  for (const member of membersBeforeInitiator.payload?.items ?? []) {
    await api(ADMIN, 'DELETE', `/api/committee/members/${member.id}`);
  }
  await api(ADMIN, 'POST', '/api/committee/members', { user_id: nikitinId });
  await api(ADMIN, 'POST', '/api/committee/members', { user_id: nazarovId });
  const initiatorCommittee = await reopenCommittee();
  const initiatorId = initiatorCommittee.current.id;

  const initiatorCard = await api(ADMIN, 'GET', `/api/committees/${initiatorId}`);
  check(
    initiatorCard.payload?.access?.is_initiator === true &&
      initiatorCard.payload?.access?.can_view === true &&
      initiatorCard.payload?.access?.can_view_members_chat === false &&
      (initiatorCard.payload?.messages?.members ?? []).length === 0,
    'Инициатор комитета не видит чат участников',
    `чат участников: ${initiatorCard.payload?.access?.can_view_members_chat}`,
  );

  const initiatorMembersChat = await api(ADMIN, 'POST', `/api/committees/${initiatorId}/messages`, {
    chat: 'members',
    body: 'Лишнее сообщение',
  });
  const initiatorGeneralChat = await api(ADMIN, 'POST', `/api/committees/${initiatorId}/messages`, {
    chat: 'general',
    body: 'Прошу принять решение',
  });
  check(
    initiatorMembersChat.status === 403 && initiatorGeneralChat.status === 201,
    'Инициатор пишет только в общий чат',
    `${initiatorMembersChat.status}/${initiatorGeneralChat.status}`,
  );

  const voterCard = await api(VOTER_2, 'GET', `/api/committees/${initiatorId}`);
  check(
    voterCard.payload?.access?.can_view_members_chat === true &&
      voterCard.payload?.access?.can_vote === true,
    'Участник видит чат участников и может голосовать',
  );

  // --- Непросмотренные сообщения ---------------------------------------------
  const memberMessage = await api(VOTER_2, 'POST', `/api/committees/${initiatorId}/messages`, {
    chat: 'members',
    body: 'Голосую за',
  });
  const beforeRead = await api(VOTER_3, 'GET', `/api/committees/${initiatorId}`);
  const authorCard = await api(VOTER_2, 'GET', `/api/committees/${initiatorId}`);
  check(
    beforeRead.payload?.unread?.members === 1 &&
      beforeRead.payload?.unread?.general === 1 &&
      authorCard.payload?.unread?.members === 0,
    'Новые сообщения считаются у каждого пользователя',
    `${beforeRead.payload?.unread?.members}/${beforeRead.payload?.unread?.general}/${authorCard.payload?.unread?.members}`,
  );

  // Прочитанным считается только то, что попало в зону отображения: клиент
  // присылает показанные сообщения, остальные остаются непрочитанными.
  const generalMessages = beforeRead.payload?.messages?.general ?? [];
  const generalId = generalMessages[generalMessages.length - 1]?.id;
  check(
    (beforeRead.payload?.unread_message_ids?.general ?? []).length === 1 &&
      beforeRead.payload?.unread_message_ids?.general?.[0] === generalId &&
      (beforeRead.payload?.unread_message_ids?.members ?? []).length === 1,
    'Карточка отдаёт первое непрочитанное сообщение',
    `общий: ${(beforeRead.payload?.unread_message_ids?.general ?? []).length}, участников: ${(beforeRead.payload?.unread_message_ids?.members ?? []).length}`,
  );
  const partialRead = await api(VOTER_3, 'POST', `/api/committees/${initiatorId}/messages/read`, {
    chat: 'general',
    message_ids: [generalId],
  });
  const afterRead = await api(VOTER_3, 'GET', `/api/committees/${initiatorId}`);
  const otherCard = await api(VOTER_2, 'GET', `/api/committees/${initiatorId}`);
  check(
    partialRead.payload?.unread === 0 &&
      afterRead.payload?.unread?.general === 0 &&
      otherCard.payload?.unread?.general === 1,
    'Отметка показанного сообщения не влияет на других',
    `${afterRead.payload?.unread?.general}/${otherCard.payload?.unread?.general}`,
  );
  check(
    afterRead.payload?.unread?.members === 1,
    'Непоказанные сообщения остаются непрочитанными',
    `чат участников: ${afterRead.payload?.unread?.members}`,
  );

  const listBeforeRead = await api(VOTER_3, 'GET', '/api/committees');
  const rowBeforeRead = (listBeforeRead.payload?.items ?? []).find((item) => item.id === initiatorId);
  await api(VOTER_3, 'POST', `/api/committees/${initiatorId}/messages/read`, {
    chat: 'members',
    message_ids: [memberMessage.payload.id],
  });
  const listAfterRead = await api(VOTER_3, 'GET', '/api/committees');
  const rowAfterRead = (listAfterRead.payload?.items ?? []).find((item) => item.id === initiatorId);
  check(
    rowBeforeRead?.unread_messages === 1 && rowAfterRead?.unread_messages === 0,
    'Отметка о непросмотренных сообщениях в таблице комитетов',
    `${rowBeforeRead?.unread_messages} → ${rowAfterRead?.unread_messages}`,
  );

  // Инициатор не видит чат участников, поэтому его счётчик в списке считается
  // только по общему чату: иначе отметка никогда не сбрасывается — открыв
  // карточку, он эти сообщения не видит.
  const listInitiator = await api(ADMIN, 'GET', '/api/committees');
  const rowInitiator = (listInitiator.payload?.items ?? []).find((item) => item.id === initiatorId);
  const initiatorCardAfter = await api(ADMIN, 'GET', `/api/committees/${initiatorId}`);
  const membersUnreadRaw = withDb(
    (db) =>
      db
        .prepare(
          `SELECT COUNT(*) AS n
             FROM committee_messages m
            WHERE m.committee_id = ? AND m.chat = 'members' AND m.user_id <> ?
              AND NOT EXISTS (
                    SELECT 1 FROM committee_message_reads r
                     WHERE r.message_id = m.id AND r.user_id = ?
                  )`,
        )
        .get(initiatorId, minichId, minichId)?.n ?? 0,
  );
  check(
    (initiatorCardAfter.payload?.messages?.members ?? []).length === 0 &&
      membersUnreadRaw > 0 &&
      rowInitiator?.unread_messages === (initiatorCardAfter.payload?.unread?.general ?? 0),
    'Счётчик инициатора в списке не учитывает невидимый чат участников',
    `непрочитанных участников: ${membersUnreadRaw}, в списке: ${rowInitiator?.unread_messages}`,
  );

  // --- Уведомления: у каждого пользователя свои ------------------------------
  const noticesPerUser = withDb((db) =>
    Object.fromEntries(
      db
        .prepare('SELECT user_id, COUNT(*) AS n FROM notifications GROUP BY user_id')
        .all()
        .map((row) => [row.user_id, row.n]),
    ),
  );
  const nazarovNotices = await api(VOTER_3, 'GET', '/api/notifications?filter=all&limit=50&offset=0');
  check(
    (nazarovNotices.payload?.total ?? -1) === (noticesPerUser[nazarovId] ?? 0),
    'Каждый пользователь видит только свои уведомления',
    `${nazarovNotices.payload?.total}/${noticesPerUser[nazarovId] ?? 0}`,
  );

  const firstNotice = (nazarovNotices.payload?.items ?? [])[0];
  await api(VOTER_3, 'POST', `/api/notifications/${firstNotice.id}/read`);
  const nazarovUnread = await api(VOTER_3, 'GET', '/api/notifications?filter=unread&limit=50&offset=0');
  const minichNotices = await api(ADMIN, 'GET', '/api/notifications?filter=all&limit=50&offset=0');
  check(
    !(nazarovUnread.payload?.items ?? []).some((item) => item.id === firstNotice.id) &&
      !(minichNotices.payload?.items ?? []).some((item) => item.id === firstNotice.id),
    'Прочтение уведомления действует только у получателя',
    `${firstNotice?.title}`,
  );

  // --- Задачи: обычный пользователь видит только свои -------------------------
  const supervisorTasks = await api(ADMIN, 'GET', '/api/tasks?mine=false');
  check(
    (supervisorTasks.payload?.items ?? []).some((task) => task.responsible_user_id !== minichId),
    'Руководитель видит все задачи',
    `${(supervisorTasks.payload?.items ?? []).length} задач`,
  );

  const regularTasks = await api(VOTER_2, 'GET', `/api/tasks?mine=false&responsible=${minichId}`);
  check(
    (regularTasks.payload?.items ?? []).length > 0 &&
      (regularTasks.payload?.items ?? []).every((task) => task.responsible_user_id === nikitinId),
    'Обычный пользователь видит только свои задачи',
    `${(regularTasks.payload?.items ?? []).length} задач`,
  );

  // --- Отборы списка комитетов ---------------------------------------------
  const today = new Date().toISOString().slice(0, 10);
  const byStatus = await api(ADMIN, 'GET', '/api/committees?status=rejected');
  const byInitiator = await api(ADMIN, 'GET', `/api/committees?initiator=${minichId}`);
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
    (byInitiator.payload?.items ?? []).length === 6 &&
      (byOtherInitiator.payload?.items ?? []).length === 0,
    'Отбор по инициатору',
    `${(byInitiator.payload?.items ?? []).length}/${(byOtherInitiator.payload?.items ?? []).length}`,
  );
  check(
    (byDate.payload?.items ?? []).length === 6,
    'Отбор по дате создания',
    `элементов ${(byDate.payload?.items ?? []).length}`,
  );
  check(
    (bySearch.payload?.items ?? []).length === 6,
    'Поиск по клиенту в списке комитетов',
    `элементов ${(bySearch.payload?.items ?? []).length}`,
  );

  // --- Комитет без предмета лизинга, повторный запуск и блокировка правок -----
  /** Сделка без предмета лизинга: создаётся на этапе «Коммерческое предложение». */
  const noItemBase = {
    ...dealBase,
    title: 'Комитет без предмета',
    lease_item_unknown: true,
    lease_item_mark_id: null,
    lease_item_model_id: null,
    lease_item_year: null,
    lease_item_mileage: null,
  };
  const noItemDeal = await api(ADMIN, 'POST', '/api/deals', { ...noItemBase, status: 'auto-2' });
  await api(ADMIN, 'POST', `/api/deals/${noItemDeal.payload.id}/schedules`);
  const toCommittee = await api(ADMIN, 'PATCH', `/api/deals/${noItemDeal.payload.id}`, {
    ...noItemBase,
    status: 'auto-komitet',
  });
  check(
    toCommittee.status === 200 && toCommittee.payload?.status === 'auto-komitet',
    'На «Комитет» можно отправить сделку без предмета лизинга',
    `статус ${toCommittee.status}`,
  );

  // Комитет на рассмотрении: изменения сделки запрещены, только просмотр.
  const blockedEdit = await api(ADMIN, 'PATCH', `/api/deals/${noItemDeal.payload.id}`, {
    ...noItemBase,
    title: 'Правка при комитете',
    status: 'auto-komitet',
  });
  check(
    blockedEdit.status === 409 &&
      /только для просмотра/.test(blockedEdit.payload?.error?.message ?? ''),
    'При комитете на рассмотрении изменения сделки запрещены',
    `${blockedEdit.status} ${blockedEdit.payload?.error?.message}`,
  );

  // Параметры графика (стоимость предмета лизинга) при этом доступны: их
  // готовят к пересмотру комитета.
  const costOnlyEdit = await api(ADMIN, 'PATCH', `/api/deals/${noItemDeal.payload.id}`, {
    ...noItemBase,
    status: 'auto-komitet',
    lease_value: 20000,
  });
  check(
    costOnlyEdit.status === 200 && costOnlyEdit.payload?.lease_value === 20000,
    'Стоимость предмета лизинга правится при комитете на рассмотрении',
    `статус ${costOnlyEdit.status}, стоимость ${costOnlyEdit.payload?.lease_value}`,
  );

  // Перевод в «Проиграна» при комитете на рассмотрении остаётся разрешённым.
  const lossBase = { ...dealBase, title: 'Комитет и отказ' };
  const lossDeal = await api(ADMIN, 'POST', '/api/deals', { ...lossBase, status: 'auto-2' });
  await api(ADMIN, 'POST', `/api/deals/${lossDeal.payload.id}/schedules`);
  await api(ADMIN, 'PATCH', `/api/deals/${lossDeal.payload.id}`, {
    ...lossBase,
    status: 'auto-komitet',
  });
  const manualLoss = await api(ADMIN, 'PATCH', `/api/deals/${lossDeal.payload.id}`, {
    ...lossBase,
    status: 'auto-5-loss',
    loss_reason_value_id: lossReasonId,
  });
  check(
    manualLoss.status === 200 && manualLoss.payload?.status === 'auto-5-loss',
    'При комитете на рассмотрении перевод в «Проиграна» разрешён',
    `статус ${manualLoss.status}`,
  );

  // Одобрение без предмета лизинга: сделка остаётся на «Комитете».
  const noItemCommitteeId = withDb(
    (db) =>
      db
        .prepare('SELECT id FROM committees WHERE deal_id = ? ORDER BY created_at DESC, id DESC')
        .get(noItemDeal.payload.id)?.id ?? null,
  );
  await api(VOTER_2, 'POST', `/api/committees/${noItemCommitteeId}/vote`, { decision: 'approved' });
  const approvedNoItem = await api(VOTER_3, 'POST', `/api/committees/${noItemCommitteeId}/vote`, {
    decision: 'approved',
  });
  const dealAfterApproval = await api(ADMIN, 'GET', `/api/deals/${noItemDeal.payload.id}`);
  check(
    approvedNoItem.payload?.status === 'approved' &&
      dealAfterApproval.payload?.status === 'auto-komitet',
    'Одобрение без предмета лизинга не переводит сделку на «Подготовку документов»',
    `итог ${approvedNoItem.payload?.status}, статус ${dealAfterApproval.payload?.status}`,
  );
  check(
    (approvedNoItem.payload?.history ?? []).some((entry) => entry.action === 'lease_item_missing'),
    'Журнал комитета отмечает неперевод сделки из-за предмета лизинга',
  );

  // Предмет заполняется после решения, затем комитет перезапускается заново.
  const fillItem = await api(ADMIN, 'PATCH', `/api/deals/${noItemDeal.payload.id}`, {
    ...dealBase,
    title: 'Комитет без предмета',
    status: 'auto-komitet',
  });
  check(
    fillItem.status === 200,
    'После решения комитета предмет лизинга можно заполнить',
    `статус ${fillItem.status}`,
  );
  const restarted = await api(ADMIN, 'POST', `/api/deals/${noItemDeal.payload.id}/committees`);
  const restartList = await api(ADMIN, 'GET', `/api/deals/${noItemDeal.payload.id}/committees`);
  check(
    restarted.status === 201 &&
      restarted.payload?.status === 'pending' &&
      (restartList.payload?.items ?? []).length === 2 &&
      (restartList.payload?.items ?? []).some((item) => item.id === noItemCommitteeId),
    'Перезапуск комитета создаёт новое рассмотрение, прежнее сохраняется',
    `статус ${restarted.status}, комитетов ${(restartList.payload?.items ?? []).length}`,
  );
  const blockedAfterRestart = await api(ADMIN, 'PATCH', `/api/deals/${noItemDeal.payload.id}`, {
    ...dealBase,
    title: 'Правка после перезапуска',
    status: 'auto-komitet',
  });
  check(
    blockedAfterRestart.status === 409,
    'После перезапуска сделка снова открыта только для просмотра',
    `статус ${blockedAfterRestart.status}`,
  );
  await api(VOTER_2, 'POST', `/api/committees/${restarted.payload.id}/vote`, {
    decision: 'approved',
  });
  const finalVote = await api(VOTER_3, 'POST', `/api/committees/${restarted.payload.id}/vote`, {
    decision: 'approved',
  });
  const dealAfterFinal = await api(ADMIN, 'GET', `/api/deals/${noItemDeal.payload.id}`);
  check(
    finalVote.payload?.status === 'approved' && dealAfterFinal.payload?.status === 'auto-3',
    'Решение комитета с заполненным предметом переводит сделку на «Подготовку документов»',
    `итог ${finalVote.payload?.status}, статус ${dealAfterFinal.payload?.status}`,
  );

  // Отметка «предмет лизинга неизвестен» заполненным не считается: сделка
  // остаётся на «Комитете» и в списке помечается как ждущая перезапуска.
  const unknownBase = { ...noItemBase, lease_item_unknown: true };
  const unknownDeal = await api(ADMIN, 'POST', '/api/deals', { ...unknownBase, status: 'auto-2' });
  await api(ADMIN, 'POST', `/api/deals/${unknownDeal.payload.id}/schedules`);
  await api(ADMIN, 'PATCH', `/api/deals/${unknownDeal.payload.id}`, {
    ...unknownBase,
    status: 'auto-komitet',
  });
  const unknownCommitteeId = withDb(
    (db) =>
      db
        .prepare('SELECT id FROM committees WHERE deal_id = ? ORDER BY created_at DESC, id DESC')
        .get(unknownDeal.payload.id)?.id ?? null,
  );
  await api(VOTER_2, 'POST', `/api/committees/${unknownCommitteeId}/vote`, { decision: 'approved' });
  await api(VOTER_3, 'POST', `/api/committees/${unknownCommitteeId}/vote`, { decision: 'approved' });
  const unknownAfter = await api(ADMIN, 'GET', `/api/deals/${unknownDeal.payload.id}`);
  check(
    unknownAfter.payload?.status === 'auto-komitet',
    'Отметка «предмет лизинга неизвестен» не переводит сделку дальше',
    `статус ${unknownAfter.payload?.status}`,
  );

  const kanbanAfterUnknown = await api(ADMIN, 'GET', '/api/deals?crmType=auto');
  const unknownRow = (kanbanAfterUnknown.payload?.items ?? []).find(
    (item) => item.id === unknownDeal.payload.id,
  );
  check(
    unknownRow?.awaiting_committee_restart === true,
    'Список сделок помечает сделку, ждущую перезапуска комитета',
    `флаг ${unknownRow?.awaiting_committee_restart}`,
  );

  // Переход на «Подготовку документов» при неодобренном комитете отклоняется.
  const rejectBase = { ...dealBase, title: 'Комитет и возврат' };
  const rejectDeal = await api(ADMIN, 'POST', '/api/deals', { ...rejectBase, status: 'auto-2' });
  await api(ADMIN, 'POST', `/api/deals/${rejectDeal.payload.id}/schedules`);
  await api(ADMIN, 'PATCH', `/api/deals/${rejectDeal.payload.id}`, {
    ...rejectBase,
    status: 'auto-komitet',
  });
  const rejectCommitteeId = withDb(
    (db) =>
      db
        .prepare('SELECT id FROM committees WHERE deal_id = ? ORDER BY created_at DESC, id DESC')
        .get(rejectDeal.payload.id)?.id ?? null,
  );
  await api(VOTER_2, 'POST', `/api/committees/${rejectCommitteeId}/vote`, { decision: 'rejected' });
  await api(VOTER_3, 'POST', `/api/committees/${rejectCommitteeId}/vote`, { decision: 'rejected' });
  const moveAfterReject = await api(ADMIN, 'PATCH', `/api/deals/${rejectDeal.payload.id}`, {
    ...rejectBase,
    status: 'auto-3',
  });
  check(
    moveAfterReject.status === 409 &&
      /после одобрения комитета/.test(moveAfterReject.payload?.error?.message ?? ''),
    'Без одобрения комитета переход на «Подготовку документов» отклонён',
    `${moveAfterReject.status} ${moveAfterReject.payload?.error?.message}`,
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






