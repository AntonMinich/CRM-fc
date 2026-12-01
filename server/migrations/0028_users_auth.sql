-- 0028_users_auth.sql
-- Вход в систему: у пользователя появляются логин и хэш пароля, добавляются сессии.
-- Пароли хранятся только хэшем (bcrypt); начальные логины и пароли задаёт seed
-- при запуске сервера — открытых паролей в базе нет.

ALTER TABLE users ADD COLUMN login TEXT;
ALTER TABLE users ADD COLUMN password_hash TEXT;

-- Логин уникален без учёта регистра.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_login ON users (login COLLATE NOCASE);

-- Серверные сессии: cookie хранит только случайный токен.
CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);
