/**
 * Набор иконок направлений Service Desk: 30 контурных иконок.
 * Первые десять — иконки проекта, остальные нарисованы в том же стиле
 * (20×20, штрих 1.5, цвет — currentColor).
 */

import type { ReactNode } from 'react';

import { ChevronIcon } from '../../../components/icons/ChevronIcon';
import { CommitteeIcon } from '../../../components/icons/CommitteeIcon';
import { CrmIcon } from '../../../components/icons/CrmIcon';
import { DictionariesIcon } from '../../../components/icons/DictionariesIcon';
import { HomeIcon } from '../../../components/icons/HomeIcon';
import { InfoIcon } from '../../../components/icons/InfoIcon';
import { NotesIcon } from '../../../components/icons/NotesIcon';
import { OpenCardIcon } from '../../../components/icons/OpenCardIcon';
import { ServiceDeskIcon } from '../../../components/icons/ServiceDeskIcon';
import { TasksIcon } from '../../../components/icons/TasksIcon';

/** Обёртка иконки: те же параметры, что у иконок проекта. */
function Svg({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

/** Иконки направлений: ключ, подпись и отрисовка. */
export const DIRECTION_ICONS: { key: string; label: string; render: () => ReactNode }[] = [
  { key: 'service-desk', label: 'Поддержка', render: () => <ServiceDeskIcon /> },
  { key: 'card', label: 'Документ', render: () => <OpenCardIcon /> },
  { key: 'crm', label: 'CRM', render: () => <CrmIcon /> },
  { key: 'tasks', label: 'Задачи', render: () => <TasksIcon /> },
  { key: 'home', label: 'Кабинет', render: () => <HomeIcon /> },
  { key: 'dictionaries', label: 'Справочники', render: () => <DictionariesIcon /> },
  { key: 'notes', label: 'Заметки', render: () => <NotesIcon /> },
  { key: 'committee', label: 'Комитет', render: () => <CommitteeIcon /> },
  { key: 'info', label: 'Информация', render: () => <InfoIcon /> },
  { key: 'chevron', label: 'Стрелка', render: () => <ChevronIcon /> },
  {
    key: 'computer',
    label: 'Компьютер',
    render: () => (
      <Svg>
        <rect x="2.5" y="4" width="15" height="10" rx="1.5" />
        <path d="M7.5 17h5M10 14v3" />
      </Svg>
    ),
  },
  {
    key: 'printer',
    label: 'Принтер',
    render: () => (
      <Svg>
        <path d="M6 8V3.5h8V8" />
        <rect x="3" y="8" width="14" height="6" rx="1.5" />
        <path d="M6 12h8v4.5H6z" />
      </Svg>
    ),
  },
  {
    key: 'phone',
    label: 'Телефон',
    render: () => (
      <Svg>
        <rect x="6" y="2.5" width="8" height="15" rx="1.5" />
        <path d="M9 15.5h2" />
      </Svg>
    ),
  },
  {
    key: 'network',
    label: 'Сеть',
    render: () => (
      <Svg>
        <circle cx="10" cy="4.5" r="2" />
        <circle cx="4.5" cy="15" r="2" />
        <circle cx="15.5" cy="15" r="2" />
        <path d="M10 6.5v3.5M4.5 13v-1.5a1.5 1.5 0 0 1 1.5-1.5h8a1.5 1.5 0 0 1 1.5 1.5V13" />
      </Svg>
    ),
  },
  {
    key: 'database',
    label: 'База данных',
    render: () => (
      <Svg>
        <ellipse cx="10" cy="5" rx="6" ry="2.5" />
        <path d="M4 5v10c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V5" />
        <path d="M4 10c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5" />
      </Svg>
    ),
  },
  {
    key: 'server',
    label: 'Сервер',
    render: () => (
      <Svg>
        <rect x="3" y="3" width="14" height="6" rx="1.5" />
        <rect x="3" y="11" width="14" height="6" rx="1.5" />
        <path d="M6 6h.01M6 14h.01" />
      </Svg>
    ),
  },
  {
    key: 'cloud',
    label: 'Облако',
    render: () => (
      <Svg>
        <path d="M6.5 15.5h7a3.5 3.5 0 0 0 .4-7 4.5 4.5 0 0 0-8.7.9 3.3 3.3 0 0 0 1.3 6.1Z" />
      </Svg>
    ),
  },
  {
    key: 'shield',
    label: 'Защита',
    render: () => (
      <Svg>
        <path d="M10 2.5 4.5 4.5v5c0 4 2.4 6.6 5.5 8 3.1-1.4 5.5-4 5.5-8v-5L10 2.5Z" />
        <path d="m7.5 10 1.8 1.8 3.2-3.6" />
      </Svg>
    ),
  },
  {
    key: 'key',
    label: 'Доступ',
    render: () => (
      <Svg>
        <circle cx="7" cy="7" r="3.5" />
        <path d="m9.5 9.5 7 7M14 14l1.5-1.5M16.5 16.5 18 15" />
      </Svg>
    ),
  },
  {
    key: 'user',
    label: 'Пользователь',
    render: () => (
      <Svg>
        <circle cx="10" cy="6.5" r="3" />
        <path d="M4.5 17v-1.5A4.5 4.5 0 0 1 9 11h2a4.5 4.5 0 0 1 4.5 4.5V17" />
      </Svg>
    ),
  },
  {
    key: 'users',
    label: 'Сотрудники',
    render: () => (
      <Svg>
        <circle cx="7.5" cy="7" r="2.5" />
        <path d="M3 16v-1.2A3.8 3.8 0 0 1 6.8 11h1.4A3.8 3.8 0 0 1 12 14.8V16" />
        <path d="M13 5.2a2.5 2.5 0 0 1 0 4.6M14.5 16v-1.2a3.8 3.8 0 0 0-1.6-3.1" />
      </Svg>
    ),
  },
  {
    key: 'chart',
    label: 'Отчёт',
    render: () => (
      <Svg>
        <path d="M3.5 16.5h13" />
        <path d="M6 16.5v-4M10 16.5V6.5M14 16.5v-6" />
      </Svg>
    ),
  },
  {
    key: 'calendar',
    label: 'Календарь',
    render: () => (
      <Svg>
        <rect x="3.5" y="5" width="13" height="11.5" rx="1.5" />
        <path d="M3.5 9h13M7 3.5v3M13 3.5v3" />
      </Svg>
    ),
  },
  {
    key: 'clock',
    label: 'Время',
    render: () => (
      <Svg>
        <circle cx="10" cy="10" r="7" />
        <path d="M10 6v4.3l2.6 1.6" />
      </Svg>
    ),
  },
  {
    key: 'mail',
    label: 'Почта',
    render: () => (
      <Svg>
        <rect x="2.5" y="5" width="15" height="10" rx="1.5" />
        <path d="m3.5 6.5 6.5 5 6.5-5" />
      </Svg>
    ),
  },
  {
    key: 'cart',
    label: 'Закупка',
    render: () => (
      <Svg>
        <path d="M2.5 4h2l2 9h9l2-6H6" />
        <circle cx="7.5" cy="16" r="1.3" />
        <circle cx="14.5" cy="16" r="1.3" />
      </Svg>
    ),
  },
  {
    key: 'tools',
    label: 'Ремонт',
    render: () => (
      <Svg>
        <path d="M12.5 3.5a3.5 3.5 0 0 0-4 5.3L4 13.3a1.5 1.5 0 0 0 2.1 2.1l4.5-4.5a3.5 3.5 0 0 0 5.3-4L14 8.5l-2-.5-.5-2 1-2.5Z" />
      </Svg>
    ),
  },
  {
    key: 'lock',
    label: 'Блокировка',
    render: () => (
      <Svg>
        <rect x="4.5" y="8.5" width="11" height="8" rx="1.5" />
        <path d="M7 8.5V6.8a3 3 0 0 1 6 0v1.7M10 11.5v2.5" />
      </Svg>
    ),
  },
  {
    key: 'gear',
    label: 'Настройка',
    render: () => (
      <Svg>
        <circle cx="10" cy="10" r="2.6" />
        <path d="M10 2.8v2M10 15.2v2M2.8 10h2M15.2 10h2M5 5l1.4 1.4M13.6 13.6 15 15M15 5l-1.4 1.4M6.4 13.6 5 15" />
      </Svg>
    ),
  },
  {
    key: 'wallet',
    label: 'Оплата',
    render: () => (
      <Svg>
        <rect x="3" y="5.5" width="14" height="9.5" rx="1.5" />
        <path d="M3 9h14M12.5 12h1.5" />
      </Svg>
    ),
  },
];

/** Иконка направления по ключу: неизвестный ключ показывается как «Информация». */
export function DirectionIcon({ icon }: { icon: string }) {
  const found =
    DIRECTION_ICONS.find((item) => item.key === icon) ??
    DIRECTION_ICONS[DIRECTION_ICONS.length - 1];
  return <>{found.render()}</>;
}
