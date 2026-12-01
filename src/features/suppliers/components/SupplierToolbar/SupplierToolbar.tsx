import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

import { CreateButton } from '../../../crm/components/CreateButton/CreateButton';
import type { ResponsibleUser } from '../../../clients/types';
import '../../../clients/components/ClientToolbar/ClientToolbar.css';

interface SupplierToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  onCreateClick: () => void;
  createButtonRef?: RefObject<HTMLButtonElement | null>;
  /** Отбор по ответственным: идентификаторы выбранных пользователей. */
  responsible: string[];
  onResponsibleChange: (ids: string[]) => void;
  /** Справочник пользователей для отбора. */
  users: ResponsibleUser[];
}

/** Флажок ответственного: повторный выбор снимает его. */
function toggleResponsible(current: string[], id: string): string[] {
  return current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
}

/** Краткая сводка выбранных: ФИО или «Выбрано: 2». */
function responsibleSummary(selected: string[], users: ResponsibleUser[]): string {
  if (selected.length === 0) return 'Все ответственные';
  if (selected.length === 1) {
    return users.find((user) => user.id === selected[0])?.fullName ?? 'Выбрано: 1';
  }
  return `Выбрано: ${selected.length}`;
}

/**
 * Панель действий вкладки «Поставщики»: кнопка «Создать», отбор по ответственным
 * и поиск. Поиск выполняется по мере ввода, без отдельной кнопки.
 */
export function SupplierToolbar({
  search,
  onSearchChange,
  onCreateClick,
  createButtonRef,
  responsible,
  onResponsibleChange,
  users,
}: SupplierToolbarProps) {
  /** Список ответственных открыт: панель показывается поверх содержимого. */
  const [responsibleOpen, setResponsibleOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement | null>(null);

  // Клик вне списка закрывает его.
  useEffect(() => {
    if (!responsibleOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (!filterRef.current?.contains(event.target as Node)) setResponsibleOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [responsibleOpen]);

  return (
    <div className="client-toolbar">
      <CreateButton onClick={onCreateClick} buttonRef={createButtonRef} />
      <div className="responsible-filter" ref={filterRef}>
        <button
          type="button"
          className="responsible-filter__toggle"
          aria-expanded={responsibleOpen}
          aria-haspopup="listbox"
          onClick={() => setResponsibleOpen((previous) => !previous)}
        >
          {responsibleSummary(responsible, users)}
        </button>
        {responsibleOpen ? (
          <div
            className="responsible-filter__panel"
            role="listbox"
            aria-multiselectable="true"
            aria-label="Ответственный"
          >
            {users.map((user) => (
              <label key={user.id} className="responsible-filter__option">
                <input
                  type="checkbox"
                  checked={responsible.includes(user.id)}
                  onChange={() => onResponsibleChange(toggleResponsible(responsible, user.id))}
                />
                <span>{user.fullName}</span>
              </label>
            ))}
            <button
              type="button"
              className="responsible-filter__reset"
              onClick={() => onResponsibleChange([])}
            >
              Сбросить
            </button>
          </div>
        ) : null}
      </div>
      <input
        className="client-search"
        type="search"
        value={search}
        onChange={(event) => onSearchChange(event.target.value)}
        placeholder="Поиск по наименованию, УНП или телефону"
        aria-label="Поиск по наименованию, УНП или телефону"
        autoComplete="off"
      />
    </div>
  );
}
