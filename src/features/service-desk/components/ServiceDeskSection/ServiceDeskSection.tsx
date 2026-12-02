/**
 * Раздел «Service Desk»: вкладки «Заявки» и «Настройки Service Desk».
 * Настройки показываются только администратору раздела.
 */

import { useState } from 'react';

import { useAuth } from '../../../auth/AuthContext';
import { isServiceDeskAdmin } from '../../config/access';
// Вкладки оформлены тем же стилем, что и вкладки страницы CRM.
import '../../../crm/components/CrmTabs/CrmTabs.css';
import { SettingsPanel } from '../SettingsPanel/SettingsPanel';
import { TicketsPanel } from '../TicketsPanel/TicketsPanel';
import './ServiceDeskSection.css';

type Tab = 'tickets' | 'tasks' | 'settings';

/**
 * Задачи, созданные по заявкам Service Desk: на этом этапе таких задач нет,
 * поэтому вкладка пустая и счётчик показывает 0.
 */
const SERVICE_DESK_TASKS_COUNT = 0;

export function ServiceDeskSection() {
  const { user } = useAuth();
  /** «Настройки Service Desk» доступны только администратору. */
  const canSettings = isServiceDeskAdmin(user?.id);
  const [tab, setTab] = useState<Tab>('tickets');

  const tabs: { id: Tab; label: string }[] = [
    { id: 'tickets', label: 'Заявки' },
    { id: 'tasks', label: `Задачи (${SERVICE_DESK_TASKS_COUNT})` },
    ...(canSettings ? [{ id: 'settings' as Tab, label: 'Настройки Service Desk' }] : []),
  ];

  return (
    <div className="sd-section">
      <div className="crm-tabs" role="tablist" aria-label="Разделы Service Desk">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`sd-tab-${item.id}`}
            className={`crm-tab${tab === item.id ? ' crm-tab--active' : ''}`}
            aria-selected={tab === item.id}
            aria-controls={`sd-panel-${item.id}`}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'tickets' ? <TicketsPanel /> : null}

      {tab === 'tasks' ? (
        <div
          className="sd-section__tasks crm-view"
          role="tabpanel"
          id="sd-panel-tasks"
          aria-labelledby="sd-tab-tasks"
        >
          {SERVICE_DESK_TASKS_COUNT === 0 ? (
            <p className="client-table-state">Задач пока нет</p>
          ) : null}
        </div>
      ) : null}

      {tab === 'settings' && canSettings ? (
        <div
          className="sd-section__settings crm-view"
          role="tabpanel"
          id="sd-panel-settings"
          aria-labelledby="sd-tab-settings"
        >
          <SettingsPanel />
        </div>
      ) : null}
    </div>
  );
}
