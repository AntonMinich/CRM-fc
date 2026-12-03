/**
 * Наблюдатели заявки: выбранные пользователи (чипы с крестиком) и добавление
 * новых через поле поиска по ФИО. Используется в форме создания и в карточке.
 */

import { useCallback, useState } from 'react';

import { fetchResponsibleUsers } from '../../../clients/api/clientsApi';
import type { ResponsibleUser } from '../../../clients/types';
import { SearchSelect } from '../../../crm/components/SearchSelect/SearchSelect';
import type { ServiceDeskObserver } from '../../types';
import './ObserversField.css';

interface ObserversFieldProps {
  observers: ServiceDeskObserver[];
  onAdd: (user: ResponsibleUser) => void;
  onRemove: (userId: string) => void;
  disabled?: boolean;
}

/** Значок человека в чипе наблюдателя. */
function PersonIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c0-4 3.6-6 8-6s8 2 8 6" />
    </svg>
  );
}

export function ObserversField({
  observers,
  onAdd,
  onRemove,
  disabled = false,
}: ObserversFieldProps) {
  const [adding, setAdding] = useState(false);

  const loadOptions = useCallback(async (search: string, signal?: AbortSignal) => {
    const list = await fetchResponsibleUsers(signal);
    const query = search.trim().toLocaleLowerCase('ru');
    return query === ''
      ? list
      : list.filter((item) => item.fullName.toLocaleLowerCase('ru').includes(query));
  }, []);

  const taken = new Set(observers.map((item) => item.userId));

  return (
    <div className="sd-observers">
      {observers.length > 0 ? (
        <ul className="sd-observers__list">
          {observers.map((item) => (
            <li className="sd-observers__chip" key={item.userId}>
              <span className="sd-observers__avatar">
                <PersonIcon />
              </span>
              <span className="sd-observers__name">{item.fullName}</span>
              <button
                type="button"
                className="sd-observers__remove"
                aria-label={`Убрать наблюдателя: ${item.fullName}`}
                title="Убрать наблюдателя"
                onClick={() => onRemove(item.userId)}
                disabled={disabled}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {adding ? (
        <SearchSelect<ResponsibleUser>
          id="sd-observer-pick"
          value={null}
          placeholder="Начните вводить ФИО"
          ariaLabel="Наблюдатель"
          getKey={(item) => item.id}
          getLabel={(item) => item.fullName}
          loadOptions={async (search, signal) =>
            (await loadOptions(search, signal)).filter((item) => !taken.has(item.id))
          }
          disabled={disabled}
          autoOpen
          onSelect={(item) => {
            if (item) onAdd(item);
            setAdding(false);
          }}
        />
      ) : (
        <button
          type="button"
          className="sd-observers__add"
          onClick={() => setAdding(true)}
          disabled={disabled}
        >
          + Добавить
        </button>
      )}
    </div>
  );
}
