/**
 * Настройки Service Desk: подвкладки «Типы запросов» и «Направления».
 * Доступна только администратору раздела (проверка на сервере).
 */

import { useState } from 'react';

import { DirectionsPanel } from '../DirectionsPanel/DirectionsPanel';
import { RequestTypesPanel } from '../RequestTypesPanel/RequestTypesPanel';
import './SettingsPanel.css';

type SubTab = 'requestTypes' | 'directions';

const SUBTABS: { id: SubTab; label: string }[] = [
  { id: 'requestTypes', label: 'Типы запросов' },
  { id: 'directions', label: 'Направления' },
];

export function SettingsPanel() {
  const [subtab, setSubtab] = useState<SubTab>('directions');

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
              subtab === item.id ? ' sd-settings__menu-item--active' : ''
            }`}
            aria-selected={subtab === item.id}
            aria-controls={`sd-subpanel-${item.id}`}
            tabIndex={subtab === item.id ? 0 : -1}
            onClick={() => setSubtab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div
        className="sd-settings__content"
        role="tabpanel"
        id={`sd-subpanel-${subtab}`}
        aria-labelledby={`sd-subtab-${subtab}`}
      >
        {subtab === 'requestTypes' ? <RequestTypesPanel /> : <DirectionsPanel />}
      </div>
    </div>
  );
}
