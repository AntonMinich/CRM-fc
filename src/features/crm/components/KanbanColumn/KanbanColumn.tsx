import type { DragEvent } from 'react';

import { ColumnBody } from '../ColumnBody/ColumnBody';
import { ColumnHeader } from '../ColumnHeader/ColumnHeader';
import type { Deal, KanbanColumn as KanbanColumnModel } from '../../types';
import './KanbanColumn.css';

interface KanbanColumnProps {
  column: KanbanColumnModel;
  onOpenDeal: (deal: Deal) => void;
  /** Сделка перенесена в столбец перетаскиванием: статус меняется на `status`. */
  onDropDeal?: (dealId: string, status: string) => void;
  /** Свёрнутая часть «Завершено»: одновременно свёрнута не более одной. */
  collapsedPart?: string | null;
  /** Переключение свёрнутой части; null — развернуть обе. */
  onTogglePart?: (partId: string | null) => void;
}

/** Приём перетаскиваемой карточки: столбец становится целью переноса. */
function dropTarget(status: string, onDropDeal?: (dealId: string, status: string) => void) {
  return {
    onDragOver: (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
    },
    onDrop: (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      const dealId = event.dataTransfer.getData('text/plain');
      if (dealId !== '') onDropDeal?.(dealId, status);
    },
  };
}

/**
 * Столбец канбана: цветная шапка и карточки сделок по статусу.
 * Столбец с частями («Завершено») делится по высоте на подстолбцы, у каждого
 * своя шапка с суммой и свои карточки. Свёрнутая часть показывает только шапку,
 * а её высоту занимает вторая часть.
 */
export function KanbanColumn({
  column,
  onOpenDeal,
  onDropDeal,
  collapsedPart = null,
  onTogglePart,
}: KanbanColumnProps) {
  if (column.children?.length) {
    return (
      <div className="kanban-column kanban-column--split" data-column-id={column.id}>
        <div className="kanban-column__parts">
          {column.children.map((child) => {
            const collapsed = collapsedPart === child.id;
            return (
              <div
                className={`kanban-part${collapsed ? ' kanban-part--collapsed' : ''}`}
                key={child.id}
                data-column-id={child.id}
                {...dropTarget(child.id, onDropDeal)}
              >
                <ColumnHeader
                  column={child}
                  collapsed={collapsed}
                  onToggle={() => onTogglePart?.(collapsed ? null : child.id)}
                />
                {collapsed ? null : <ColumnBody deals={child.deals} onOpenDeal={onOpenDeal} />}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="kanban-column" data-column-id={column.id} {...dropTarget(column.id, onDropDeal)}>
      <ColumnHeader column={column} />
      <ColumnBody deals={column.deals} onOpenDeal={onOpenDeal} />
    </div>
  );
}
