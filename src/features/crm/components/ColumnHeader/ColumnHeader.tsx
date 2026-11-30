import { ChevronIcon } from '../../../../components/icons/ChevronIcon';
import { ColumnTitle } from '../ColumnTitle/ColumnTitle';
import { ContractValueTotal } from '../ContractValueTotal/ContractValueTotal';
import type { KanbanColumn as KanbanColumnModel } from '../../types';
import './ColumnHeader.css';

interface ColumnHeaderProps {
  column: KanbanColumnModel;
  /** Части «Завершено» сворачиваются: обработчик клика по шапке и кнопке. */
  onToggle?: () => void;
  /** Часть свёрнута: карточки скрыты, остаётся только шапка. */
  collapsed?: boolean;
}

/**
 * Шапка столбца: название и сумма контрактной стоимости сделок в работе —
 * двумя строками, обе выровнены по левому краю.
 * У сворачиваемых частей справа от названия — кнопка-шеврон.
 */
export function ColumnHeader({ column, onToggle, collapsed = false }: ColumnHeaderProps) {
  return (
    <div
      className={`column-header${onToggle ? ' column-header--toggleable' : ''}`}
      style={{ backgroundColor: column.headerColor }}
      onClick={onToggle}
    >
      <span className="column-header__line">
        <ColumnTitle>{column.title}</ColumnTitle>
        {onToggle ? (
          <button
            type="button"
            className="column-header__toggle"
            aria-expanded={!collapsed}
            title={collapsed ? 'Развернуть' : 'Свернуть'}
            aria-label={collapsed ? 'Развернуть' : 'Свернуть'}
            onClick={(event) => {
              // Клик по кнопке не должен срабатывать дважды — через шапку.
              event.stopPropagation();
              onToggle();
            }}
          >
            <ChevronIcon />
          </button>
        ) : null}
      </span>
      <ContractValueTotal totals={column.totals} />
    </div>
  );
}
