/**
 * Карточка заявки Service Desk: шапка с номером, статусом и сроками,
 * вкладки «Описание», «Комментарии» и «История».
 * Чужая заявка по прямой ссылке не открывается — показывается «Нет доступа».
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import { ServiceDeskApiError, fetchServiceDeskTicket } from '../../api/serviceDeskApi';
import type { ServiceDeskTicket } from '../../types';
import { TicketCommentsTab } from './TicketCommentsTab';
import { TicketDescriptionTab } from './TicketDescriptionTab';
import { TicketHistoryTab } from './TicketHistoryTab';
import { TicketStatusControl } from './TicketStatusControl';
import { TakeToWorkModal } from '../TakeToWorkModal/TakeToWorkModal';
import { slaIndicatorText, slaStateClass } from '../../utils/slaDisplay';
import '../../../clients/components/ClientForm/ClientForm.css';
import './TicketCardModal.css';

interface TicketCardModalProps {
  /** Идентификатор открытой заявки; null — окно закрыто. */
  ticketId: string | null;
  onClose: () => void;
  /** Изменения в карточке: список заявок перечитывается. */
  onChanged?: () => void;
}

type Tab = 'description' | 'comments' | 'history';
type Status = 'loading' | 'ready' | 'error' | 'denied';

const TABS: { id: Tab; label: string }[] = [
  { id: 'description', label: 'Описание' },
  { id: 'comments', label: 'Комментарии' },
  { id: 'history', label: 'История' },
];

export function TicketCardModal({ ticketId, onClose, onChanged }: TicketCardModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [ticket, setTicket] = useState<ServiceDeskTicket | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [tab, setTab] = useState<Tab>('description');
  const [reloadToken, setReloadToken] = useState(0);
  /** Открыто окно «Взять в работу». */
  const [takeOpen, setTakeOpen] = useState(false);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  // Загрузка карточки: отказ доступа показывается отдельным состоянием.
  useEffect(() => {
    if (!ticketId) return;
    const controller = new AbortController();
    setStatus('loading');
    void fetchServiceDeskTicket(ticketId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setTicket(data);
        setStatus('ready');
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setTicket(null);
        setStatus(
          error instanceof ServiceDeskApiError && error.status === 403 ? 'denied' : 'error',
        );
      });
    return () => controller.abort();
  }, [ticketId, reloadToken]);

  // При открытии показывается первая вкладка.
  useEffect(() => {
    if (ticketId) setTab('description');
  }, [ticketId]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (ticketId && !dialog.open) dialog.showModal();
    if (!ticketId && dialog.open) dialog.close();
  }, [ticketId]);

  /** Изменение заявки: карточка и список обновляются. */
  const handleChanged = useCallback(() => {
    reload();
    onChanged?.();
  }, [onChanged, reload]);

  return (
    <dialog
      ref={dialogRef}
      className="client-modal sd-ticket"
      aria-labelledby="sd-ticket-card-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <button type="button" className="client-modal__close" aria-label="Закрыть" onClick={onClose}>
        ×
      </button>

      {status === 'loading' ? (
        <p className="client-table-state">
          <span className="client-spinner" aria-hidden="true" />
          Загрузка…
        </p>
      ) : null}

      {status === 'denied' ? <p className="client-table-state">Нет доступа</p> : null}

      {status === 'error' ? (
        <div className="client-table-state client-table-state--error">
          <p className="client-table-state__text">Не удалось загрузить заявку</p>
          <button type="button" className="client-retry" onClick={reload}>
            Повторить
          </button>
        </div>
      ) : null}

      {status === 'ready' && ticket ? (
        <>
          <header className="sd-ticket__head">
            <div className="sd-ticket__head-main">
              <span className="sd-ticket__number">{ticket.numberLabel}</span>
              <h2 className="sd-ticket__title" id="sd-ticket-card-title">
                {ticket.title}
              </h2>
            </div>
            <span
              className="sd-ticket__status"
              style={
                ticket.statusColor
                  ? { borderColor: ticket.statusColor, color: ticket.statusColor }
                  : undefined
              }
            >
              {ticket.statusTitle}
            </span>
          </header>

          <dl className="sd-ticket__facts">
            <div className="sd-ticket__fact">
              <dt>Инициатор</dt>
              <dd>{ticket.initiatorFullName}</dd>
            </div>
            <div className="sd-ticket__fact">
              <dt>Ответственный</dt>
              <dd>{ticket.responsibleFullName ?? 'Не назначен'}</dd>
            </div>
            <div className="sd-ticket__fact">
              <dt>Плановый срок</dt>
              <dd>{ticket.plannedDueAt ? formatDateTime(ticket.plannedDueAt) : '—'}</dd>
            </div>
            <div className="sd-ticket__fact">
              <dt>Фактический срок</dt>
              <dd>{ticket.closedAt ? formatDateTime(ticket.closedAt) : '—'}</dd>
            </div>
            <div className="sd-ticket__fact">
              <dt>SLA реакции</dt>
              <dd>
                <span className={`sd-sla ${slaStateClass(ticket.sla.reaction.state)}`}>
                  {slaIndicatorText(ticket.sla.reaction)}
                </span>
              </dd>
            </div>
            <div className="sd-ticket__fact">
              <dt>SLA решения</dt>
              <dd>
                <span className={`sd-sla ${slaStateClass(ticket.sla.solution.state)}`}>
                  {slaIndicatorText(ticket.sla.solution)}
                </span>
              </dd>
            </div>
          </dl>

          <TicketStatusControl
            ticket={ticket}
            onChanged={handleChanged}
            onTake={() => setTakeOpen(true)}
          />

          <div className="client-tabs" role="tablist" aria-label="Разделы карточки заявки">
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                id={`sd-ticket-tab-${item.id}`}
                className={`client-tab${tab === item.id ? ' client-tab--active' : ''}`}
                aria-selected={tab === item.id}
                aria-controls={`sd-ticket-panel-${item.id}`}
                tabIndex={tab === item.id ? 0 : -1}
                onClick={() => setTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div
            className="sd-ticket__body"
            role="tabpanel"
            id={`sd-ticket-panel-${tab}`}
            aria-labelledby={`sd-ticket-tab-${tab}`}
          >
            {tab === 'description' ? (
              <TicketDescriptionTab ticket={ticket} onChanged={handleChanged} />
            ) : null}
            {tab === 'comments' ? (
              <TicketCommentsTab ticket={ticket} onChanged={handleChanged} />
            ) : null}
            {tab === 'history' ? <TicketHistoryTab ticketId={ticket.id} /> : null}
          </div>

          <TakeToWorkModal
            ticket={takeOpen ? ticket : null}
            onClose={() => setTakeOpen(false)}
            onChanged={handleChanged}
          />
        </>
      ) : null}
    </dialog>
  );
}
