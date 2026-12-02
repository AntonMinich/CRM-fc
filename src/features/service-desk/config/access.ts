/**
 * Доступ Service Desk на клиенте: администратор раздела — тот же пользователь,
 * что руководитель раздела задач (проверка прав дублируется на сервере).
 */

export const SERVICE_DESK_ADMIN_USER_ID = 'usr-minich-anton-andreevich';

/** Пользователь — администратор Service Desk. */
export function isServiceDeskAdmin(userId: string | null | undefined): boolean {
  return userId === SERVICE_DESK_ADMIN_USER_ID;
}
