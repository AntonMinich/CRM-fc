import { formatPhoneForDisplay } from '../../../clients/utils/phone';
import { isDealInitialStage } from '../../config/crmType';
import { dealCardValue } from '../../utils/dealValue';
import { formatMoney } from '../../utils/formatMoney';
import type { Deal } from '../../types';
import './DealCard.css';

interface DealCardProps {
  deal: Deal;
  /** Открытие карточки сделки. */
  onOpen: (deal: Deal) => void;
}

/**
 * Карточка сделки в столбце канбана: наименование, клиент, его телефон и сумма.
 * На первом этапе («Новая») показывается «Потенциал» сделки, на остальных —
 * стоимость действующего графика, а без графика — «Потенциал».
 */
export function DealCard({ deal, onOpen }: DealCardProps) {
  const value = dealCardValue(
    isDealInitialStage(deal.crmType, deal.status),
    deal.potential,
    deal.activeScheduleValue,
  );
  return (
    <button
      type="button"
      className={`deal-card${
        deal.awaitingCommitteeRestart ? ' deal-card--awaiting-restart' : ''
      }`}
      draggable
      onDragStart={(event) => {
        // Идентификатор перетаскиваемой сделки читает столбец-приёмник.
        event.dataTransfer.setData('text/plain', deal.id);
        event.dataTransfer.effectAllowed = 'move';
      }}
      onClick={() => onOpen(deal)}
    >
      <span className="deal-card__row">
        <span className="deal-card__title">{deal.title}</span>
        <span className="deal-card__value">{formatMoney(value)}</span>
      </span>
      {deal.clientFullName !== '' ? (
        <span className="deal-card__client">{deal.clientFullName}</span>
      ) : null}
      {deal.clientPhone !== '' ? (
        <span className="deal-card__phone">{formatPhoneForDisplay(deal.clientPhone)}</span>
      ) : null}
    </button>
  );
}
