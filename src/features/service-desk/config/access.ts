/**
 * Доступ Service Desk на клиенте: администратор раздела управляет справочниками,
 * руководители видят все заявки и задают тип запроса (проверка дублируется на
 * сервере).
 */

export const SERVICE_DESK_ADMIN_USER_ID = 'usr-minich-anton-andreevich';

/** Руководители Service Desk: видят все заявки и задают тип запроса. */
export const SERVICE_DESK_MANAGER_USER_IDS = [
  'usr-minich-anton-andreevich',
  'usr-nikitin-spartak-sergeevich',
];

/** Пользователь — администратор Service Desk. */
export function isServiceDeskAdmin(userId: string | null | undefined): boolean {
  return userId === SERVICE_DESK_ADMIN_USER_ID;
}

/** Пользователь — руководитель Service Desk: видит все заявки. */
export function isServiceDeskManager(userId: string | null | undefined): boolean {
  return userId != null && SERVICE_DESK_MANAGER_USER_IDS.includes(userId);
}
