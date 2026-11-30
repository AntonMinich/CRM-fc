import { CreateButton } from '../CreateButton/CreateButton';
import { CrmTypeSelect } from '../CrmTypeSelect/CrmTypeSelect';
import type { DealsCrmType } from '../../config/crmType';
// Стили полей отбора берём из существующих фильтров раздела «Взаимодействия».
import '../../../interactions/components/InteractionsBoard/InteractionsBoard.css';
import '../../../interactions/components/InteractionsPanel/InteractionsPanel.css';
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
  /** Сброс отбора и поиска; неактивна, когда сбрасывать нечего. */
  onReset: () => void;
  hasFilter: boolean;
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
  onReset,
  hasFilter,
}: CRMToolbarProps) {
  return (
    <div className="crm-toolbar">
      <CreateButton onClick={onCreate} />
      <CrmTypeSelect value={crmType} onChange={onCrmTypeChange} />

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
