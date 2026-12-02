import { NavLink } from 'react-router-dom';

import type { Section } from '../../app/navigation';
import { CommitteeIcon } from '../icons/CommitteeIcon';
import { CrmIcon } from '../icons/CrmIcon';
import { HomeIcon } from '../icons/HomeIcon';
import { DictionariesIcon } from '../icons/DictionariesIcon';
import { NotesIcon } from '../icons/NotesIcon';
import { ServiceDeskIcon } from '../icons/ServiceDeskIcon';
import { TasksIcon } from '../icons/TasksIcon';
import './NavigationItem.css';

const ICONS = {
  home: HomeIcon,
  crm: CrmIcon,
  'service-desk': ServiceDeskIcon,
  tasks: TasksIcon,
  notes: NotesIcon,
  committees: CommitteeIcon,
  dictionaries: DictionariesIcon,
} as const;

interface NavigationItemProps {
  section: Section;
}

/** Пункт основного меню. NavLink сам проставляет aria-current="page" активному. */
export function NavigationItem({ section }: NavigationItemProps) {
  const Icon = ICONS[section.id];

  return (
    <NavLink
      to={section.path}
      className={({ isActive }) =>
        isActive ? 'nav-item nav-item--active' : 'nav-item'
      }
    >
      <span className="nav-item__icon">
        <Icon />
      </span>
      <span className="nav-item__label">{section.label}</span>
    </NavLink>
  );
}
