/**
 * Настройки Service Desk: вкладки-справочники, цели SLA, рабочий календарь,
 * журнал изменений и признак «Service Desk» у пользователей.
 * Раздел доступен только при полном доступе.
 */

import { useState } from 'react';

import { CalendarSettings } from './CalendarSettings';
import { CatalogSettings } from './CatalogSettings';
import { JournalSettings } from './JournalSettings';
import { SlaSettings } from './SlaSettings';
import { UsersSettings } from './UsersSettings';
import './SettingsPanel.css';

type Tab = 'catalogs' | 'sla' | 'calendar' | 'journal' | 'users';

const TABS: { id: Tab; label: string }[] = [
  { id: 'catalogs', label: 'Справочники' },
  { id: 'sla', label: 'Цели SLA' },
  { id: 'calendar', label: 'Рабочий календарь' },
  { id: 'journal', label: 'Журнал' },
  { id: 'users', label: 'Пользователи' },
];

export function SettingsPanel() {
  const [tab, setTab] = useState<Tab>('catalogs');

  return (
    <div className="sd-settings-panel">
      <div className="sd-settings__tabs" role="tablist" aria-label="Настройки Service Desk">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`sd-settings-tab-${item.id}`}
            aria-selected={tab === item.id}
            className={`client-tab${tab === item.id ? ' client-tab--active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div
        className="sd-settings-panel__body"
        role="tabpanel"
        id={`sd-settings-panel-${tab}`}
        aria-labelledby={`sd-settings-tab-${tab}`}
      >
        {tab === 'catalogs' ? <CatalogSettings /> : null}
        {tab === 'sla' ? <SlaSettings /> : null}
        {tab === 'calendar' ? <CalendarSettings /> : null}
        {tab === 'journal' ? <JournalSettings /> : null}
        {tab === 'users' ? <UsersSettings /> : null}
      </div>
    </div>
  );
}
