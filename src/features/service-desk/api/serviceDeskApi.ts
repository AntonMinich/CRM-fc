/**
 * Клиентская часть обращений к API Service Desk.
 * Контракт повторяет остальные разделы: сервер — snake_case, интерфейс — camelCase.
 */

import type { ServiceDeskRole, ServiceDeskUser, ServiceDeskUserDto } from '../types';

const API_BASE = '/api';

/** Ошибка запроса: статус и ошибки полей. */
export class ServiceDeskApiError extends Error {
  readonly status: number;
  readonly fieldErrors: Record<string, string> | null;

  constructor(status: number, message: string, fieldErrors: Record<string, string> | null = null) {
    super(message);
    this.name = 'ServiceDeskApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      headers: { Accept: 'application/json', ...(init.headers ?? {}) },
      ...init,
    });
  } catch {
    throw new ServiceDeskApiError(0, 'Нет связи с сервером');
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const body = (payload ?? {}) as {
      error?: { message?: string; fieldErrors?: Record<string, string> };
    };
    throw new ServiceDeskApiError(
      response.status,
      body.error?.message ?? 'Ошибка сервера',
      body.error?.fieldErrors ?? null,
    );
  }

  return payload as T;
}

/** Ответ сервера -> модель интерфейса. */
function toServiceDeskUser(dto: ServiceDeskUserDto): ServiceDeskUser {
  return {
    id: dto.id,
    fullName: dto.full_name,
    sdRole: dto.sd_role === 'it' || dto.sd_role === 'full' ? dto.sd_role : 'none',
  };
}

/** Пользователи с признаком «Service Desk»: доступно при полном доступе. */
export async function fetchServiceDeskUsers(signal?: AbortSignal): Promise<ServiceDeskUser[]> {
  const dto = await request<{ items: ServiceDeskUserDto[] }>('/service-desk/users', { signal });
  return (dto.items ?? []).map(toServiceDeskUser);
}

/** Смена признака «Service Desk» пользователя. */
export async function updateServiceDeskUser(
  userId: string,
  role: ServiceDeskRole,
  signal?: AbortSignal,
): Promise<ServiceDeskUser> {
  const dto = await request<ServiceDeskUserDto>(
    `/service-desk/users/${encodeURIComponent(userId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sd_role: role }),
      signal,
    },
  );
  return toServiceDeskUser(dto);
}
