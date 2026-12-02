/**
 * Управление статусом заявки в карточке: «Взять в работу», список допустимых
 * переходов и обязательные поля перехода (причина, заявка-дубликат).
 */

import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '../../../auth/AuthContext';
import {
  ServiceDeskApiError,
  changeServiceDeskStatus,
  fetchServiceDeskTickets,
  fetchServiceDeskTransitions,
  type ServiceDeskTransition,
} from '../../api/serviceDeskApi';
import type { ServiceDeskTicket, ServiceDeskTicketFilters } from '../../types';

interface TicketStatusControlProps {
  ticket: ServiceDeskTicket;
  onChanged: () => void;
  /** Открытие окна «Взять в работу». */
  onTake: () => void;
}

const EMPTY_FILTERS: ServiceDeskTicketFilters = {
  search: '',
  project: 'all',
  type: 'all',
  platform: 'all',
  status: 'all',
  responsible: 'all',
  initiator: 'all',
  dateFrom: '',
  dateTo: '',
  unassigned: false,
};

export function TicketStatusControl({ ticket, onChanged, onTake }: TicketStatusControlProps) {
  const { user } = useAuth();
  const [transitions, setTransitions] = useState<ServiceDeskTransition[]>([]);
  const [nextCode, setNextCode] = useState('');
  const [comment, setComment] = useState('');
  const [duplicateId, setDuplicateId] = useState('');
  const [duplicates, setDuplicates] = useState<ServiceDeskTicket[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** Взять в работу может сотрудник IT и полный доступ. */
  const canTake =
    ticket.statusCode === 'new' && (user?.sdRole === 'it' || user?.sdRole === 'full');

  const reload = useCallback(async (signal?: AbortSignal) => {
    const list = await fetchServiceDeskTransitions(ticket.id, signal);
    setTransitions(list);
    setNextCode((previous) =>
      list.some((item) => item.code === previous) ? previous : (list[0]?.code ?? ''),
    );
  }, [ticket.id]);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    void reload(controller.signal).catch(() => undefined);
    return () => controller.abort();
  }, [reload, ticket.statusCode]);

  // Список заявок для выбора дубликата.
  useEffect(() => {
    const controller = new AbortController();
    void fetchServiceDeskTickets(EMPTY_FILTERS, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setDuplicates(items.filter((item) => item.id !== ticket.id));
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [ticket.id]);

  const selected = transitions.find((item) => item.code === nextCode) ?? null;

  const apply = () => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    void changeServiceDeskStatus(ticket.id, {
      status_code: selected.code,
      comment: selected.requires_comment ? comment : null,
      duplicate_ticket_id: selected.requires_ticket ? duplicateId : null,
    })
      .then(() => {
        setComment('');
        setDuplicateId('');
        onChanged();
      })
      .catch((caught) => {
        setError(
          caught instanceof ServiceDeskApiError
            ? (caught.fieldErrors?.comment ??
              caught.fieldErrors?.duplicate_ticket_id ??
              caught.message)
            : 'Не удалось изменить статус',
        );
      })
      .finally(() => setBusy(false));
  };

  if (canTake) {
    return (
      <div className="sd-ticket__status-control">
        <button
          type="button"
          className="client-button client-button--primary"
          onClick={onTake}
        >
          Взять в работу
        </button>
      </div>
    );
  }

  if (transitions.length === 0) return null;

  return (
    <div className="sd-ticket__status-control">
      <select
        className="dictionaries__input sd-settings__select"
        value={nextCode}
        onChange={(event) => setNextCode(event.target.value)}
        aria-label="Новый статус"
        disabled={busy}
      >
        {transitions.map((item) => (
          <option key={item.code} value={item.code}>
            {item.title}
          </option>
        ))}
      </select>

      {selected?.requires_comment ? (
        <input
          className="dictionaries__input sd-ticket__status-comment"
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          placeholder="Причина (обязательно)"
          aria-label="Причина смены статуса"
          maxLength={5000}
          disabled={busy}
        />
      ) : null}

      {selected?.requires_ticket ? (
        <select
          className="dictionaries__input sd-settings__select"
          value={duplicateId}
          onChange={(event) => setDuplicateId(event.target.value)}
          aria-label="Заявка-дубликат"
          disabled={busy}
        >
          <option value="">Выберите заявку</option>
          {duplicates.map((item) => (
            <option key={item.id} value={item.id}>
              {item.numberLabel} · {item.title}
            </option>
          ))}
        </select>
      ) : null}

      <button
        type="button"
        className="client-button client-button--secondary"
        onClick={apply}
        disabled={busy || nextCode === ''}
      >
        Применить статус
      </button>

      {error ? (
        <p className="dictionaries__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
