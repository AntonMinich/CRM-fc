/**
 * Проверка входа в систему: успешный вход, неверный пароль, 401 без сессии, выход.
 * Запуск: npm run check:auth
 *
 * Сервер поднимается на временной базе, запросы идут реальными HTTP-запросами.
 */

import { rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DB_FILE = join(PROJECT_ROOT, 'data', `_check-auth-${process.pid}.db`);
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

/** Cookie сессии из ответа входа. */
function sessionCookieOf(response) {
  const header = response.headers.get('set-cookie') ?? '';
  const match = /fincode_session=([^;]*)/.exec(header);
  return match ? `fincode_session=${match[1]}` : null;
}

async function login(base, login, password) {
  const response = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login, password }),
  });
  const payload = await response.json().catch(() => null);
  return { status: response.status, payload, cookie: sessionCookieOf(response) };
}

async function api(base, method, path, { cookie, body } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => null);
  return { status: response.status, payload };
}

const app = await startAppServer({ port: 0, staticDir: null });
const base = app.url;

try {
  // --- Вход без сессии ------------------------------------------------------
  const anonymous = await api(base, 'GET', '/api/users');
  check(anonymous.status === 401, 'Без сессии запрос API возвращает 401', `статус ${anonymous.status}`);

  // --- Неверный пароль ------------------------------------------------------
  const wrong = await login(base, 'minich', 'wrong-password');
  check(
    wrong.status === 401 && wrong.payload?.error?.message === 'Неверный логин или пароль',
    'Неверный пароль: общее сообщение без уточнения',
    `${wrong.status} ${wrong.payload?.error?.message}`,
  );
  const wrongLogin = await login(base, 'unknown-user', '111111');
  check(
    wrongLogin.status === 401 && wrongLogin.payload?.error?.message === 'Неверный логин или пароль',
    'Неверный логин: то же общее сообщение',
    `${wrongLogin.status} ${wrongLogin.payload?.error?.message}`,
  );

  // --- Успешный вход (логин не зависит от регистра) -------------------------
  const ok = await login(base, 'MINICH', '111111');
  check(
    ok.status === 200 &&
      ok.payload?.full_name === 'Минич Антон Андреевич' &&
      ok.payload?.login === 'minich',
    'Успешный вход: ФИО и логин текущего пользователя',
    `${ok.status} ${ok.payload?.full_name}`,
  );
  check(Boolean(ok.cookie), 'Вход выдаёт сессионную cookie', String(ok.cookie));

  const me = await api(base, 'GET', '/api/auth/me', { cookie: ok.cookie });
  check(
    me.status === 200 && me.payload?.login === 'minich' && me.payload?.full_name === 'Минич Антон Андреевич',
    'GET /api/auth/me возвращает текущего пользователя',
    `${me.status} ${me.payload?.login}`,
  );

  const authorized = await api(base, 'GET', '/api/users', { cookie: ok.cookie });
  check(authorized.status === 200, 'С сессией запрос API проходит', `статус ${authorized.status}`);

  // --- Пароли хранятся только хэшем ----------------------------------------
  const db = new DatabaseSync(DB_FILE);
  const stored = db
    .prepare('SELECT login, password_hash FROM users WHERE login = ?')
    .get('minich');
  db.close();
  check(
    typeof stored?.password_hash === 'string' &&
      stored.password_hash.startsWith('$2') &&
      stored.password_hash !== '111111',
    'Пароль хранится хэшем bcrypt, а не открытым текстом',
    String(stored?.password_hash),
  );

  // --- Выход ----------------------------------------------------------------
  const logout = await api(base, 'POST', '/api/auth/logout', { cookie: ok.cookie });
  check(logout.status === 200, 'Выход отвечает 200', `статус ${logout.status}`);
  const afterLogout = await api(base, 'GET', '/api/auth/me', { cookie: ok.cookie });
  check(
    afterLogout.status === 401,
    'После выхода сессия больше не действует',
    `статус ${afterLogout.status}`,
  );
} finally {
  await app.close();
}

for (const { ok, title, detail } of results) {
  console.log(`${ok ? 'ок  ' : 'ОШИБКА'} ${title}${detail ? ` — ${detail}` : ''}`);
}

console.log(
  failed === 0
    ? `\nВсе проверки входа пройдены (${results.length}).`
    : `\nОшибок: ${failed} из ${results.length}`,
);

for (const suffix of ['', '-wal', '-shm']) {
  rmSync(`${DB_FILE}${suffix}`, { force: true });
}

process.exitCode = failed === 0 ? 0 : 1;
