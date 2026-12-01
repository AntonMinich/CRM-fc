/**
 * Проверка ответственных: справочник содержит всех пользователей, при создании
 * подставляется текущий пользователь, отбор по нескольким ответственным
 * выполняется на сервере.
 * Запуск: npm run check:responsible (нужна сборка dist).
 */

import { rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';

import { loginCookie } from './_auth.mjs';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DB_FILE = join(PROJECT_ROOT, 'data', `_check-responsible-${process.pid}.db`);
process.env.FINCODE_DB = DB_FILE;

for (const suffix of ['', '-wal', '-shm']) {
  rmSync(`${DB_FILE}${suffix}`, { force: true });
}

const { startAppServer } = await import('../server/index.mjs');

const results = [];
let failed = 0;

function check(condition, title, detail = '') {
  const ok = Boolean(condition);
  if (!ok) failed += 1;
  results.push({ ok, title, detail });
}

/** Пользователь тестовой сессии: под ним выполняется вход. */
const CURRENT_USER_ID = 'usr-minich-anton-andreevich';
const CURRENT_USER_NAME = 'Минич Антон Андреевич';

const server = await startAppServer({ port: 4177, host: '127.0.0.1' });
const browser = await chromium.launch();

try {
  const cookie = await loginCookie(server.url);
  const api = async (method, path, body) => {
    const response = await fetch(`${server.url}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        Cookie: cookie,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    let payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = text;
    }
    return { status: response.status, payload };
  };

  // --- Справочник: ответственным может быть любой пользователь ---------------
  const users = await api('GET', '/api/users?selectableAsResponsible=true');
  const userItems = users.payload?.items ?? [];
  check(
    userItems.length > 1,
    'Справочник ответственных содержит всех пользователей',
    `получено ${userItems.length}`,
  );
  const other = userItems.find((item) => item.id !== CURRENT_USER_ID);
  check(Boolean(other), 'В справочнике есть второй ответственный', String(other?.full_name));

  // --- Отбор по нескольким ответственным на сервере --------------------------
  const clientA = await api('POST', '/api/clients', {
    first_name: 'Первый',
    phone: '+375291200101',
    responsible_user_id: CURRENT_USER_ID,
  });
  const clientB = await api('POST', '/api/clients', {
    first_name: 'Второй',
    phone: '+375291200102',
    responsible_user_id: other?.id,
  });
  check(
    clientA.status === 201 && clientB.status === 201,
    'Клиенты созданы для проверки отбора',
    `${clientA.status}/${clientB.status}`,
  );

  const both = await api('GET', `/api/clients?responsible=${CURRENT_USER_ID},${other?.id}`);
  const bothIds = (both.payload?.items ?? []).map((item) => item.id);
  check(
    both.status === 200 &&
      bothIds.includes(clientA.payload?.id) &&
      bothIds.includes(clientB.payload?.id),
    'Отбор по двум ответственным возвращает записи обоих',
    `найдено ${bothIds.length}`,
  );

  const onlyFirst = await api('GET', `/api/clients?responsible=${CURRENT_USER_ID}`);
  const onlyFirstIds = (onlyFirst.payload?.items ?? []).map((item) => item.id);
  check(
    onlyFirstIds.includes(clientA.payload?.id) && !onlyFirstIds.includes(clientB.payload?.id),
    'Отбор по одному ответственному скрывает чужие записи',
    `найдено ${onlyFirstIds.length}`,
  );

  const all = await api('GET', '/api/clients');
  check(
    (all.payload?.items ?? []).length === 2,
    'Без отбора показываются записи всех ответственных',
    `найдено ${(all.payload?.items ?? []).length}`,
  );

  // --- Поставщик: ответственный обязателен и хранится ссылкой -----------------
  const withoutResponsible = await api('POST', '/api/suppliers', {
    name: 'ООО Без ответственного',
    unp: '100000501',
    phone: '+375291200103',
  });
  check(
    withoutResponsible.status === 422 &&
      withoutResponsible.payload?.error?.fieldErrors?.responsible_user_id ===
        'Выберите ответственного',
    'Создание поставщика без ответственного отклоняется',
    `${withoutResponsible.status} ${JSON.stringify(withoutResponsible.payload?.error?.fieldErrors)}`,
  );

  const supplierOther = await api('POST', '/api/suppliers', {
    name: 'ООО Второй',
    unp: '100000502',
    phone: '+375291200104',
    responsible_user_id: other?.id,
  });
  const supplierOwn = await api('POST', '/api/suppliers', {
    name: 'ООО Первый',
    unp: '100000503',
    phone: '+375291200105',
    responsible_user_id: CURRENT_USER_ID,
  });
  check(
    supplierOther.status === 201 && supplierOther.payload?.responsible_user_id === other?.id,
    'Поставщик сохраняет ответственного ссылкой',
    `${supplierOther.status} ${supplierOther.payload?.responsible_user_id}`,
  );

  const suppliersFiltered = await api('GET', `/api/suppliers?responsible=${other?.id}`);
  const supplierIds = (suppliersFiltered.payload?.items ?? []).map((item) => item.id);
  check(
    supplierIds.includes(supplierOther.payload?.id) &&
      !supplierIds.includes(supplierOwn.payload?.id),
    'Отбор поставщиков по ответственному выполняется на сервере',
    `найдено ${supplierIds.length}`,
  );

  // --- Интерфейс: ответственный по умолчанию — текущий пользователь -----------
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.context().request.post(`${server.url}/api/auth/login`, {
    data: { login: 'minich', password: '111111' },
  });

  /** Значение и подписи поля ответственного в открытой карточке. */
  const readResponsible = (selector) =>
    page.evaluate((id) => {
      const select = document.querySelector(id);
      return {
        value: select?.value ?? '',
        selected: select?.selectedOptions?.[0]?.textContent?.trim() ?? '',
        options: select?.options.length ?? 0,
      };
    }, selector);

  await page.goto(`${server.url}/crm/clients`, { waitUntil: 'load' });
  await page.click('.client-toolbar .create-button');
  await page.waitForFunction(
    (id) => document.querySelector('#create-client-responsible')?.value === id,
    CURRENT_USER_ID,
  );
  const clientForm = await readResponsible('#create-client-responsible');
  check(
    clientForm.value === CURRENT_USER_ID && clientForm.selected === CURRENT_USER_NAME,
    'При создании клиента ответственный — текущий пользователь',
    `${clientForm.value} / ${clientForm.selected}`,
  );
  check(
    clientForm.options > 1,
    'В списке ответственных клиента все пользователи',
    `вариантов ${clientForm.options}`,
  );

  await page.goto(`${server.url}/crm/suppliers`, { waitUntil: 'load' });
  await page.click('.client-toolbar .create-button');
  await page.waitForFunction(
    (id) => document.querySelector('#create-supplier-responsible')?.value === id,
    CURRENT_USER_ID,
  );
  const supplierForm = await readResponsible('#create-supplier-responsible');
  check(
    supplierForm.value === CURRENT_USER_ID && supplierForm.selected === CURRENT_USER_NAME,
    'При создании поставщика ответственный — текущий пользователь',
    `${supplierForm.value} / ${supplierForm.selected}`,
  );

  await page.goto(`${server.url}/crm/deals`, { waitUntil: 'load' });
  await page.click('.crm-toolbar .create-button');
  await page.waitForFunction(
    (id) => document.querySelector('#deal-manager')?.value === id,
    CURRENT_USER_ID,
  );
  const dealForm = await readResponsible('#deal-manager');
  check(
    dealForm.value === CURRENT_USER_ID && dealForm.selected === CURRENT_USER_NAME,
    'При создании сделки ответственный — текущий пользователь',
    `${dealForm.value} / ${dealForm.selected}`,
  );

  // --- Интерфейс: отбор по ответственным в списке клиентов -------------------
  await page.goto(`${server.url}/crm/clients`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelectorAll('.client-table tbody tr').length === 2);
  await page.click('.responsible-filter__toggle');
  const filter = await page.evaluate(() => ({
    options: Array.from(document.querySelectorAll('.responsible-filter__option')).map((option) =>
      option.textContent?.trim(),
    ),
    reset: document.querySelector('.responsible-filter__reset')?.textContent?.trim() ?? null,
    summary: document.querySelector('.responsible-filter__toggle')?.textContent?.trim() ?? null,
  }));
  check(
    filter.options.length > 1 &&
      filter.options.includes(CURRENT_USER_NAME) &&
      filter.reset === 'Сбросить',
    'Отбор по ответственным: флажки с ФИО и кнопка «Сбросить»',
    `${filter.options.join('|')} / ${filter.reset}`,
  );
  check(
    filter.summary === 'Все ответственные',
    'Без выбора в поле отбора показываются все ответственные',
    String(filter.summary),
  );

  await page.click(`.responsible-filter__option:has-text("${other?.full_name}") input`);
  await page.waitForFunction(() => document.querySelectorAll('.client-table tbody tr').length === 1);
  const filtered = await page.evaluate(() => ({
    rows: document.querySelectorAll('.client-table tbody tr').length,
    summary: document.querySelector('.responsible-filter__toggle')?.textContent?.trim() ?? null,
  }));
  check(
    filtered.rows === 1 && filtered.summary === other?.full_name,
    'Отбор по ответственному сужает список и показывает выбранное ФИО',
    `строк ${filtered.rows}, сводка «${filtered.summary}»`,
  );

  await page.click('.responsible-filter__reset');
  await page.waitForFunction(() => document.querySelectorAll('.client-table tbody tr').length === 2);
  check(
    (await page.locator('.responsible-filter__toggle').textContent())?.trim() ===
      'Все ответственные',
    'Кнопка «Сбросить» возвращает всех ответственных',
  );
} finally {
  await browser.close().catch(() => {});
  await server.close().catch(() => {});
}

for (const { ok, title, detail } of results) {
  console.log(`${ok ? 'ок  ' : 'ОШИБКА'} ${title}${detail ? ` — ${detail}` : ''}`);
}

console.log(
  failed === 0
    ? `\nВсе проверки ответственных пройдены (${results.length}).`
    : `\nОшибок: ${failed} из ${results.length}`,
);

for (const suffix of ['', '-wal', '-shm']) {
  rmSync(`${DB_FILE}${suffix}`, { force: true });
}

process.exitCode = failed === 0 ? 0 : 1;
