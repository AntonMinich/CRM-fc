/**
 * Раздел «Service Desk»: вкладки «Заявки» и «Настройки Service Desk».
 * Настройки показываются только администратору раздела.
 */

import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useAuth } from '../../../auth/AuthContext';
import { fetchServiceDeskNewRequestsCount } from '../../api/serviceDeskApi';
import { isServiceDeskAdmin } from '../../config/access';
// Вкладки оформлены тем же стилем, что и вкладки страницы CRM.
import '../../../crm/components/CrmTabs/CrmTabs.css';
import { SettingsPanel } from '../SettingsPanel/SettingsPanel';
import { TicketsPanel } from '../TicketsPanel/TicketsPanel';
import './ServiceDeskSection.css';

type Tab = 'tickets' | 'settings';

/** Маршруты страниц внутри настроек: направление, тип запроса, календарь. */
const SETTINGS_ROUTE_PATTERN = /^\/service-desk\/(?:directions\/[^/]+|request-types\/[^/]+|calendar)$/;

export function ServiceDeskSection() {
  const { user } = useAuth();
  /** «Настройки Service Desk» доступны только администратору. */
  const canSettings = isServiceDeskAdmin(user?.id);
  const location = useLocation();
  const navigate = useNavigate();
  /** Подстраница настроек: открывается по прямому адресу. */
  const isSettingsRoute = SETTINGS_ROUTE_PATTERN.test(location.pathname);
  const [tab, setTab] = useState<Tab>(isSettingsRoute ? 'settings' : 'tickets');
  /** Счётчик вкладки «Заявки»: неразобранные заявки со статусом «Новая». */
  const [newCount, setNewCount] = useState(0);

  const refreshNewCount = useCallback(() => {
    void fetchServiceDeskNewRequestsCount()
      .then(setNewCount)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refreshNewCount();
  }, [refreshNewCount]);

  // Прямая ссылка на страницу направления открывает подвкладку «Настройки».
  useEffect(() => {
    if (isSettingsRoute) setTab('settings');
  }, [isSettingsRoute]);

  /** Переключение вкладки: со страницы настроек возвращаемся к списку. */
  const selectTab = (id: Tab) => {
    setTab(id);
    if (isSettingsRoute) navigate('/service-desk');
  };

  const tabs: { id: Tab; label: string }[] = [
    { id: 'tickets', label: `Заявки (${newCount})` },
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
            onClick={() => selectTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'tickets' ? <TicketsPanel onChanged={refreshNewCount} /> : null}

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
