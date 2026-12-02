/**
 * Проверка блоков «Главной» и предмета взаимодействия задачи.
 * Запуск: npm run check:home
 *
 * Сервер поднимается на временной базе, сценарии проходят реальными
 * HTTP-запросами: отбор блоков по текущему пользователю, граница «сделок без
 * движения», доступ к CRM, блок комитетов и сохранение предмета взаимодействия.
 */

import { rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DB_FILE = join(PROJECT_ROOT, 'data', `_check-home-${process.pid}.db`);
process.env.FINCODE_DB = DB_FILE;
for (const suffix of ['', '-wal', '-shm']) rmSync(`${DB_FILE}${suffix}`, { force: true });

const { startAppServer } = await import('../server/index.mjs');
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

async function api(cookie, method, path, body) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { Cookie: cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) },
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

try {
  const MINICH = await loginCookie(base, 'minich', '111111');
  const DIKAN = await loginCookie(base, 'dikan', '444444');

  const users = await api(MINICH, 'GET', '/api/users');
  const byName = new Map((users.payload?.items ?? []).map((user) => [user.full_name, user.id]));
  const minichId = byName.get('Минич Антон Андреевич');
  const dikanId = byName.get('Дикан Владимир Владимирович');

  const client = await api(MINICH, 'POST', '/api/clients', {
    last_name: 'Главный',
    first_name: 'Клиент',
    phone: '+375291110001',
    responsible_user_id: minichId,
  });
  const clientId = client.payload.id;

  // --- Задачи: только текущего пользователя ---------------------------------
  const taskMine = await api(MINICH, 'POST', '/api/tasks', {
    title: 'Моя задача',
    due_at: iso(hours(3)),
    responsible_user_id: minichId,
  });
  const taskOther = await api(MINICH, 'POST', '/api/tasks', {
    title: 'Чужая задача',
    due_at: iso(hours(3)),
    responsible_user_id: dikanId,
  });
  const homeTasks = await api(MINICH, 'GET', '/api/home/tasks');
  check(
    homeTasks.status === 200 &&
      (homeTasks.payload?.items ?? []).some((item) => item.id === taskMine.payload.id) &&
      !(homeTasks.payload?.items ?? []).some((item) => item.id === taskOther.payload.id),
    'Блок «Задачи» возвращает только задачи текущего пользователя',
    `${(homeTasks.payload?.items ?? []).length} задач`,
  );

  // --- Взаимодействия на сегодня: только текущего пользователя ---------------
  withDb((db) => {
    const now = new Date().toISOString();
    const insert = db.prepare(
      `INSERT INTO interactions
         (id, client_id, type, title, planned_at, status, responsible_user_id,
          reminder_dismissed, created_at, updated_at)
       VALUES (?, ?, 'call', ?, ?, 'planned', ?, 1, ?, ?)`,
    );
    insert.run('home-int-mine', clientId, 'Моё взаимодействие', now, minichId, now, now);
    insert.run('home-int-other', clientId, 'Чужое взаимодействие', now, dikanId, now, now);
  });
  const homeInteractions = await api(MINICH, 'GET', '/api/home/interactions');
  check(
    homeInteractions.status === 200 &&
      (homeInteractions.payload?.items ?? []).some((item) => item.id === 'home-int-mine') &&
      !(homeInteractions.payload?.items ?? []).some((item) => item.id === 'home-int-other'),
    'Блок «Взаимодействия на сегодня» возвращает только записи текущего пользователя',
    `${(homeInteractions.payload?.items ?? []).length} записей`,
  );

  // --- Сделки без движения: граница 24 часа и исключение «Завершено» --------
  const dealBase = {
    title: 'БезДвижения',
    client_id: clientId,
    manager_user_id: minichId,
    crm_type: 'auto',
    status: 'auto-1',
    potential: 1000,
    comment: null,
    supplier_id: null,
    channel_value_id: null,
    loss_reason_value_id: null,
    lease_term_months: null,
    lease_rate_percent: null,
    advance_amount: null,
    advance_date: null,
    vat_mode: 'none',
    lease_value: null,
    lease_item_mark_id: null,
    lease_item_model_id: null,
    lease_item_year: null,
    lease_item_mileage: null,
    // Предмет лизинга обязателен: в тестовой сделке он отмечен как неизвестный.
    lease_item_unknown: true,
  };
  const staleDeal = await api(MINICH, 'POST', '/api/deals', dealBase);
  const freshDeal = await api(MINICH, 'POST', '/api/deals', { ...dealBase, title: 'Свежая' });
  const boundaryDeal = await api(MINICH, 'POST', '/api/deals', { ...dealBase, title: 'Граница' });
  const wonDeal = await api(MINICH, 'POST', '/api/deals', { ...dealBase, title: 'Выигранная' });
  const lostDeal = await api(MINICH, 'POST', '/api/deals', { ...dealBase, title: 'Проигранная' });

  withDb((db) => {
    const age = (id, hoursAgo) => {
      const at = new Date(Date.now() - hours(hoursAgo)).toISOString();
      db.prepare('UPDATE deals SET updated_at = ? WHERE id = ?').run(at, id);
      db.prepare('UPDATE deal_history SET created_at = ? WHERE deal_id = ?').run(at, id);
    };
    age(staleDeal.payload.id, 25);
    age(boundaryDeal.payload.id, 23);
    age(wonDeal.payload.id, 25);
    age(lostDeal.payload.id, 25);
    db.prepare("UPDATE deals SET status = 'auto-5-win' WHERE id = ?").run(wonDeal.payload.id);
    db.prepare("UPDATE deals SET status = 'auto-5-loss' WHERE id = ?").run(lostDeal.payload.id);
  });

  const homeDeals = await api(MINICH, 'GET', '/api/home/deals');
  const dealIds = (homeDeals.payload?.items ?? []).map((item) => item.id);
  check(
    homeDeals.status === 200 &&
      dealIds.includes(staleDeal.payload.id) &&
      !dealIds.includes(freshDeal.payload.id) &&
      !dealIds.includes(boundaryDeal.payload.id) &&
      !dealIds.includes(wonDeal.payload.id) &&
      !dealIds.includes(lostDeal.payload.id),
    '«Сделки без движения»: граница 24 часа, без «Выиграна» и «Проиграна»',
    `сделок ${dealIds.length}`,
  );

  // Пользователь без доступа к CRM: блок «Сделки без движения» не показывается.
  const dikanDeals = await api(DIKAN, 'GET', '/api/home/deals');
  check(
    dikanDeals.status === 403,
    'У пользователя без доступа к CRM блок «Сделки без движения» недоступен',
    `статус ${dikanDeals.status}`,
  );

  // --- Блок «Комитеты»: только для участников, без голоса --------------------
  // Миничу блок показывается даже без участия в комитете (специальное правило).
  const minichCommitteesEarly = await api(MINICH, 'GET', '/api/home/committees');
  check(
    minichCommitteesEarly.status === 200 && minichCommitteesEarly.payload?.visible === true,
    'Блок «Комитеты» показывается Миничу без участия в комитете',
    `видим ${minichCommitteesEarly.payload?.visible}`,
  );

  await api(MINICH, 'POST', '/api/committee/members', { user_id: minichId });
  const scheduleFields = {
    lease_term_months: 36,
    lease_rate_percent: 20,
    advance_amount: 100,
    advance_date: '2026-01-15',
    vat_mode: 'none',
    lease_value: 1000,
    lease_item_mark_id: 'veh-mark-byd',
    lease_item_model_id: 'veh-model-byd-song-plus',
    lease_item_year: 2020,
    lease_item_mileage: 30000,
  };
  const committeeDeal = await api(MINICH, 'POST', '/api/deals', {
    ...dealBase,
    title: 'Комитетная',
    status: 'auto-2',
    ...scheduleFields,
  });
  await api(MINICH, 'POST', `/api/deals/${committeeDeal.payload.id}/schedules`);
  await api(MINICH, 'PATCH', `/api/deals/${committeeDeal.payload.id}`, {
    ...dealBase,
    title: 'Комитетная',
    status: 'auto-komitet',
    ...scheduleFields,
  });
  const committeeId = withDb(
    (db) => db.prepare('SELECT id FROM committees WHERE deal_id = ?').get(committeeDeal.payload.id)?.id,
  );

  const minichCommittees = await api(MINICH, 'GET', '/api/home/committees');
  const dikanCommittees = await api(DIKAN, 'GET', '/api/home/committees');
  check(
    minichCommittees.status === 200 &&
      minichCommittees.payload?.visible === true &&
      (minichCommittees.payload?.items ?? []).some((item) => item.id === committeeId),
    'Блок «Комитеты» возвращает комитеты без голоса участника',
    `видим ${minichCommittees.payload?.visible}, комитетов ${(minichCommittees.payload?.items ?? []).length}`,
  );
  check(
    dikanCommittees.status === 200 && dikanCommittees.payload?.visible === false,
    'Блок «Комитеты» пуст для не участника',
    `видим ${dikanCommittees.payload?.visible}`,
  );

  // Задача комитета на «Главной» содержит ссылку на комитет: клик открывает
  // карточку комитета, а не задачи (как в разделе «Мои задачи»).
  const homeTasksWithCommittee = await api(MINICH, 'GET', '/api/home/tasks');
  check(
    (homeTasksWithCommittee.payload?.items ?? []).some(
      (item) => item.committee_id === committeeId,
    ),
    'Блок «Задачи» отдаёт задачу комитета со ссылкой на комитет',
    `${(homeTasksWithCommittee.payload?.items ?? []).length} задач`,
  );

  // После голоса пользователя комитет перестаёт быть ожидающим.
  await api(MINICH, 'POST', `/api/committees/${committeeId}/vote`, { decision: 'approved' });
  const afterVote = await api(MINICH, 'GET', '/api/home/committees');
  check(
    !(afterVote.payload?.items ?? []).some((item) => item.id === committeeId),
    'После голоса комитет не показывается в блоке',
    `комитетов ${(afterVote.payload?.items ?? []).length}`,
  );

  // --- Предмет взаимодействия задачи -----------------------------------------
  const taskWithDeal = await api(MINICH, 'POST', '/api/tasks', {
    title: 'С предметом',
    due_at: iso(hours(3)),
    responsible_user_id: minichId,
    deal_id: staleDeal.payload.id,
  });
  check(
    taskWithDeal.status === 201 &&
      taskWithDeal.payload?.deal_id === staleDeal.payload.id &&
      taskWithDeal.payload?.deal_title === 'БезДвижения',
    'Задача сохраняется с предметом взаимодействия',
    `${taskWithDeal.payload?.deal_id} / ${taskWithDeal.payload?.deal_title}`,
  );
  const taskNoDeal = await api(MINICH, 'GET', `/api/tasks/${taskMine.payload.id}`);
  check(
    taskNoDeal.status === 200 && taskNoDeal.payload?.deal_id === null,
    'Задача сохраняется и без предмета взаимодействия',
    `${taskNoDeal.payload?.deal_id}`,
  );
} finally {
  await app.close().catch(() => {});
  for (const suffix of ['', '-wal', '-shm']) rmSync(`${DB_FILE}${suffix}`, { force: true });
}

for (const { ok, title, detail } of results) {
  console.log(`${ok ? 'ок  ' : 'ОШИБКА'} ${title}${detail ? ` — ${detail}` : ''}`);
}

console.log(
  failed === 0
    ? `\nВсе проверки «Главной» пройдены (${results.length}).`
    : `\nОшибок: ${failed} из ${results.length}`,
);

process.exitCode = failed === 0 ? 0 : 1;
