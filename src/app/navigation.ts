/** Разделы оболочки: CRM, Service Desk, «Мои задачи» и «Мои заметки». */

export type SectionId =
  | 'home'
  | 'crm'
  | 'service-desk'
  | 'tasks'
  | 'notes'
  | 'committees'
  | 'dictionaries';

export interface Section {
  id: SectionId;
  /** Маршрут раздела. */
  path: string;
  /** Подпись в меню. */
  label: string;
  /** Заголовок верхней панели. */
  title: string;
}

export const SECTIONS: readonly Section[] = [
  { id: 'home', path: '/home', label: 'Главная', title: 'Главная' },
  { id: 'crm', path: '/crm', label: 'CRM', title: 'CRM' },
  { id: 'service-desk', path: '/service-desk', label: 'Service Desk', title: 'Service Desk' },
  { id: 'tasks', path: '/tasks', label: 'Мои задачи', title: 'Мои задачи' },
  { id: 'committees', path: '/committees', label: 'Комитет', title: 'Комитет' },
  { id: 'notes', path: '/notes', label: 'Мои заметки', title: 'Мои заметки' },
  { id: 'dictionaries', path: '/dictionaries', label: 'Справочники', title: 'Справочники' },
];

/** Корень приложения ведёт на «Главную». */
export const DEFAULT_SECTION_PATH = '/home';

export function getSection(id: SectionId): Section {
  const section = SECTIONS.find((item) => item.id === id);
  if (!section) {
    throw new Error(`Неизвестный раздел: ${id}`);
  }
  return section;
}
