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
import { DirectionSettingsPage } from '../DirectionSettingsPage/DirectionSettingsPage';
import { SettingsPanel } from '../SettingsPanel/SettingsPanel';
import { TicketsPanel } from '../TicketsPanel/TicketsPanel';
import './ServiceDeskSection.css';

type Tab = 'tickets' | 'settings';

/** Маршрут страницы направления: «Настройки Service Desk» → направления. */
const DIRECTION_ROUTE_PATTERN = /^\/service-desk\/directions\/([^/]+)$/;

export function ServiceDeskSection() {
  const { user } = useAuth();
  /** «Настройки Service Desk» доступны только администратору. */
  const canSettings = isServiceDeskAdmin(user?.id);
  const location = useLocation();
  const navigate = useNavigate();
  /** Страница направления: открывается внутри настроек по прямому адресу. */
  const directionMatch = DIRECTION_ROUTE_PATTERN.exec(location.pathname);
  const isDirectionRoute = directionMatch !== null;
  const [tab, setTab] = useState<Tab>(isDirectionRoute ? 'settings' : 'tickets');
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
    if (isDirectionRoute) setTab('settings');
  }, [isDirectionRoute]);

  /** Переключение вкладки: со страницы направления возвращаемся к списку. */
  const selectTab = (id: Tab) => {
    setTab(id);
    if (isDirectionRoute) navigate('/service-desk');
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
          {directionMatch ? (
            <DirectionSettingsPage directionId={decodeURIComponent(directionMatch[1])} />
          ) : (
            <SettingsPanel />
          )}
        </div>
      ) : null}
    </div>
  );
}
