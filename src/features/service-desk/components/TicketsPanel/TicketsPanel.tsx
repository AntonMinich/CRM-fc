/**
 * Страница «Заявки»: таблица с внутренней прокруткой, фильтр по направлению
 * и поиск по номеру и наименованию. Состав строк определяет сервер.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';

import { Toast } from '../../../../components/Toast/Toast';
import { useDebouncedValue } from '../../../clients/hooks/useDebouncedValue';
import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import {
  fetchServiceDeskDirections,
  fetchServiceDeskRequests,
} from '../../api/serviceDeskApi';
import type { ServiceDeskDirection, ServiceDeskRequest } from '../../types';
import { CreateTicketModal } from '../CreateTicketModal/CreateTicketModal';
import { TicketCardModal } from '../TicketCardModal/TicketCardModal';
import '../../../interactions/components/InteractionsPanel/InteractionsPanel.css';
import './TicketsPanel.css';

/** Задержка поиска по мере ввода, как в остальных списках. */
const SEARCH_DELAY_MS = 300;

type Status = 'loading' | 'ready' | 'error';

interface TicketsPanelProps {
  /** Уведомление об изменении списка: счётчик вкладки «Заявки» обновляется. */
  onChanged?: () => void;
}

export function TicketsPanel({ onChanged }: TicketsPanelProps) {
  const [directions, setDirections] = useState<ServiceDeskDirection[]>([]);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, SEARCH_DELAY_MS);
  const [direction, setDirection] = useState('all');
  const [date, setDate] = useState('');
  const [requests, setRequests] = useState<ServiceDeskRequest[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [createOpen, setCreateOpen] = useState(false);
  const [cardId, setCardId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; version: number } | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  const filters = useMemo(
    () => ({ search: debouncedSearch.trim(), direction, date }),
    [debouncedSearch, direction, date],
  );

  // Список заявок: отбор выполняет сервер по функции видимости.
  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    void fetchServiceDeskRequests(filters, controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return;
        setRequests(items);
        setStatus('ready');
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setRequests([]);
        setStatus('error');
      });
    return () => controller.abort();
  }, [filters, reloadToken]);

  // Направления нужны фильтру и форме создания заявки.
  useEffect(() => {
    const controller = new AbortController();
    void fetchServiceDeskDirections({}, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setDirections(list);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const hasActiveFilters = search.trim() !== '' || direction !== 'all' || date !== '';

  return (
    <div className="crm-view interactions-board sd-tickets">
      <div className="sd-tickets__toolbar">
        <button type="button" className="create-button" onClick={() => setCreateOpen(true)}>
          Создать заявку
        </button>

        <label className="interactions-board__field" htmlFor="sd-filter-direction">
          <span className="interactions-board__label">Направление</span>
          <select
            id="sd-filter-direction"
            className="interactions-board__control"
            value={direction}
            onChange={(event) => setDirection(event.target.value)}
          >
            <option value="all">Все</option>
            {directions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </label>

        <label className="interactions-board__field" htmlFor="sd-filter-date">
          <span className="interactions-board__label">Дата</span>
          <input
            id="sd-filter-date"
            className="interactions-board__control"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </label>

        <button
          type="button"
          className="interactions__filter interactions-board__reset"
          onClick={() => {
            setSearch('');
            setDirection('all');
            setDate('');
          }}
        >
          Сбросить
        </button>

        <input
          className="client-search sd-tickets__search"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Поиск по номеру или наименованию…"
          aria-label="Поиск по номеру или наименованию"
          autoComplete="off"
        />
      </div>

      {status === 'loading' ? (
        <div className="client-table-wrap interactions-board__wrap">
          <p className="client-table-state">
            <span className="client-spinner" aria-hidden="true" />
            Загрузка…
          </p>
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="client-table-wrap interactions-board__wrap">
          <div className="client-table-state client-table-state--error">
            <p className="client-table-state__text">Не удалось загрузить заявки</p>
            <button type="button" className="client-retry" onClick={reload}>
              Повторить
            </button>
          </div>
        </div>
      ) : null}

      {status === 'ready' && requests.length === 0 ? (
        <div className="client-table-wrap interactions-board__wrap">
          <p className="client-table-state">
            {hasActiveFilters ? 'Заявки не найдены' : 'Заявок пока нет'}
          </p>
        </div>
      ) : null}

      {status === 'ready' && requests.length > 0 ? (
        <div className="client-table-wrap interactions-board__wrap sd-tickets__wrap">
          <table className="client-table interactions-table sd-tickets__table">
            <thead>
              <tr>
                <th scope="col">Номер</th>
                <th scope="col">Наименование</th>
                <th scope="col">Направление</th>
                <th scope="col">Инициатор</th>
                <th scope="col">Статус</th>
                <th scope="col">Дата создания</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((request) => (
                <tr key={request.id} onClick={() => setCardId(request.id)}>
                  <td>
                    <button
                      type="button"
                      className="client-row-open"
                      onClick={() => setCardId(request.id)}
                    >
                      {request.numberLabel}
                    </button>
                  </td>
                  <td>
                    <span className="interaction-title">{request.title}</span>
                  </td>
                  <td>{request.directionTitle}</td>
                  <td>{request.initiatorFullName}</td>
                  <td>{request.statusTitle}</td>
                  <td>{formatDateTime(request.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <CreateTicketModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(ticket) => {
          setCreateOpen(false);
          setToast({ message: `Заявка ${ticket.numberLabel} создана`, version: Date.now() });
          reload();
          onChanged?.();
        }}
      />

      <TicketCardModal requestId={cardId} onClose={() => setCardId(null)} />

      <Toast visible={toast !== null} version={toast?.version ?? 0} onClose={() => setToast(null)}>
        {toast?.message ?? ''}
      </Toast>
    </div>
  );
}
