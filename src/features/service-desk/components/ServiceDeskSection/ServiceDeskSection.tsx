/**
 * Раздел «Service Desk»: вкладки «Заявки», «Проекты» и «Настройки Service Desk».
 * Проекты доступны тем, кто видит все заявки; настройки — администратору раздела.
 */

import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useAuth } from '../../../auth/AuthContext';
import { fetchServiceDeskNewRequestsCount } from '../../api/serviceDeskApi';
import { isServiceDeskAdmin, isServiceDeskManager } from '../../config/access';
// Вкладки оформлены тем же стилем, что и вкладки страницы CRM.
import '../../../crm/components/CrmTabs/CrmTabs.css';
import { ProjectPage } from '../ProjectPage/ProjectPage';
import { ProjectsPanel } from '../ProjectsPanel/ProjectsPanel';
import { SettingsPanel } from '../SettingsPanel/SettingsPanel';
import { TicketsPanel } from '../TicketsPanel/TicketsPanel';
import './ServiceDeskSection.css';

type Tab = 'tickets' | 'projects' | 'settings';

/** Маршруты страниц внутри настроек: направление, тип запроса, календарь. */
const SETTINGS_ROUTE_PATTERN = /^\/service-desk\/(?:directions\/[^/]+|request-types\/[^/]+|calendar)$/;
/** Маршруты проектов: список /service-desk/projects и страница /service-desk/projects/{id}. */
const PROJECTS_ROUTE_PATTERN = /^\/service-desk\/projects(?:\/([^/]+))?$/;

export function ServiceDeskSection() {
  const { user } = useAuth();
  /** «Настройки Service Desk» доступны только администратору. */
  const canSettings = isServiceDeskAdmin(user?.id);
  /** «Проекты» доступны тем, кто видит все заявки (руководителям). */
  const canProjects = isServiceDeskManager(user?.id);
  const location = useLocation();
  const navigate = useNavigate();
  /** Подстраница настроек: открывается по прямому адресу. */
  const isSettingsRoute = SETTINGS_ROUTE_PATTERN.test(location.pathname);
  /** Подстраница проектов: список или страница проекта по прямому адресу. */
  const projectMatch = PROJECTS_ROUTE_PATTERN.exec(location.pathname);
  const isProjectsRoute = projectMatch !== null;
  const projectId = projectMatch && projectMatch[1] ? decodeURIComponent(projectMatch[1]) : null;
  /** Показ настроек без подстраницы: вкладка на базовом адресе раздела. */
  const [showSettings, setShowSettings] = useState(isSettingsRoute);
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

  // Активная вкладка: подстраница (направление, тип, проект) открывает свою вкладку.
  const tab: Tab = isSettingsRoute
    ? 'settings'
    : isProjectsRoute
      ? 'projects'
      : showSettings
        ? 'settings'
        : 'tickets';

  /** Переключение вкладки: у «Проектов» свой маршрут, остальные ведут к базовому адресу. */
  const selectTab = (id: Tab) => {
    if (id === 'tickets') {
      setShowSettings(false);
      if (isSettingsRoute || isProjectsRoute) navigate('/service-desk');
      return;
    }
    if (id === 'projects') {
      setShowSettings(false);
      if (location.pathname !== '/service-desk/projects') navigate('/service-desk/projects');
      return;
    }
    setShowSettings(true);
    if (isSettingsRoute || isProjectsRoute) navigate('/service-desk');
  };

  const tabs: { id: Tab; label: string }[] = [
    { id: 'tickets', label: `Заявки (${newCount})` },
    ...(canProjects ? [{ id: 'projects' as Tab, label: 'Проекты' }] : []),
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

      {tab === 'projects' && canProjects ? (
        <div
          className="sd-section__settings crm-view"
          role="tabpanel"
          id="sd-panel-projects"
          aria-labelledby="sd-tab-projects"
        >
          {projectId ? <ProjectPage projectId={projectId} /> : <ProjectsPanel />}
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
