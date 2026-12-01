/**
 * Страница входа: логин и пароль. Показывается неавторизованному пользователю.
 *
 * Форма стандартная (`name`/`id` username и password, autocomplete), поэтому
 * менеджер паролей браузера может предложить сохранить и подставить пароль.
 * Само приложение пароль нигде не сохраняет. Ошибка входа показывается по
 * общему правилу ошибок полей: красная рамка, значок «!» и подсказка.
 */

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';

import { FieldErrorTip } from '../components/FieldErrorTip/FieldErrorTip';
import { AuthError } from '../features/auth/api/authApi';
import { useAuth } from '../features/auth/AuthContext';
import './LoginPage.css';

const LOGO = '/assets/brand/fincode-logo-dark.png';
const LOGO_ALT = 'Fincode — лизинг, который всегда рядом';

/** Общее сообщение об ошибке входа: что именно неверно, не раскрывается. */
const LOGIN_ERROR = 'Неверный логин или пароль';

interface LocationState {
  from?: string;
}

/** Значок «показать пароль»: открытый глаз. */
function EyeIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z" />
      <circle cx="12" cy="12" r="2.6" />
    </svg>
  );
}

/** Значок «скрыть пароль»: перечёркнутый глаз. */
function EyeOffIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3 3l18 18" />
      <path d="M10.6 6.1A10.9 10.9 0 0 1 12 5.5c6.5 0 10 6.5 10 6.5a17.5 17.5 0 0 1-3.3 4" />
      <path d="M6.4 7.9A17.6 17.6 0 0 0 2 12s3.5 6.5 10 6.5a10.7 10.7 0 0 0 4-.8" />
      <path d="M9.9 10a2.6 2.6 0 0 0 3.6 3.6" />
    </svg>
  );
}

export default function LoginPage() {
  const { user, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const loginRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  /** Пользователь начал вводить: автозаполнение браузера больше не мешает. */
  const editedRef = useRef(false);

  // Браузер может подставить сохранённые логин и пароль при открытии страницы.
  // Пока пользователь не начал вводить, держим поля пустыми (первые 3 секунды).
  useEffect(() => {
    const clear = () => {
      if (editedRef.current) return;
      if (loginRef.current && loginRef.current.value !== '') loginRef.current.value = '';
      if (passwordRef.current && passwordRef.current.value !== '') passwordRef.current.value = '';
    };
    clear();
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      if (editedRef.current || Date.now() - startedAt > 3000) {
        window.clearInterval(timer);
        return;
      }
      clear();
    }, 150);
    return () => window.clearInterval(timer);
  }, []);

  const from = (location.state as LocationState | null)?.from ?? '/crm';

  // Авторизованного пользователя со страницы входа перенаправляем в систему.
  if (user) return <Navigate to={from} replace />;

  const hasError = error !== null;
  const controlClass = (modifier = '') =>
    `field-error-tip__control${modifier}${hasError ? ' field-error-tip__control--invalid' : ''}`;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    if (login.trim() === '' || password === '') {
      setError(LOGIN_ERROR);
      return;
    }

    setSubmitting(true);
    try {
      await signIn(login, password);
      navigate(from, { replace: true });
    } catch (caught) {
      // Неверные данные — общее сообщение без уточнений; иначе — текст ошибки.
      if (caught instanceof AuthError && caught.status === 401) setError(LOGIN_ERROR);
      else setError(caught instanceof Error ? caught.message : LOGIN_ERROR);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login">
      <form className="login-form" onSubmit={handleSubmit} noValidate autoComplete="off">
        <img
          className="login-form__logo"
          src={LOGO}
          alt={LOGO_ALT}
          width={190}
          height={76}
          decoding="async"
        />
        <h1 className="login-form__title">Вход</h1>

        <div className="login-form__fields">
          <label className="client-field" htmlFor="username">
            <span className="client-field__label">Логин</span>
            <span className={controlClass()}>
              <input
                id="username"
                name="username"
                type="text"
                className="client-field__input"
                ref={loginRef}
                value={login}
                onChange={(event) => {
                  editedRef.current = true;
                  setLogin(event.target.value);
                  setError(null);
                }}
                autoComplete="off"
                autoFocus
                required
                aria-invalid={hasError}
                aria-describedby={hasError ? 'username-error' : undefined}
                disabled={submitting}
              />
              <FieldErrorTip id="username-error" message={error} />
            </span>
          </label>

          <label className="client-field" htmlFor="password">
            <span className="client-field__label">Пароль</span>
            <span className={controlClass(' field-error-tip__control--password')}>
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                className="client-field__input"
                ref={passwordRef}
                value={password}
                onChange={(event) => {
                  editedRef.current = true;
                  setPassword(event.target.value);
                  setError(null);
                }}
                autoComplete="off"
                required
                aria-invalid={hasError}
                aria-describedby={hasError ? 'password-error' : undefined}
                disabled={submitting}
              />
              <button
                type="button"
                className="login-form__eye"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                aria-pressed={showPassword}
                disabled={submitting}
              >
                {showPassword ? <EyeOffIcon /> : <EyeIcon />}
              </button>
              <FieldErrorTip id="password-error" message={error} />
            </span>
          </label>
        </div>

        <button
          type="submit"
          className="client-button client-button--primary login-form__submit"
          disabled={submitting}
        >
          {submitting ? 'Вход…' : 'Войти'}
        </button>
      </form>
    </div>
  );
}

