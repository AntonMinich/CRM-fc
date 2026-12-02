/**
 * Набор иконок направлений Service Desk: ключи из общего набора иконок проекта.
 */

import type { ReactNode } from 'react';

import { CommitteeIcon } from '../../../components/icons/CommitteeIcon';
import { CrmIcon } from '../../../components/icons/CrmIcon';
import { DictionariesIcon } from '../../../components/icons/DictionariesIcon';
import { HomeIcon } from '../../../components/icons/HomeIcon';
import { InfoIcon } from '../../../components/icons/InfoIcon';
import { NotesIcon } from '../../../components/icons/NotesIcon';
import { OpenCardIcon } from '../../../components/icons/OpenCardIcon';
import { ServiceDeskIcon } from '../../../components/icons/ServiceDeskIcon';
import { TasksIcon } from '../../../components/icons/TasksIcon';

/** Иконки направлений: ключ, подпись и компонент. */
export const DIRECTION_ICONS: { key: string; label: string; Icon: () => ReactNode }[] = [
  { key: 'service-desk', label: 'Поддержка', Icon: ServiceDeskIcon },
  { key: 'card', label: 'Документ', Icon: OpenCardIcon },
  { key: 'crm', label: 'CRM', Icon: CrmIcon },
  { key: 'tasks', label: 'Задачи', Icon: TasksIcon },
  { key: 'home', label: 'Кабинет', Icon: HomeIcon },
  { key: 'dictionaries', label: 'Справочники', Icon: DictionariesIcon },
  { key: 'notes', label: 'Заметки', Icon: NotesIcon },
  { key: 'committee', label: 'Комитет', Icon: CommitteeIcon },
  { key: 'info', label: 'Прочее', Icon: InfoIcon },
];

/** Иконка направления по ключу: неизвестный ключ показывается как «Прочее». */
export function DirectionIcon({ icon }: { icon: string }) {
  const found = DIRECTION_ICONS.find((item) => item.key === icon) ?? DIRECTION_ICONS[DIRECTION_ICONS.length - 1];
  const Icon = found.Icon;
  return <Icon />;
}
