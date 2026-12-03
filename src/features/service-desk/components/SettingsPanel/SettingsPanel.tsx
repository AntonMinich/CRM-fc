/**
 * Настройки Service Desk: подвкладки «Типы запросов» и «Направления».
 * Доступна только администратору раздела (проверка на сервере).
 */

import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { CalendarPage } from '../CalendarPage/CalendarPage';
import { DirectionSettingsPage } from '../DirectionSettingsPage/DirectionSettingsPage';
import { DirectionsPanel } from '../DirectionsPanel/DirectionsPanel';
import { RequestTypePage } from '../RequestTypePage/RequestTypePage';
import { RequestTypesPanel } from '../RequestTypesPanel/RequestTypesPanel';
import './SettingsPanel.css';

type SubTab = 'requestTypes' | 'directions' | 'calendar';

const SUBTABS: { id: SubTab; label: string }[] = [
  { id: 'directions', label: 'Направления' },
  { id: 'requestTypes', label: 'Типы запросов' },
  { id: 'calendar', label: 'Рабочий календарь' },
];

/** Маршруты подстраниц настроек. */
const DIRECTION_ROUTE = /^\/service-desk\/directions\/([^/]+)$/;
const TYPE_ROUTE = /^\/service-desk\/request-types\/([^/]+)$/;
const CALENDAR_ROUTE = /^\/service-desk\/calendar$/;

export function SettingsPanel() {
  const location = useLocation();
  const navigate = useNavigate();
  const [subtab, setSubtab] = useState<SubTab>('directions');

  const directionMatch = DIRECTION_ROUTE.exec(location.pathname);
  const typeMatch = TYPE_ROUTE.exec(location.pathname);
  const onCalendar = CALENDAR_ROUTE.test(location.pathname);
  /** Активный пункт меню: подстраница определяет его сама. */
  const activeSubtab: SubTab = directionMatch
    ? 'directions'
    : typeMatch
      ? 'requestTypes'
      : onCalendar
        ? 'calendar'
        : subtab;

  const selectSubtab = (id: SubTab) => {
    if (id === 'calendar') {
      navigate('/service-desk/calendar');
      return;
    }
    setSubtab(id);
    if (directionMatch || typeMatch || onCalendar) navigate('/service-desk');
  };

  let content;
  if (directionMatch) {
    content = <DirectionSettingsPage directionId={decodeURIComponent(directionMatch[1])} />;
  } else if (typeMatch) {
    content = <RequestTypePage typeId={decodeURIComponent(typeMatch[1])} />;
  } else if (onCalendar) {
    content = <CalendarPage />;
  } else {
    content = activeSubtab === 'requestTypes' ? <RequestTypesPanel /> : <DirectionsPanel />;
  }

  return (
    <div className="sd-settings">
      <nav className="sd-settings__menu" role="tablist" aria-label="Настройки Service Desk">
        {SUBTABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`sd-subtab-${item.id}`}
            className={`sd-settings__menu-item${
              activeSubtab === item.id ? ' sd-settings__menu-item--active' : ''
            }`}
            aria-selected={activeSubtab === item.id}
            aria-controls={`sd-subpanel-${item.id}`}
            tabIndex={activeSubtab === item.id ? 0 : -1}
            onClick={() => selectSubtab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div
        className="sd-settings__content"
        role="tabpanel"
        id={`sd-subpanel-${activeSubtab}`}
        aria-labelledby={`sd-subtab-${activeSubtab}`}
      >
        {content}
      </div>
    </div>
  );
}
