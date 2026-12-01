/**
 * Проверка серверной части уведомлений колокольчика.
 * Запуск: npm run check:notifications
 *
 * Сервер поднимается на временной базе, уведомления создаются существующими
 * действиями (создание и сохранение клиента и поставщика, план с напоминанием).
 * Проверяются фильтры, порции, счётчик, отметки прочтения и недоступность
 * чужих уведомлений. Плюс проверка подписи бейджа.
 */

import { rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import { formatUnreadBadge } from '../src/components/Header/notificationsApi.ts';
import { normalizeQuotes } from '../server/quotes.mjs';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DB_FILE = join(PROJECT_ROOT, 'data', `_check-notifications-${process.pid}.db`);
process.env.FINCODE_DB = DB_FILE;

const { startAppServer } = await import('../server/index.mjs');
import { loginCookie } from './_auth.mjs';

for (const suffix of ['', '-wal', '-shm']) {
  rmSync(`${DB_FILE}${suffix}`, { force: true });
}

const results = [];
let failed = 0;

function check(condition, title, detail = '') {
  const ok = Boolean(condition);
  if (!ok) failed += 1;
  results.push({ ok, title, detail });
}

const app = await startAppServer({ port: 0, staticDir: null });
const base = app.url;
// Все запросы API требуют сессии: входим один раз для всего прогона.
const cookie = await loginCookie(base);

async function api(method, path, body) {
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
    payload = null;
  }
  return { status: response.status, payload };
}

function withDb(run) {
  const db = new DatabaseSync(DB_FILE);
  try {
    return run(db);
  } finally {
    db.close();
  }
}

const hours = (count) => count * 60 * 60 * 1000;
const iso = (offset) => new Date(Date.now() + offset).toISOString();
const OTHER_USER_ID = 'usr-check-notifications-other';

try {
  // --- Кавычки в тексте -----------------------------------------------------
  check(
    normalizeQuotes('ООО “Ромашка”') === 'ООО «Ромашка»' &&
      normalizeQuotes('"Тест"') === '«Тест»' &&
      normalizeQuotes('слово "в кавычках"') === 'слово «в кавычках»' &&
      normalizeQuotes('ООО «Уже»') === 'ООО «Уже»',
    'Кавычки заменяются на «лапки»',
    normalizeQuotes('ООО “Ромашка”'),
  );

  // --- Уведомления появляются из существующих действий ---------------------
  const users = await api('GET', '/api/users?selectableAsResponsible=true');
  // Справочник содержит всех пользователей: берём того, под кем открыта сессия.
  const responsibleId =
    users.payload?.items?.find((item) => item.id === 'usr-minich-anton-andreevich')?.id ??
    users.payload?.items?.[0]?.id ??
    '';

  const client = await api('POST', '/api/clients', {
    last_name: 'Иванов',
    first_name: 'Пётр',
    phone: '+375291113311',
    responsible_user_id: responsibleId,
  });
  const clientSaved = await api('PATCH', `/api/clients/${client.payload.id}`, {
    last_name: 'Иванов',
    first_name: 'Пётр',
    phone: '+375291113311',
    responsible_user_id: responsibleId,
    expected_updated_at: client.payload.updated_at,
  });
  const supplier = await api('POST', '/api/suppliers', {
    name: 'ООО Ромашка',
    unp: '100000002',
    phone: '+375291113322',
    responsible_user_id: responsibleId,
  });
  const quotedSupplier = await api('POST', '/api/suppliers', {
    name: 'ООО “Лапки”',
    unp: '100000009',
    phone: '+375291113399',
    responsible_user_id: responsibleId,
  });
  check(
    quotedSupplier.status === 201 && quotedSupplier.payload?.name === 'ООО «Лапки»',
    'Наименование поставщика сохраняется с «лапками»',
    String(quotedSupplier.payload?.name),
  );
  const planned = await api('POST', '/api/interactions', {
    client_id: client.payload.id,
    type: 'call',
    title: 'Звонок по договору',
    planned_at: iso(hours(24)),
    remind_at: iso(hours(23)),
    responsible_user_id: responsibleId,
  });
  check(
    client.status === 201 && clientSaved.status === 200 && supplier.status === 201 && planned.status === 201,
    'Действия, создающие уведомления, выполнены',
    `${client.status}/${clientSaved.status}/${supplier.status}/${planned.status}`,
  );

  const count = await api('GET', '/api/notifications/unread-count');
  check(
    count.status === 200 && count.payload?.unread === 0,
    'Создание и правка карточек в колокольчик не пишутся',
    `непрочитано ${count.payload?.unread}`,
  );

  const emptyList = await api('GET', '/api/notifications?filter=all&limit=20&offset=0');
  const unreadEmptyList = await api('GET', '/api/notifications?filter=unread&limit=20&offset=0');
  check(
    emptyList.status === 200 &&
      (emptyList.payload?.items ?? []).length === 0 &&
      emptyList.payload?.hasMore === false &&
      (unreadEmptyList.payload?.items ?? []).length === 0,
    'После действий список уведомлений пуст',
    `элементов ${(emptyList.payload?.items ?? []).length}`,
  );

  // Свои уведомления для проверки порций, отметок и счётчика.
  withDb((db) => {
    const insert = db.prepare(
      `INSERT INTO notifications (id, user_id, type, title, created_at, read_at, source_key)
       VALUES (?, ?, 'task', ?, ?, NULL, NULL)`,
    );
    insert.run('notif-check-own-1', responsibleId, 'Своё уведомление 1', iso(-hours(3)));
    insert.run('notif-check-own-2', responsibleId, 'Своё уведомление 2', iso(-hours(2)));
    insert.run('notif-check-own-3', responsibleId, 'Своё уведомление 3', iso(-hours(1)));
  });

  const all = await api('GET', '/api/notifications?filter=all&limit=20&offset=0');
  const items = all.payload?.items ?? [];
  check(
    all.status === 200 && items.length === 3 && all.payload?.hasMore === false,
    'Список отдаёт все уведомления и признак «есть ещё»',
    `элементов ${items.length}, есть ещё ${all.payload?.hasMore}`,
  );
  check(
    items.every((item) => item.is_read === false && item.read_at === null),
    'Новые уведомления непрочитанные',
  );

  const unreadOnly = await api('GET', '/api/notifications?filter=unread&limit=20&offset=0');
  check(
    (unreadOnly.payload?.items ?? []).length === 3,
    'Фильтр «Непрочитанные»',
    `элементов ${(unreadOnly.payload?.items ?? []).length}`,
  );

  // --- Порции списка -------------------------------------------------------
  const firstPortion = await api('GET', '/api/notifications?filter=all&limit=2&offset=0');
  const secondPortion = await api('GET', '/api/notifications?filter=all&limit=2&offset=2');
  const firstIds = (firstPortion.payload?.items ?? []).map((item) => item.id);
  const secondIds = (secondPortion.payload?.items ?? []).map((item) => item.id);
  check(
    firstIds.length === 2 && firstPortion.payload?.hasMore === true,
    'Первая порция списка',
    `элементов ${firstIds.length}, есть ещё ${firstPortion.payload?.hasMore}`,
  );
  check(
    secondIds.length === 1 && secondPortion.payload?.hasMore === false,
    'Вторая порция закрывает список',
    `элементов ${secondIds.length}, есть ещё ${secondPortion.payload?.hasMore}`,
  );
  check(new Set([...firstIds, ...secondIds]).size === 3, 'Порции не повторяют друг друга');

  // --- Порядок: непрочитанные выше прочитанных -----------------------------
  // Прочитанное уведомление новее непрочитанных: при сортировке только по дате
  // оно оказалось бы первым, но непрочитанные поднимаются вверх.
  withDb((db) => {
    db.prepare(
      `INSERT INTO notifications (id, user_id, type, title, created_at, read_at, source_key)
       VALUES ('notif-check-read-new', ?, 'task', 'Прочитанное новое', ?, ?, NULL)`,
    ).run(responsibleId, iso(-hours(0.5)), iso(-hours(0.4)));
  });
  const ordered = await api('GET', '/api/notifications?filter=all&limit=20&offset=0');
  const orderedItems = ordered.payload?.items ?? [];
  const lastUnreadIndex = orderedItems.reduce(
    (acc, item, index) => (item.is_read === false ? index : acc),
    -1,
  );
  const firstReadIndex = orderedItems.findIndex((item) => item.is_read === true);
  check(
    lastUnreadIndex !== -1 && firstReadIndex !== -1 && lastUnreadIndex < firstReadIndex,
    'Непрочитанные уведомления идут выше прочитанных',
    `последнее непрочитанное ${lastUnreadIndex}, первое прочитанное ${firstReadIndex}`,
  );
  // Временное уведомление убирается: дальнейшие проверки считают три записи.
  withDb((db) => {
    db.prepare('DELETE FROM notifications WHERE id = ?').run('notif-check-read-new');
  });

  // --- Чужие уведомления недоступны ---------------------------------------
  const foreignId = 'notif-check-foreign';
  withDb((db) => {
    const columns = db.prepare("PRAGMA table_info('users')").all().map((column) => column.name);
    const source = db.prepare('SELECT * FROM users LIMIT 1').get();
    const row = {
      ...source,
      id: OTHER_USER_ID,
      login: null,
      last_name: 'Яковлев',
      first_name: 'Игорь',
      middle_name: null,
    };
    db.prepare(
      `INSERT INTO users (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    ).run(...columns.map((name) => row[name] ?? null));
    db.prepare(
      `INSERT INTO notifications (id, user_id, type, title, created_at, read_at, source_key)
       VALUES (?, ?, 'reminder', 'Чужое уведомление', ?, NULL, NULL)`,
    ).run(foreignId, OTHER_USER_ID, iso(0));
  });

  const afterForeign = await api('GET', '/api/notifications?filter=all&limit=20&offset=0');
  check(
    (afterForeign.payload?.items ?? []).every((item) => item.id !== foreignId) &&
      afterForeign.payload?.unread === 3,
    'Чужое уведомление не попадает в список и счётчик',
    `непрочитано ${afterForeign.payload?.unread}`,
  );
  const foreignRead = await api('POST', `/api/notifications/${foreignId}/read`);
  check(
    foreignRead.status === 404,
    'Чужое уведомление нельзя отметить прочитанным',
    `статус ${foreignRead.status}`,
  );

  // --- Отметка одного и всех ----------------------------------------------
  const target = items[0];
  const marked = await api('POST', `/api/notifications/${target.id}/read`);
  check(
    marked.status === 200 && marked.payload?.is_read === true,
    'Отметка одного уведомления прочитанным',
    `статус ${marked.status}, прочитано ${marked.payload?.is_read}`,
  );

  const repeated = await api('POST', `/api/notifications/${target.id}/read`);
  const afterOne = await api('GET', '/api/notifications/unread-count');
  check(
    repeated.status === 200 && afterOne.payload?.unread === 2,
    'Повторная отметка идемпотентна',
    `статус ${repeated.status}, непрочитано ${afterOne.payload?.unread}`,
  );

  const unreadAfterOne = await api('GET', '/api/notifications?filter=unread&limit=20&offset=0');
  check(
    (unreadAfterOne.payload?.items ?? []).length === 2,
    'Прочитанное уведомление исчезает из фильтра «Непрочитанные»',
    `элементов ${(unreadAfterOne.payload?.items ?? []).length}`,
  );

  const readAll = await api('POST', '/api/notifications/read-all');
  const afterAll = await api('GET', '/api/notifications/unread-count');
  const unreadEmpty = await api('GET', '/api/notifications?filter=unread&limit=20&offset=0');
  const allAfter = await api('GET', '/api/notifications?filter=all&limit=20&offset=0');
  check(
    readAll.status === 200 &&
      afterAll.payload?.unread === 0 &&
      (unreadEmpty.payload?.items ?? []).length === 0,
    '«Прочитать все» обнуляет счётчик и фильтр непрочитанных',
    `непрочитано ${afterAll.payload?.unread}`,
  );
  check(
    (allAfter.payload?.items ?? []).length === 3 &&
      (allAfter.payload?.items ?? []).every((item) => item.is_read === true),
    'Прочитанные уведомления остаются в списке «Все»',
    `элементов ${(allAfter.payload?.items ?? []).length}`,
  );

  // --- Напоминание появляется в колокольчике в выбранный момент -----------
  const baseline = (await api('GET', '/api/notifications/unread-count')).payload?.unread ?? 0;
  const future = await api('POST', '/api/interactions', {
    client_id: client.payload.id,
    type: 'call',
    title: 'Позвонить позже',
    planned_at: iso(hours(5)),
    remind_at: iso(hours(4)),
    responsible_user_id: responsibleId,
  });
  const afterFutureCreate = (await api('GET', '/api/notifications/unread-count')).payload?.unread ?? 0;
  check(
    future.status === 201 && afterFutureCreate === baseline,
    'Создание взаимодействия не пишет в колокольчик',
    `непрочитано ${afterFutureCreate}`,
  );
  await api('GET', '/api/interactions/reminders');
  const afterFuturePoll = (await api('GET', '/api/notifications/unread-count')).payload?.unread ?? 0;
  check(
    afterFuturePoll === baseline,
    'До момента «Когда напомнить» уведомления нет',
    `непрочитано ${afterFuturePoll}`,
  );

  const due = await api('POST', '/api/interactions', {
    client_id: client.payload.id,
    type: 'call',
    title: 'Позвонить сейчас',
    planned_at: iso(hours(0.5)),
    remind_at: iso(1500),
    responsible_user_id: responsibleId,
  });
  const afterDueCreate = (await api('GET', '/api/notifications/unread-count')).payload?.unread ?? 0;
  check(
    due.status === 201 && afterDueCreate === baseline,
    'Наступившее напоминание ждёт опроса и не создаётся при создании',
    `непрочитано ${afterDueCreate}`,
  );
  await new Promise((resolve) => setTimeout(resolve, 1800));
  await api('GET', '/api/interactions/reminders');
  const afterDuePoll = (await api('GET', '/api/notifications/unread-count')).payload?.unread ?? 0;
  const dueNotifications = (
    (await api('GET', '/api/notifications?filter=all&limit=20&offset=0')).payload?.items ?? []
  ).filter((item) => item.type === 'reminder');
  check(
    afterDuePoll === baseline + 1 &&
      dueNotifications.some((item) => item.title === 'Позвонить сейчас'),
    'В момент «Когда напомнить» создаётся уведомление в колокольчике',
    `непрочитано ${afterDuePoll}, напоминаний ${dueNotifications.length}`,
  );

  // --- Отменённое взаимодействие напоминаний не создаёт --------------------
  const toCancel = await api('POST', '/api/interactions', {
    client_id: client.payload.id,
    type: 'call',
    title: 'Отменённый звонок',
    planned_at: iso(hours(0.5)),
    remind_at: iso(1500),
    responsible_user_id: responsibleId,
  });
  await api('POST', `/api/interactions/${toCancel.payload.id}/cancel`, {});
  await new Promise((resolve) => setTimeout(resolve, 1800));
  const remindersAfterCancel = await api('GET', '/api/interactions/reminders');
  const afterCancelPoll = (await api('GET', '/api/notifications/unread-count')).payload?.unread ?? 0;
  check(
    !(remindersAfterCancel.payload?.items ?? []).some((item) => item.id === toCancel.payload.id) &&
      afterCancelPoll === afterDuePoll,
    'У отменённого взаимодействия нет напоминаний',
    `непрочитано ${afterCancelPoll}`,
  );

  // --- Срок внесения результата: уведомление за час ------------------------
  const unreadNow = async () =>
    (await api('GET', '/api/notifications/unread-count')).payload?.unread ?? 0;
  const hasResultNotice = async () =>
    (
      (await api('GET', '/api/notifications?filter=all&limit=50&offset=0')).payload?.items ?? []
    ).some((item) => item.title === 'Срок внесения результата истекает');
  const resultBaseline = await unreadNow();

  const lateCreated = await api('POST', '/api/interactions', {
    client_id: client.payload.id,
    type: 'call',
    title: 'Срок меньше часа',
    planned_at: iso(30 * 60 * 1000),
    result_due_at: iso(45 * 60 * 1000),
    responsible_user_id: responsibleId,
  });
  await api('GET', '/api/interactions/reminders');
  check(
    lateCreated.status === 201 && !(await hasResultNotice()) && (await unreadNow()) === resultBaseline,
    'Срок меньше часа при создании — уведомления нет',
  );

  const soonPlan = await api('POST', '/api/interactions', {
    client_id: client.payload.id,
    type: 'call',
    title: 'Срок результата',
    planned_at: iso(hours(3)),
    result_due_at: iso(hours(2)),
    responsible_user_id: responsibleId,
  });
  await api('GET', '/api/interactions/reminders');
  check(!(await hasResultNotice()), 'До последнего часа уведомления нет');

  const planBase = {
    type: 'call',
    title: 'Срок результата',
    planned_at: iso(hours(3)),
    responsible_user_id: responsibleId,
    remind_at: null,
  };
  const shortened = await api('PATCH', `/api/interactions/${soonPlan.payload.id}`, {
    ...planBase,
    result_due_at: iso(30 * 60 * 1000),
  });
  await api('GET', '/api/interactions/reminders');
  check(
    shortened.status === 200 && (await hasResultNotice()) && (await unreadNow()) === resultBaseline + 1,
    'За час до срока результата создаётся уведомление',
  );
  await api('GET', '/api/interactions/reminders');
  check(
    (await unreadNow()) === resultBaseline + 1,
    'Повторный опрос не дублирует уведомление о сроке результата',
  );

  await api('PATCH', `/api/interactions/${soonPlan.payload.id}`, {
    ...planBase,
    result_due_at: iso(hours(3)),
  });
  await api('GET', '/api/interactions/reminders');
  check(
    !(await hasResultNotice()) && (await unreadNow()) === resultBaseline,
    'Срок отодвинут — уведомление снято',
  );

  await api('PATCH', `/api/interactions/${soonPlan.payload.id}`, {
    ...planBase,
    result_due_at: iso(-60 * 1000),
  });
  await api('GET', '/api/interactions/reminders');
  check(
    !(await hasResultNotice()) && (await unreadNow()) === resultBaseline,
    'У просроченного взаимодействия уведомления о сроке нет',
  );

  await api('POST', `/api/interactions/${soonPlan.payload.id}/cancel`, {});
  await api('GET', '/api/interactions/reminders');
  check(!(await hasResultNotice()), 'У отменённого взаимодействия уведомления о сроке нет');

  const donePlan = await api('POST', '/api/interactions', {
    client_id: client.payload.id,
    type: 'call',
    title: 'Завершённый срок',
    planned_at: iso(hours(3)),
    result_due_at: iso(hours(2)),
    responsible_user_id: responsibleId,
  });
  await api('PATCH', `/api/interactions/${donePlan.payload.id}`, {
    ...planBase,
    title: 'Завершённый срок',
    result_due_at: iso(30 * 60 * 1000),
  });
  await api('GET', '/api/interactions/reminders');
  check(await hasResultNotice(), 'Уведомление создано перед внесением результата');
  const completed = await api('POST', `/api/interactions/${donePlan.payload.id}/result`, {
    type: 'call',
    title: 'Завершённый срок',
    occurred_at: iso(-60 * 1000),
    result_text: 'Результат внесён',
  });
  check(
    completed.status === 200 && completed.payload?.status === 'done',
    'Результат внесён в запланированное взаимодействие',
    `${completed.status}, статус ${completed.payload?.status}`,
  );
  await api('GET', '/api/interactions/reminders');
  check(!(await hasResultNotice()), 'У завершённого взаимодействия уведомления о сроке нет');

  // --- Бейдж ---------------------------------------------------------------
  check(
    formatUnreadBadge(0) === null && formatUnreadBadge(-2) === null,
    'При нуле непрочитанных бейджа нет',
    String(formatUnreadBadge(0)),
  );
  check(
    formatUnreadBadge(3) === '3' && formatUnreadBadge(9) === '9' && formatUnreadBadge(10) === '9+',
    'Бейдж показывает число и «9+»',
    `${formatUnreadBadge(3)}/${formatUnreadBadge(9)}/${formatUnreadBadge(10)}`,
  );
} finally {
  await app.close().catch(() => {});
}

for (const { ok, title, detail } of results) {
  console.log(`${ok ? 'ок  ' : 'ОШИБКА'} ${title}${detail ? ` — ${detail}` : ''}`);
}

console.log(
  failed === 0
    ? `\nВсе проверки уведомлений пройдены (${results.length}).`
    : `\nОшибок: ${failed} из ${results.length}`,
);

for (const suffix of ['', '-wal', '-shm']) {
  rmSync(`${DB_FILE}${suffix}`, { force: true });
}

process.exitCode = failed === 0 ? 0 : 1;
