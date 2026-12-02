/**
 * Аутентификация: пользователи (логин и хэш пароля) и серверные сессии.
 *
 * Начальные пользователи задаются seed-ом при запуске сервера: запись создаётся
 * один раз, повторный запуск дублей не создаёт. Новые пользователи не выбираются
 * ответственным — список ответственных CRM не меняется.
 */

import { randomBytes } from 'node:crypto';

import { getDb } from './db.mjs';
import { hashPassword, verifyPassword } from './passwords.mjs';
import { buildFullName } from './repository.mjs';

/** Начальные пользователи: логин и пароль задаются один раз при первом запуске. */
const INITIAL_USERS = [
  {
    id: 'usr-minich-anton-andreevich',
    last_name: 'Минич',
    first_name: 'Антон',
    middle_name: 'Андреевич',
    login: 'minich',
    password: '111111',
  },
  {
    id: 'usr-nikitin-spartak-sergeevich',
    last_name: 'Никитин',
    first_name: 'Спартак',
    middle_name: 'Сергеевич',
    login: 'nikitin',
    password: '222222',
  },
  {
    id: 'usr-nazarov-maksim-viktorovich',
    last_name: 'Назаров',
    first_name: 'Максим',
    middle_name: 'Викторович',
    login: 'nazarov',
    password: '333333',
  },
  {
    id: 'usr-dikan-vladimir-vladimirovich',
    last_name: 'Дикан',
    first_name: 'Владимир',
    middle_name: 'Владимирович',
    login: 'dikan',
    password: '444444',
    /** Доступ к странице CRM выключен: сделки доступны через комитет и задачи. */
    crm_access: false,
  },
  {
    id: 'usr-morozov-artem-aleksandrovich',
    last_name: 'Морозов',
    first_name: 'Артем',
    middle_name: 'Александрович',
    login: 'morozov',
    password: '555555',
  },
];

/**
 * Начальные пользователи. Идемпотентно: логин и хэш пароля заполняются один раз
 * (у пользователя из старой миграции — тоже), повторный запуск дублей не создаёт.
 */
export function seedInitialUsers() {
  const db = getDb();
  const now = new Date().toISOString();
  for (const user of INITIAL_USERS) {
    const existing = db
      .prepare('SELECT id, login, password_hash FROM users WHERE id = ?')
      .get(user.id);

    if (!existing) {
      db.prepare(
        `INSERT INTO users
           (id, last_name, first_name, middle_name, selectable_as_responsible, created_at, login, password_hash, has_crm_access)
         VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      ).run(
        user.id,
        user.last_name,
        user.first_name,
        user.middle_name,
        now,
        user.login,
        hashPassword(user.password),
        user.crm_access === false ? 0 : 1,
      );
      continue;
    }

    if (existing.login && existing.password_hash) continue;
    db.prepare(
      `UPDATE users
          SET login = COALESCE(login, ?),
              password_hash = COALESCE(password_hash, ?)
        WHERE id = ?`,
    ).run(user.login, hashPassword(user.password), user.id);
  }
}

/** Пользователь для интерфейса: идентификатор, логин, ФИО и признак Service Desk. */
function toAuthUser(row) {
  return {
    id: row.id,
    login: row.login,
    full_name: buildFullName(row),
    has_crm_access: row.has_crm_access !== 0,
    sd_role: row.sd_role ?? 'none',
  };
}

/** Пользователь по логину (без учёта регистра) или null. */
function findUserByLogin(login) {
  const normalized = String(login ?? '').trim();
  if (normalized === '') return null;
  const row = getDb()
    .prepare(
      `SELECT id, last_name, first_name, middle_name, login, password_hash, has_crm_access, sd_role
         FROM users
        WHERE login = ? COLLATE NOCASE`,
    )
    .get(normalized);
  return row ?? null;
}

/**
 * Проверка логина и пароля.
 * @returns {object|null} пользователь или null, если вход неверен
 */
export function authenticate(login, password) {
  const user = findUserByLogin(login);
  if (!user || !verifyPassword(password, user.password_hash)) return null;
  return toAuthUser(user);
}

/** Создаёт серверную сессию пользователя и возвращает её токен. */
export function createSession(userId) {
  const token = randomBytes(32).toString('hex');
  getDb()
    .prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)')
    .run(token, userId, new Date().toISOString());
  return token;
}

/** Пользователь по токену сессии или null. */
export function findSessionUser(token) {
  if (!token) return null;
  const row = getDb()
    .prepare(
      `SELECT u.id, u.last_name, u.first_name, u.middle_name, u.login, u.has_crm_access, u.sd_role
         FROM sessions s
         JOIN users u ON u.id = s.user_id
        WHERE s.token = ?`,
    )
    .get(token);
  return row ? toAuthUser(row) : null;
}

/** Завершает сессию (выход из системы). */
export function deleteSession(token) {
  if (!token) return;
  getDb().prepare('DELETE FROM sessions WHERE token = ?').run(token);
}
