/**
 * Запросы раздела Service Desk.
 *
 * Этап 1: пользователи и признак «Service Desk». Дальше модуль растёт
 * справочниками, календарём, проектами и заявками.
 */

import { getDb } from './db.mjs';
import { listUsers } from './repository.mjs';

/** Значения признака «Service Desk». */
export const SERVICE_DESK_ROLES = ['none', 'it', 'full'];

/** Пользователи системы с признаком «Service Desk». */
export function listServiceDeskUsers() {
  return listUsers({ onlySelectable: false }).map((user) => ({
    id: user.id,
    full_name: user.full_name,
    sd_role: user.sd_role,
  }));
}

/** Смена признака «Service Desk» пользователя. */
export function setServiceDeskRole(userId, role) {
  const result = getDb().prepare('UPDATE users SET sd_role = ? WHERE id = ?').run(role, userId);
  if (result.changes === 0) return null;
  return listServiceDeskUsers().find((user) => user.id === userId) ?? null;
}
