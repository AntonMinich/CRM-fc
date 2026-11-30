import { formatPhoneForDisplay } from '../../../clients/utils/phone';
import type { Deal } from '../../types';
import './DealCard.css';

interface DealCardProps {
  deal: Deal;
  /** Открытие карточки сделки. */
  onOpen: (deal: Deal) => void;
}

/** Карточка сделки в столбце канбана: наименование, клиент и его телефон. */
export function DealCard({ deal, onOpen }: DealCardProps) {
  return (
    <button type="button" className="deal-card" onClick={() => onOpen(deal)}>
      <span className="deal-card__title">{deal.title}</span>
      {deal.clientFullName !== '' ? (
        <span className="deal-card__client">{deal.clientFullName}</span>
      ) : null}
      {deal.clientPhone !== '' ? (
        <span className="deal-card__phone">{formatPhoneForDisplay(deal.clientPhone)}</span>
      ) : null}
    </button>
  );
}
