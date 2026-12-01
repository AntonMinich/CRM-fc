/**
 * Хэширование паролей: bcrypt (библиотека bcryptjs).
 * Открытый пароль не сохраняется и не логируется — только хэш.
 */

import bcrypt from 'bcryptjs';

/** Число раундов bcrypt. */
const ROUNDS = 10;

/** Хэш пароля для хранения. */
export function hashPassword(password) {
  return bcrypt.hashSync(String(password), ROUNDS);
}

/** Проверка пароля по сохранённому хэшу. */
export function verifyPassword(password, hash) {
  if (!hash) return false;
  return bcrypt.compareSync(String(password), hash);
}
