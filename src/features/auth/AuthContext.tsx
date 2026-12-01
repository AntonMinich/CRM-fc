/**
 * Состояние входа: текущий пользователь, вход и выход.
 *
 * При старте приложения запрашивается текущий пользователь (ФИО и логин).
 * Пока ответ не получен, статус `loading` — маршруты ещё не показываются.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import {
  fetchCurrentUser,
  login as loginRequest,
  logout as logoutRequest,
  setUnauthorizedHandler,
  type AuthUser,
} from './api/authApi';

/** Готовность данных о пользователе: `loading` — ответ ещё не получен. */
export type AuthStatus = 'loading' | 'ready';

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  /** Вход: при ошибке бросает AuthError с общим сообщением. */
  signIn: (login: string, password: string) => Promise<void>;
  /** Выход: завершает сессию на сервере и очищает состояние. */
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);

  // Текущий пользователь загружается один раз при запуске приложения.
  useEffect(() => {
    const controller = new AbortController();
    void fetchCurrentUser(controller.signal)
      .then((current) => {
        if (controller.signal.aborted) return;
        setUser(current);
        setStatus('ready');
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setUser(null);
        setStatus('ready');
      });
    return () => controller.abort();
  }, []);

  // 401 от любого запроса API: сессия истекла — показываем страницу входа.
  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    return () => setUnauthorizedHandler(null);
  }, []);

  const signIn = useCallback(async (login: string, password: string) => {
    setUser(await loginRequest(login, password));
  }, []);

  const signOut = useCallback(async () => {
    try {
      await logoutRequest();
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ status, user, signIn, signOut }),
    [status, user, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth используется вне AuthProvider');
  return value;
}
