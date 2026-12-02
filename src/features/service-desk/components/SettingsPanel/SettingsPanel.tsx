/**
 * Настройки Service Desk: вкладка «Пользователи» с признаком «Service Desk».
 * Раздел доступен только при полном доступе, поэтому список и выпадающие
 * списки показываются без дополнительных ограничений.
 */

import { useCallback, useEffect, useState } from 'react';

import { fetchServiceDeskUsers, updateServiceDeskUser } from '../../api/serviceDeskApi';
import type { ServiceDeskRole, ServiceDeskUser } from '../../types';
import './SettingsPanel.css';

type Status = 'loading' | 'ready' | 'error';

/** Подписи значений признака «Service Desk». */
const ROLE_OPTIONS: { value: ServiceDeskRole; label: string }[] = [
  { value: 'none', label: 'Нет' },
  { value: 'it', label: 'Сотрудник IT' },
  { value: 'full', label: 'Полный доступ' },
];

export function SettingsPanel() {
  const [users, setUsers] = useState<ServiceDeskUser[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    setStatus('loading');
    try {
      const list = await fetchServiceDeskUsers(signal);
      if (signal?.aborted) return;
      setUsers(list);
      setStatus('ready');
    } catch {
      if (signal?.aborted) return;
      setUsers([]);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  /** Смена признака: список перечитывается, ошибка показывается строкой. */
  const changeRole = (user: ServiceDeskUser, role: ServiceDeskRole) => {
    setBusy(true);
    setError(null);
    void updateServiceDeskUser(user.id, role)
      .then(() => load())
      .catch(() => setError('Не удалось сохранить признак Service Desk'))
      .finally(() => setBusy(false));
  };

  return (
    <div className="sd-settings">
      <h3 className="sd-settings__title">Пользователи</h3>
      <p className="sd-settings__hint">
        Признак «Service Desk» открывает сотрудникам IT работу с заявками.
      </p>

      {error ? (
        <p className="dictionaries__error" role="alert">
          {error}
        </p>
      ) : null}

      {status === 'loading' ? <p className="dictionaries__state">Загрузка…</p> : null}
      {status === 'error' ? (
        <p className="dictionaries__state">Не удалось загрузить пользователей</p>
      ) : null}

      <ul className="sd-settings__list">
        {users.map((user) => (
          <li className="sd-settings__row" key={user.id}>
            <span className="sd-settings__name">{user.fullName}</span>
            <label className="sd-settings__field">
              <span className="sd-settings__label">Service Desk</span>
              <select
                className="dictionaries__input sd-settings__select"
                value={user.sdRole}
                onChange={(event) => changeRole(user, event.target.value as ServiceDeskRole)}
                aria-label={`Service Desk: ${user.fullName}`}
                disabled={busy}
              >
                {ROLE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
