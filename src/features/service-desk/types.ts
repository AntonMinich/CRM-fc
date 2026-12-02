/**
 * Service Desk: модели интерфейса и ответы сервера.
 * Контракт повторяет остальные разделы: сервер — snake_case, интерфейс — camelCase.
 */

/** Признак «Service Desk» пользователя. */
export type ServiceDeskRole = 'none' | 'it' | 'full';

/** Пользователь в настройках Service Desk. */
export interface ServiceDeskUser {
  id: string;
  fullName: string;
  sdRole: ServiceDeskRole;
}

/** Ответ сервера: пользователь с признаком «Service Desk». */
export interface ServiceDeskUserDto {
  id: string;
  full_name: string;
  sd_role: ServiceDeskRole;
}
