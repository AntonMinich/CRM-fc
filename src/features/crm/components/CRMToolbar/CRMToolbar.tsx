import { useEffect, useRef, useState } from 'react';

import { CreateButton } from '../CreateButton/CreateButton';
import { CrmTypeSelect } from '../CrmTypeSelect/CrmTypeSelect';
import type { DealsCrmType } from '../../config/crmType';
import type { ResponsibleUser } from '../../../clients/types';
// Стили полей отбора берём из существующих фильтров раздела «Взаимодействия».
import '../../../interactions/components/InteractionsBoard/InteractionsBoard.css';
import '../../../interactions/components/InteractionsPanel/InteractionsPanel.css';
// Стили отбора по ответственным — те же, что в списках клиентов и поставщиков.
import '../../../clients/components/ClientToolbar/ClientToolbar.css';
import './CRMToolbar.css';

interface CRMToolbarProps {
  onCreate: () => void;
  /** Тип CRM: от него зависит число столбцов канбана. */
  crmType: DealsCrmType;
  onCrmTypeChange: (value: DealsCrmType) => void;
  /** Поиск по наименованию сделки, ФИО клиента и телефону. */
  search: string;
  onSearchChange: (value: string) => void;
  /** Отбор по дате создания сделки. */
  dateFrom: string;
  onDateFromChange: (value: string) => void;
  dateTo: string;
  onDateToChange: (value: string) => void;
  /** Отбор по ответственным: идентификаторы выбранных пользователей. */
  responsible: string[];
  onResponsibleChange: (ids: string[]) => void;
  /** Справочник пользователей для отбора. */
  users: ResponsibleUser[];
  /** Сброс отбора и поиска; неактивна, когда сбрасывать нечего. */
  onReset: () => void;
  hasFilter: boolean;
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
 * Панель действий CRM: кнопка «Создать», выбор CRM, отбор по дате создания
 * сделки, поиск и сброс — всё в одной строке.
 */
export function CRMToolbar({
  onCreate,
  crmType,
  onCrmTypeChange,
  search,
  onSearchChange,
  dateFrom,
  onDateFromChange,
  dateTo,
  onDateToChange,
  responsible,
  onResponsibleChange,
  users,
  onReset,
  hasFilter,
}: CRMToolbarProps) {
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
    <div className="crm-toolbar">
      <CreateButton onClick={onCreate} />
      <CrmTypeSelect value={crmType} onChange={onCrmTypeChange} />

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
        id="deals-date-from"
        className="interactions-board__control crm-toolbar__date"
        type="date"
        value={dateFrom}
        onChange={(event) => onDateFromChange(event.target.value)}
        aria-label="Дата создания с"
        title="Дата создания с"
      />
      <input
        id="deals-date-to"
        className="interactions-board__control crm-toolbar__date"
        type="date"
        value={dateTo}
        onChange={(event) => onDateToChange(event.target.value)}
        aria-label="Дата создания по"
        title="Дата создания по"
      />

      <input
        className="interactions-board__control crm-toolbar__search"
        type="search"
        value={search}
        onChange={(event) => onSearchChange(event.target.value)}
        placeholder="Поиск: наименование, клиент, телефон…"
        aria-label="Поиск по сделкам"
        autoComplete="off"
      />

      <button
        type="button"
        className="interactions__filter crm-toolbar__reset"
        onClick={onReset}
        disabled={!hasFilter}
      >
        Сбросить
      </button>
    </div>
  );
}
