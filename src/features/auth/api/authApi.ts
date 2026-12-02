/**
 * Обращение к API аутентификации.
 *
 * Сессия хранится в httpOnly-cookie: браузер отправляет её автоматически,
 * приложение токен нигде не сохраняет. При 401 от любого запроса API
 * срабатывает обработчик `setUnauthorizedHandler` — интерфейс уходит на вход.
 */

const API_BASE = '/api';

/** Признак «Service Desk» пользователя. */
export type ServiceDeskRole = 'none' | 'it' | 'full';

/** Текущий пользователь для интерфейса. */
export interface AuthUser {
  id: string;
  login: string;
  fullName: string;
  /** Доступ к странице CRM: без него пункт меню и раздел скрыты. */
  hasCrmAccess: boolean;
  /** Признак «Service Desk»: «Настройки Service Desk» доступны при `full`. */
  sdRole: ServiceDeskRole;
}

interface AuthUserDto {
  id: string;
  login: string;
  full_name: string;
  has_crm_access: boolean;
  sd_role?: ServiceDeskRole;
}

/** Ошибка обращения к API аутентификации. */
export class AuthError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
  }
}

function toUser(dto: AuthUserDto): AuthUser {
  return {
    id: dto.id,
    login: dto.login,
    fullName: dto.full_name,
    hasCrmAccess: dto.has_crm_access === true,
    sdRole: dto.sd_role === 'it' || dto.sd_role === 'full' ? dto.sd_role : 'none',
  };
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      headers: { Accept: 'application/json', ...(init.headers ?? {}) },
      ...init,
    });
  } catch {
    throw new AuthError(0, 'Нет связи с сервером');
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
    const message = (payload as { error?: { message?: string } } | null)?.error?.message;
    throw new AuthError(response.status, message ?? 'Ошибка сервера');
  }

  return payload as T;
}

/** Вход по логину и паролю. */
export async function login(loginValue: string, password: string): Promise<AuthUser> {
  const dto = await request<AuthUserDto>('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: loginValue, password }),
  });
  return toUser(dto);
}

/** Текущий пользователь или null, если сессии нет. */
export async function fetchCurrentUser(signal?: AbortSignal): Promise<AuthUser | null> {
  try {
    return toUser(await request<AuthUserDto>('/auth/me', { signal }));
  } catch (error) {
    if (error instanceof AuthError && error.status === 401) return null;
    throw error;
  }
}

/** Выход: сессия завершается на сервере. */
export async function logout(): Promise<void> {
  await request<{ ok: boolean }>('/auth/logout', { method: 'POST' });
}

/** Обработчик 401: интерфейс переходит на страницу входа. */
let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

let interceptorInstalled = false;

/**
 * Перехват 401 от запросов API: сессия истекла — показываем вход.
 * Устанавливается один раз на приложение.
 */
export function installUnauthorizedInterceptor(): void {
  if (interceptorInstalled) return;
  interceptorInstalled = true;
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await originalFetch(input, init);
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (
      response.status === 401 &&
      url.includes('/api/') &&
      !url.includes('/api/auth/login')
    ) {
      unauthorizedHandler?.();
    }
    return response;
  };
}
