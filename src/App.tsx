import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';

import { DEFAULT_SECTION_PATH } from './app/navigation';
import { DEFAULT_CRM_TAB_PATH } from './features/crm/config/tabs';
import { useAuth } from './features/auth/AuthContext';
import { ReminderNotifications } from './features/interactions/components/ReminderNotifications/ReminderNotifications';
import CrmPage from './pages/CrmPage';
import { ClientsTab } from './pages/crm/ClientsTab';
import { DealsTab } from './pages/crm/DealsTab';
import { InteractionsTab } from './pages/crm/InteractionsTab';
import { SuppliersTab } from './pages/crm/SuppliersTab';
import CommitteesPage from './pages/CommitteesPage';
import DictionariesPage from './pages/DictionariesPage';
import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import NotesPage from './pages/NotesPage';
import ServiceDeskPage from './pages/ServiceDeskPage';
import TasksPage from './pages/TasksPage';

/** Состояние загрузки пользователя: разделы ещё не показываются. */
function AuthLoading() {
  return <p style={{ margin: 0, padding: 24, color: 'var(--text-muted)' }}>Загрузка…</p>;
}

/** Защита разделов: без активной сессии открывается страница входа. */
function RequireAuth() {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <AuthLoading />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

/** Страница входа: авторизованного пользователя уводим в систему. */
function LoginRoute() {
  const { status, user } = useAuth();
  if (status === 'loading') return <AuthLoading />;
  if (user) return <Navigate to={DEFAULT_SECTION_PATH} replace />;
  return <LoginPage />;
}

/** Раздел CRM доступен только при наличии доступа: иначе — на «Главную». */
function CrmRoute() {
  const { user } = useAuth();
  if (user && !user.hasCrmAccess) return <Navigate to={DEFAULT_SECTION_PATH} replace />;
  return <CrmPage />;
}

/**
 * Маршруты приложения.
 *
 * /login — страница входа (доступна без сессии),
 *
 * /crm — оболочка раздела CRM с верхним меню:
 *   /crm/deals     — сделки (канбан),
 *   /crm/clients   — клиенты (список, поиск, создание),
 *   /crm/suppliers — поставщики,
 *
 * /service-desk — пустая рабочая область,
 * /tasks        — «Мои задачи»: список и канбан вместе с взаимодействиями,
 * /notes        — «Мои заметки»,
 * /dictionaries — «Справочники».
 *
 * Остальные маршруты требуют входа: без сессии пользователь попадает на /login.
 */
export default function App() {
  const { user } = useAuth();
  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginRoute />} />
        <Route element={<RequireAuth />}>
          <Route path="/" element={<Navigate to={DEFAULT_SECTION_PATH} replace />} />
          <Route path="/home" element={<HomePage />} />
          <Route path="/crm" element={<CrmRoute />}>
            <Route index element={<Navigate to="deals" replace />} />
            <Route path="deals" element={<DealsTab />} />
            <Route path="clients" element={<ClientsTab />} />
            <Route path="suppliers" element={<SuppliersTab />} />
            <Route path="interactions" element={<InteractionsTab />} />
            <Route path="*" element={<Navigate to={DEFAULT_CRM_TAB_PATH} replace />} />
          </Route>
          <Route path="/service-desk/*" element={<ServiceDeskPage />} />
          <Route path="/tasks" element={<TasksPage />} />
          <Route path="/notes" element={<NotesPage />} />
          <Route path="/committees" element={<CommitteesPage />} />
          <Route path="/dictionaries" element={<DictionariesPage />} />
          <Route path="*" element={<Navigate to={DEFAULT_SECTION_PATH} replace />} />
        </Route>
      </Routes>

      {/* Напоминания внутри приложения: только для авторизованного пользователя. */}
      {user ? <ReminderNotifications /> : null}
    </>
  );
}


