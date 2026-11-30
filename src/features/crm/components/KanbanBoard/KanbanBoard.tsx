import { KanbanColumn } from '../KanbanColumn/KanbanColumn';
import type { Deal, KanbanColumn as KanbanColumnModel } from '../../types';
import './KanbanBoard.css';

interface KanbanBoardProps {
  columns: readonly KanbanColumnModel[];
  onOpenDeal: (deal: Deal) => void;
  /** Свёрнутая часть «Завершено»: одновременно свёрнута не более одной. */
  collapsedPart?: string | null;
  onTogglePart?: (partId: string | null) => void;
}

/**
 * Доска канбана: столбцы выбранной CRM в одном горизонтальном ряду.
 * При недостатке ширины прокручивается только доска. Область доски
 * фокусируема, поэтому прокрутка доступна и с клавиатуры.
 */
export function KanbanBoard({
  columns,
  onOpenDeal,
  collapsedPart = null,
  onTogglePart,
}: KanbanBoardProps) {
  return (
    <div className="kanban-board" role="region" aria-label="Канбан сделок" tabIndex={0}>
      {columns.map((column) => (
        <KanbanColumn
          key={column.id}
          column={column}
          onOpenDeal={onOpenDeal}
          collapsedPart={collapsedPart}
          onTogglePart={onTogglePart}
        />
      ))}
    </div>
  );
}
