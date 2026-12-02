/**
 * Поле «Контрагент»: выбор типа (клиент или поставщик) и самого контрагента
 * с поиском по мере ввода. Общее для создания взаимодействия из общего раздела
 * CRM («Взаимодействия» → «Запланировать») и из раздела «Мои задачи».
 */

import { useEffect, useRef, useState } from 'react';

import { fetchClients } from '../../../clients/api/clientsApi';
import { useDebouncedValue } from '../../../clients/hooks/useDebouncedValue';
import { fetchSuppliers } from '../../../suppliers/api/suppliersApi';
import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import type { InteractionOwner } from '../../types';

/** Выбранный контрагент: тип, идентификатор и наименование. */
export interface InteractionCounterparty {
  type: InteractionOwner;
  id: string;
  name: string;
}

interface InteractionCounterpartyFieldProps {
  /** Тип контрагента: клиент или поставщик. */
  type: InteractionOwner;
  /** Выбранный контрагент; null — не выбран. */
  value: InteractionCounterparty | null;
  /** Ошибка выбора: подпись под полем. */
  error: string | null;
  disabled?: boolean;
  onTypeChange: (type: InteractionOwner) => void;
  onChange: (value: InteractionCounterparty | null) => void;
  onErrorClear: () => void;
}

/** Задержка поиска по мере ввода, как в списках. */
const SEARCH_DELAY_MS = 300;

/** Сколько вариантов контрагента показывать в выпадающем списке. */
const PICKER_LIMIT = 20;

export function InteractionCounterpartyField({
  type,
  value,
  error,
  disabled = false,
  onTypeChange,
  onChange,
  onErrorClear,
}: InteractionCounterpartyFieldProps) {
  const [query, setQuery] = useState(value?.name ?? '');
  const [options, setOptions] = useState<{ id: string; name: string }[]>([]);
  const [open, setOpen] = useState(false);
  const debouncedQuery = useDebouncedValue(query, SEARCH_DELAY_MS);
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Клик вне поля закрывает выпадающий список.
  useEffect(() => {
    if (!open) return;
    const handle = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [open]);

  // Список контрагентов: показывается сразу при открытии поля, поиск его сужает.
  useEffect(() => {
    if (!open) {
      setOptions([]);
      return;
    }
    const controller = new AbortController();
    void (async () => {
      try {
        if (type === 'client') {
          const page = await fetchClients(
            { search: debouncedQuery, page: 1, pageSize: PICKER_LIMIT },
            controller.signal,
          );
          if (controller.signal.aborted) return;
          setOptions(
            page.items.map((client) => ({
              id: client.id,
              name: [client.lastName, client.firstName, client.middleName]
                .filter(Boolean)
                .join(' '),
            })),
          );
          return;
        }
        const page = await fetchSuppliers(
          { search: debouncedQuery, page: 1, pageSize: PICKER_LIMIT },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setOptions(page.items.map((supplier) => ({ id: supplier.id, name: supplier.name })));
      } catch {
        if (!controller.signal.aborted) setOptions([]);
      }
    })();
    return () => controller.abort();
  }, [type, debouncedQuery, open]);

  /** Смена типа контрагента сбрасывает выбранное значение и поиск. */
  const handleTypeChange = (next: InteractionOwner) => {
    onTypeChange(next);
    onChange(null);
    setQuery('');
    setOptions([]);
    setOpen(false);
    onErrorClear();
  };

  const select = (option: { id: string; name: string }) => {
    onChange({ type, id: option.id, name: option.name });
    setQuery(option.name);
    setOpen(false);
    onErrorClear();
  };

  return (
    <div className="interaction-counterparty" ref={rootRef}>
      <label
        className="client-field interaction-field--span-4"
        htmlFor="interaction-counterparty-type"
      >
        <span className="client-field__label">
          Контрагент <span className="client-field__required">*</span>
        </span>
        <select
          id="interaction-counterparty-type"
          className="client-field__input"
          value={type}
          onChange={(event) => handleTypeChange(event.target.value as InteractionOwner)}
          disabled={disabled}
        >
          <option value="client">Клиент</option>
          <option value="supplier">Поставщик</option>
        </select>
      </label>

      <label
        className="client-field interaction-field--span-8"
        htmlFor="interaction-counterparty-search"
      >
        <span className="client-field__label">
          {type === 'client' ? 'ФИО клиента' : 'Наименование поставщика'}
        </span>
        <span
          className={`field-error-tip__control interaction-counterparty__search${
            error ? ' field-error-tip__control--invalid' : ''
          }`}
        >
          <input
            id="interaction-counterparty-search"
            className="client-field__input"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              onChange(null);
              onErrorClear();
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            placeholder="Начните вводить для поиска"
            autoComplete="off"
            aria-invalid={Boolean(error)}
            aria-describedby={
              error ? 'interaction-counterparty-search-error' : undefined
            }
            disabled={disabled}
          />
          <FieldErrorTip id="interaction-counterparty-search-error" message={error} />

          {/* Список открывается поверх полей и не сдвигает содержимое окна. */}
          {open && options.length > 0 ? (
            <ul className="interaction-counterparty__options" role="listbox">
              {options.map((option) => (
                <li key={option.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={value?.id === option.id}
                    className="interaction-counterparty__option"
                    onClick={() => select(option)}
                  >
                    {option.name}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </span>
      </label>
    </div>
  );
}
