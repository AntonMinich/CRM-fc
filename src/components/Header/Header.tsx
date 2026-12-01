import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '../../features/auth/AuthContext';
import { NotificationsBell } from './NotificationsBell';
import './Header.css';

interface HeaderProps {
  /** Название активного раздела. */
  title: string;
}

/** Инициалы для аватара: первые буквы первых двух слов ФИО. */
function initials(fullName: string): string {
  return fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

/**
 * Меню пользователя: аватар с инициалами и выпадающее меню поверх интерфейса
 * (ФИО, логин и пункт «Выйти»). Закрывается по клику вне меню и по Esc.
 */
function UserMenu() {
  const { user, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onPointerDown = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  const handleSignOut = useCallback(() => {
    void signOut();
  }, [signOut]);

  if (!user) return null;

  return (
    <div className="header__user" ref={wrapRef}>
      <button
        type="button"
        className="header__avatar"
        aria-label="Меню пользователя"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {initials(user.fullName)}
      </button>

      {open ? (
        <div className="user-menu" role="menu">
          <div className="user-menu__info">
            <span className="user-menu__name">{user.fullName}</span>
            <span className="user-menu__login">{user.login}</span>
          </div>
          <button
            type="button"
            className="user-menu__item"
            role="menuitem"
            onClick={handleSignOut}
          >
            Выйти
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Верхняя панель: название раздела, колокольчик уведомлений и меню пользователя. */
export function Header({ title }: HeaderProps) {
  return (
    <header className="header">
      <div className="header__heading">
        <h1 className="header__title">{title}</h1>
      </div>

      <div className="header__tools">
        <NotificationsBell />
        <UserMenu />
      </div>
    </header>
  );
}

