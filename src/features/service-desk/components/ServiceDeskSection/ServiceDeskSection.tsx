/**
 * Раздел «Service Desk»: вкладки «Заявки», «Проекты» и «Настройки Service Desk».
 * Настройки показываются только при полном доступе (признак `full`).
 */

import { useState } from 'react';

import { useAuth } from '../../../auth/AuthContext';
// Вкладки оформлены общим стилем карточек (как в карточке сделки).
import '../../../clients/components/ClientForm/ClientForm.css';
import { ProjectsPanel } from '../ProjectsPanel/ProjectsPanel';
import { SettingsPanel } from '../SettingsPanel/SettingsPanel';
import { TicketsPanel } from '../TicketsPanel/TicketsPanel';
import './ServiceDeskSection.css';

type Tab = 'tickets' | 'projects' | 'settings';

export function ServiceDeskSection() {
  const { user } = useAuth();
  /** «Настройки Service Desk» доступны только при полном доступе. */
  const canSettings = user?.sdRole === 'full';
  const [tab, setTab] = useState<Tab>('tickets');

  const tabs: { id: Tab; label: string }[] = [
    { id: 'tickets', label: 'Заявки' },
    { id: 'projects', label: 'Проекты' },
    ...(canSettings ? [{ id: 'settings' as Tab, label: 'Настройки Service Desk' }] : []),
  ];

  return (
    <div className="sd-section">
      <div className="client-tabs" role="tablist" aria-label="Разделы Service Desk">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`sd-tab-${item.id}`}
            className={`client-tab${tab === item.id ? ' client-tab--active' : ''}`}
            aria-selected={tab === item.id}
            aria-controls={`sd-panel-${item.id}`}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div
        className="sd-section__panel"
        role="tabpanel"
        id={`sd-panel-${tab}`}
        aria-labelledby={`sd-tab-${tab}`}
      >
        {tab === 'tickets' ? <TicketsPanel /> : null}
        {tab === 'projects' ? <ProjectsPanel /> : null}
        {tab === 'settings' && canSettings ? <SettingsPanel /> : null}
      </div>
    </div>
  );
}
