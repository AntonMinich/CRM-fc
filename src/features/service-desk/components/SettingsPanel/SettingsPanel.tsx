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
      <div className="crm-tabs" role="tablist" aria-label="Настройки Service Desk">
        {SUBTABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`sd-subtab-${item.id}`}
            className={`crm-tab${subtab === item.id ? ' crm-tab--active' : ''}`}
            aria-selected={subtab === item.id}
            aria-controls={`sd-subpanel-${item.id}`}
            tabIndex={subtab === item.id ? 0 : -1}
            onClick={() => setSubtab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {subtab === 'requestTypes' ? <RequestTypesPanel /> : <DirectionsPanel />}
    </div>
  );
}
