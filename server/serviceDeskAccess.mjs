/**
 * Проверки доступа Service Desk: единственное место с правилами видимости.
 *
 * Администратор раздела — пользователь SERVICE_DESK_ADMIN_USER_ID (управляет
 * справочниками). Руководители SERVICE_DESK_MANAGER_USER_IDS видят все заявки
 * и задают у них тип запроса. Новых признаков и ролей у пользователя не
 * добавляется — это фиксированный список.
 */

/** Администратор Service Desk: управляет справочниками раздела. */
export const SERVICE_DESK_ADMIN_USER_ID = 'usr-minich-anton-andreevich';

/** Руководители Service Desk: видят все заявки и задают тип запроса. */
export const SERVICE_DESK_MANAGER_USER_IDS = [
  'usr-minich-anton-andreevich',
  'usr-nikitin-spartak-sergeevich',
];

/** Идентификатор пользователя: принимается и строка, и объект с полем id. */
function userIdOf(user) {
  if (!user) return null;
  if (typeof user === 'string') return user;
  return user.id ?? null;
}

/** Пользователь — администратор Service Desk (управляет справочниками). */
export function isServiceDeskAdmin(user) {
  return userIdOf(user) === SERVICE_DESK_ADMIN_USER_ID;
}

/** Пользователь — руководитель Service Desk: видит все заявки. */
export function isServiceDeskManager(user) {
  return SERVICE_DESK_MANAGER_USER_IDS.includes(userIdOf(user));
}

/**
 * Видимость заявки: инициатор видит созданные им заявки, исполнитель и
 * наблюдатели — заявки, к которым причастны, руководитель — все.
 * Используется списком, карточкой по прямой ссылке и ссылками на вложения.
 */
export function canViewTicket(user, ticket) {
  const userId = userIdOf(user);
  if (!userId || !ticket) return false;
  if (isServiceDeskManager(userId)) return true;
  if (ticket.initiator_user_id === userId) return true;
  if (ticket.assignee_user_id === userId) return true;
  if (Array.isArray(ticket.observer_user_ids) && ticket.observer_user_ids.includes(userId)) {
    return true;
  }
  return false;
}

/** Справочники Service Desk: доступны только администратору. */
export function canManageDictionaries(user) {
  return isServiceDeskAdmin(user);
}

/** Проекты Service Desk: доступны тем, кто видит все заявки (руководителям). */
export function canManageProjects(user) {
  return isServiceDeskManager(user);
}
