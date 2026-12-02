/**
 * Проверки доступа Service Desk: единственное место с правилами видимости.
 *
 * Администратор раздела — пользователь SERVICE_DESK_ADMIN_USER_ID (тот же
 * пользователь, что руководитель раздела задач). Новых признаков и ролей у
 * пользователя не добавляется.
 */

/** Администратор Service Desk: справочники и просмотр всех заявок. */
export const SERVICE_DESK_ADMIN_USER_ID = 'usr-minich-anton-andreevich';

/** Идентификатор пользователя: принимается и строка, и объект с полем id. */
function userIdOf(user) {
  if (!user) return null;
  if (typeof user === 'string') return user;
  return user.id ?? null;
}

/** Пользователь — администратор Service Desk. */
export function isServiceDeskAdmin(user) {
  return userIdOf(user) === SERVICE_DESK_ADMIN_USER_ID;
}

/**
 * Видимость заявки: инициатор видит созданные им заявки, администратор — все.
 * Используется списком, карточкой по прямой ссылке и ссылками на вложения.
 */
export function canViewTicket(user, ticket) {
  const userId = userIdOf(user);
  if (!userId || !ticket) return false;
  if (isServiceDeskAdmin(userId)) return true;
  return ticket.initiator_user_id === userId;
}

/** Справочники Service Desk: доступны только администратору. */
export function canManageDictionaries(user) {
  return isServiceDeskAdmin(user);
}
