/** Модели раздела «Мои заметки»: стикеры и карточки бэклога. */

export interface StickerDto {
  id: string;
  text: string;
  content: string | null;
  font_size: number;
  color: string;
  style: string;
  width: number;
  height: number;
  x: number;
  y: number;
  hidden: boolean;
  created_at: string;
  updated_at: string;
}

export interface Sticker {
  id: string;
  text: string;
  /** HTML форматированного текста: B/I и размер фрагмента в em. */
  content: string | null;
  fontSize: number;
  color: string;
  /** Стиль оформления: приглушённая «пастель» или яркий «неон». */
  style: string;
  width: number;
  height: number;
  x: number;
  y: number;
  hidden: boolean;
  createdAt: string;
  updatedAt: string;
}

export type BacklogType = 'idea' | 'perspective';
export type BacklogFilter = 'active' | 'converted';

export interface BacklogCardDto {
  id: string;
  title: string;
  description: string | null;
  type: BacklogType;
  task_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface BacklogCard {
  id: string;
  title: string;
  description: string | null;
  type: BacklogType;
  taskId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Поля стикера, которые можно менять частично. */
export interface StickerPatch {
  text?: string;
  content?: string | null;
  font_size?: number;
  color?: string;
  style?: string;
  width?: number;
  height?: number;
  x?: number;
  y?: number;
  hidden?: boolean;
}

export interface BacklogPayload {
  title?: string;
  description?: string | null;
  type?: BacklogType;
}