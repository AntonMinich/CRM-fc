/** Запросы к API «Мои заметки». */

import type {
  BacklogCard,
  BacklogCardDto,
  BacklogFilter,
  BacklogPayload,
  Sticker,
  StickerDto,
  StickerPatch,
} from '../types';

import { DEFAULT_STICKER_STYLE } from '../config/stickerStyles';

class NotesApiError extends Error {
  status: number;
  fieldErrors: Record<string, string> | null;

  constructor(status: number, message: string, fieldErrors: Record<string, string> | null) {
    super(message);
    this.name = 'NotesApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api/notes${path}`, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers ?? {}),
    },
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const body = payload as {
      error?: { message?: string; fieldErrors?: Record<string, string> };
    } | null;
    throw new NotesApiError(
      response.status,
      body?.error?.message ?? 'Ошибка сервера',
      body?.error?.fieldErrors ?? null,
    );
  }
  return payload as T;
}

function toSticker(dto: StickerDto): Sticker {
  return {
    id: dto.id,
    text: dto.text ?? '',
    content: dto.content ?? null,
    fontSize: dto.font_size,
    color: dto.color,
    style: dto.style ?? DEFAULT_STICKER_STYLE,
    width: dto.width,
    height: dto.height,
    x: dto.x,
    y: dto.y,
    hidden: dto.hidden === true,
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
  };
}

function toBacklogCard(dto: BacklogCardDto): BacklogCard {
  return {
    id: dto.id,
    title: dto.title,
    description: dto.description ?? null,
    type: dto.type,
    taskId: dto.task_id ?? null,
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
  };
}

export async function fetchStickers(signal?: AbortSignal): Promise<Sticker[]> {
  const dto = await request<{ items: StickerDto[] }>('/stickers', { signal });
  return (dto.items ?? []).map(toSticker);
}

export async function createSticker(signal?: AbortSignal): Promise<Sticker> {
  const dto = await request<StickerDto>('/stickers', { method: 'POST', signal });
  return toSticker(dto);
}

export async function updateSticker(id: string, patch: StickerPatch): Promise<Sticker> {
  const dto = await request<StickerDto>(`/stickers/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return toSticker(dto);
}

export async function deleteSticker(id: string): Promise<void> {
  await request(`/stickers/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function fetchBacklog(
  filter: BacklogFilter,
  signal?: AbortSignal,
): Promise<BacklogCard[]> {
  const dto = await request<{ items: BacklogCardDto[] }>(`/backlog?filter=${filter}`, { signal });
  return (dto.items ?? []).map(toBacklogCard);
}

export async function createBacklogCard(payload: BacklogPayload): Promise<BacklogCard> {
  const dto = await request<BacklogCardDto>('/backlog', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return toBacklogCard(dto);
}

export async function updateBacklogCard(
  id: string,
  payload: BacklogPayload,
): Promise<BacklogCard> {
  const dto = await request<BacklogCardDto>(`/backlog/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return toBacklogCard(dto);
}

export async function deleteBacklogCard(id: string): Promise<void> {
  await request(`/backlog/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function convertBacklogCard(id: string, taskId: string): Promise<BacklogCard> {
  const dto = await request<BacklogCardDto>(`/backlog/${encodeURIComponent(id)}/convert`, {
    method: 'POST',
    body: JSON.stringify({ task_id: taskId }),
  });
  return toBacklogCard(dto);
}

export { NotesApiError };