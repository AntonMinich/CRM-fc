import { Link } from 'react-router-dom';

import { SECTIONS } from '../../app/navigation';
import { useAuth } from '../../features/auth/AuthContext';
import { NavigationItem } from '../NavigationItem/NavigationItem';
import './Sidebar.css';

const LOGO = '/assets/brand/fincode-logo-dark.png';
const LOGO_ALT = 'Fincode — лизинг, который всегда рядом';

/**
 * Боковая панель: логотип и пункты основного меню.
 * Интерфейс оформлен в единственной (тёмной) теме, поэтому используется
 * только тёмный вариант логотипа.
 */
export function Sidebar() {
  const { user } = useAuth();
  // Без доступа к CRM раздел не показывается в меню.
  const sections =
    user && !user.hasCrmAccess
      ? SECTIONS.filter((section) => section.id !== 'crm')
      : SECTIONS;

  return (
    <div className="sidebar">
      <div className="sidebar__scroll">
        <Link className="sidebar__logo" to="/home" aria-label="Главная">
          <img
            className="sidebar__logo-image"
            src={LOGO}
            alt={LOGO_ALT}
            width={190}
            height={76}
            decoding="async"
          />
        </Link>

        <nav className="sidebar__nav" aria-label="Основные разделы">
          <ul className="sidebar__nav-list">
            {sections.map((section) => (
              <li key={section.id}>
                <NavigationItem section={section} />
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}
