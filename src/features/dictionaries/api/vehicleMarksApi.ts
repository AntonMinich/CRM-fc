/**
 * Клиентская часть обращений к справочнику марок и моделей предмета лизинга.
 * Контракт общий: сервер — snake_case, интерфейс — camelCase.
 */

import { DictionaryApiError } from './dictionariesApi';

const API_BASE = '/api';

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

/** Марка предмета лизинга. */
export interface VehicleMark {
  id: string;
  name: string;
}

/** Модель марки предмета лизинга. */
export interface VehicleModel {
  id: string;
  name: string;
  markId: string;
}

interface VehicleMarkDto {
  id: string;
  name: string;
}

interface VehicleModelDto {
  id: string;
  name: string;
  mark_id: string;
}

function toMark(dto: VehicleMarkDto): VehicleMark {
  return { id: dto.id, name: dto.name };
}

function toModel(dto: VehicleModelDto): VehicleModel {
  return { id: dto.id, name: dto.name, markId: dto.mark_id };
}

/** Марки с поиском по части наименования (без учёта регистра). */
export async function fetchVehicleMarks(
  search = '',
  signal?: AbortSignal,
): Promise<VehicleMark[]> {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  const query = params.toString();
  const dto = await request<{ items: VehicleMarkDto[] }>(
    `/vehicle-marks${query ? `?${query}` : ''}`,
    { signal },
  );
  return (dto.items ?? []).map(toMark);
}

/** Модели выбранной марки с поиском по части наименования. */
export async function fetchVehicleModels(
  markId: string,
  search = '',
  signal?: AbortSignal,
): Promise<VehicleModel[]> {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  const query = params.toString();
  const dto = await request<{ items: VehicleModelDto[] }>(
    `/vehicle-marks/${encodeURIComponent(markId)}/models${query ? `?${query}` : ''}`,
    { signal },
  );
  return (dto.items ?? []).map(toModel);
}

export async function createVehicleMark(name: string, signal?: AbortSignal): Promise<VehicleMark> {
  const dto = await request<VehicleMarkDto>('/vehicle-marks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
    signal,
  });
  return toMark(dto);
}

export async function renameVehicleMark(
  id: string,
  name: string,
  signal?: AbortSignal,
): Promise<VehicleMark> {
  const dto = await request<VehicleMarkDto>(`/vehicle-marks/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
    signal,
  });
  return toMark(dto);
}

export async function deleteVehicleMark(id: string, signal?: AbortSignal): Promise<void> {
  await request<{ id: string }>(`/vehicle-marks/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    signal,
  });
}

export async function createVehicleModel(
  markId: string,
  name: string,
  signal?: AbortSignal,
): Promise<VehicleModel> {
  const dto = await request<VehicleModelDto>(
    `/vehicle-marks/${encodeURIComponent(markId)}/models`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
      signal,
    },
  );
  return toModel(dto);
}

export async function renameVehicleModel(
  id: string,
  name: string,
  signal?: AbortSignal,
): Promise<VehicleModel> {
  const dto = await request<VehicleModelDto>(`/vehicle-models/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
    signal,
  });
  return toModel(dto);
}

export async function deleteVehicleModel(id: string, signal?: AbortSignal): Promise<void> {
  await request<{ id: string }>(`/vehicle-models/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    signal,
  });
}
