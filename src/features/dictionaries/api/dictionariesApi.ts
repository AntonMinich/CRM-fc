/**
 * Клиентская часть обращений к API справочников.
 * Контракт общий: сервер — snake_case, интерфейс — camelCase.
 */

const API_BASE = '/api';

/** Ошибка запроса: статус и ошибки полей. */
export class DictionaryApiError extends Error {
  readonly status: number;
  readonly fieldErrors: Record<string, string> | null;

  constructor(status: number, message: string, fieldErrors: Record<string, string> | null = null) {
    super(message);
    this.name = 'DictionaryApiError';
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
    throw new DictionaryApiError(0, 'Нет связи с сервером');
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
    throw new DictionaryApiError(
      response.status,
      body.error?.message ?? 'Ошибка сервера',
      body.error?.fieldErrors ?? null,
    );
  }

  return payload as T;
}

/** Справочник. */
export interface Dictionary {
  id: string;
  code: string;
  title: string;
}

/** Значение справочника; `isActive = false` — удалённое (деактивированное). */
export interface DictionaryValue {
  id: string;
  value: string;
  isActive: boolean;
}

interface DictionaryDto {
  id: string;
  code: string;
  title: string;
}

interface DictionaryValueDto {
  id: string;
  value: string;
  is_active: boolean;
}

function toValue(dto: DictionaryValueDto): DictionaryValue {
  return { id: dto.id, value: dto.value, isActive: dto.is_active };
}

/** Список справочников. */
export async function fetchDictionaries(signal?: AbortSignal): Promise<Dictionary[]> {
  const dto = await request<{ items: DictionaryDto[] }>('/dictionaries', { signal });
  return (dto.items ?? []).map((item) => ({ id: item.id, code: item.code, title: item.title }));
}

/**
 * Значения справочника. `includeInactive` нужен карточке сделки: деактивированное
 * значение остаётся отображаемым в старых сделках.
 */
export async function fetchDictionaryValues(
  code: string,
  options: { includeInactive?: boolean } = {},
  signal?: AbortSignal,
): Promise<DictionaryValue[]> {
  const params = new URLSearchParams();
  if (options.includeInactive) params.set('includeInactive', 'true');
  const query = params.toString();
  const dto = await request<{ items: DictionaryValueDto[] }>(
    `/dictionaries/${encodeURIComponent(code)}/values${query ? `?${query}` : ''}`,
    { signal },
  );
  return (dto.items ?? []).map(toValue);
}

export async function createDictionaryValue(
  code: string,
  value: string,
  signal?: AbortSignal,
): Promise<DictionaryValue> {
  const dto = await request<DictionaryValueDto>(
    `/dictionaries/${encodeURIComponent(code)}/values`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value }),
      signal,
    },
  );
  return toValue(dto);
}

export async function renameDictionaryValue(
  code: string,
  id: string,
  value: string,
  signal?: AbortSignal,
): Promise<DictionaryValue> {
  const dto = await request<DictionaryValueDto>(
    `/dictionaries/${encodeURIComponent(code)}/values/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value }),
      signal,
    },
  );
  return toValue(dto);
}

/** Удаление — деактивация значения: из выбора пропадает, в сделках остаётся. */
export async function deleteDictionaryValue(
  code: string,
  id: string,
  signal?: AbortSignal,
): Promise<void> {
  await request<{ id: string; is_active: boolean }>(
    `/dictionaries/${encodeURIComponent(code)}/values/${encodeURIComponent(id)}`,
    { method: 'DELETE', signal },
  );
}
