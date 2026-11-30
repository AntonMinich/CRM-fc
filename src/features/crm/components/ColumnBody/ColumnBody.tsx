import { DealCard } from '../DealCard/DealCard';
import type { Deal } from '../../types';
import './ColumnBody.css';

interface ColumnBodyProps {
  deals: readonly Deal[];
  onOpenDeal: (deal: Deal) => void;
}

/**
 * Тело столбца: карточки сделок, попавших в этот столбец по статусу.
 * Прокручивается отдельно от шапки, чтобы при вертикальной прокрутке карточек
 * шапка оставалась видимой.
 */
export function ColumnBody({ deals, onOpenDeal }: ColumnBodyProps) {
  return (
    <div className="column-body">
      <div className="column-body__list">
        {deals.map((deal) => (
          <DealCard key={deal.id} deal={deal} onOpen={onOpenDeal} />
        ))}
      </div>
    </div>
  );
}
