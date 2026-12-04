/**
 * Страница «Заявки»: таблица с внутренней прокруткой, отбор по нескольким
 * направлениям, диапазону дат создания и поиск по номеру и наименованию.
 * Состав строк определяет сервер.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Toast } from '../../../../components/Toast/Toast';
import { useDebouncedValue } from '../../../clients/hooks/useDebouncedValue';
import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import {
  fetchServiceDeskDirections,
  fetchServiceDeskRequests,
  fetchServiceDeskStatuses,
} from '../../api/serviceDeskApi';
import type { ServiceDeskDirection, ServiceDeskRequest } from '../../types';
import { CreateTicketModal } from '../CreateTicketModal/CreateTicketModal';
import { TicketCardModal } from '../TicketCardModal/TicketCardModal';
import '../../../interactions/components/InteractionsPanel/InteractionsPanel.css';
import './TicketsPanel.css';

/** Задержка поиска по мере ввода, как в остальных списках. */
const SEARCH_DELAY_MS = 300;

/** «Фамилия И.О.» из полного ФИО для таблицы заявок. */
function shortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  const [last, ...rest] = parts;
  const initials = rest.map((part) => `${part.charAt(0).toUpperCase()}.`).join('');
  return initials ? `${last} ${initials}` : last;
}

type Status = 'loading' | 'ready' | 'error';

interface TicketsPanelProps {
  /** Уведомление об изменении списка: счётчик вкладки «Заявки» обновляется. */
  onChanged?: () => void;
}

export function TicketsPanel({ onChanged }: TicketsPanelProps) {
  const [directions, setDirections] = useState<ServiceDeskDirection[]>([]);
  const [statusOptions, setStatusOptions] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, SEARCH_DELAY_MS);
  const [directionIds, setDirectionIds] = useState<string[]>([]);
  const [statusTitles, setStatusTitles] = useState<string[]>([]);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [requests, setRequests] = useState<ServiceDeskRequest[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [createOpen, setCreateOpen] = useState(false);
  const [cardId, setCardId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; version: number } | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  /** Тихий перезапрос: не показывает «Загрузку…», если список уже загружен. */
  const silentReloadRef = useRef(false);

  const reload = useCallback(() => {
    silentReloadRef.current = true;
    setReloadToken((token) => token + 1);
  }, []);

  const filters = useMemo(
    () => ({
      search: debouncedSearch.trim(),
      directions: directionIds,
      statuses: statusTitles,
      dateFrom,
      dateTo,
    }),
    [debouncedSearch, directionIds, statusTitles, dateFrom, dateTo],
  );

  /** Выбор/снятие направления в отборе. */
  const toggleDirection = useCallback((id: string) => {
    setDirectionIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }, []);

  /** Выбор/снятие статуса в отборе. */
  const toggleStatus = useCallback((title: string) => {
    setStatusTitles((prev) => (prev.includes(title) ? prev.filter((item) => item !== title) : [...prev, title]));
  }, []);

  // Список заявок: отбор выполняет сервер по функции видимости. Тихий перезапрос
  // (после правки карточки) обновляет строки без мигания «Загрузки».
  useEffect(() => {
    const silent = silentReloadRef.current;
    silentReloadRef.current = false;
    const controller = new AbortController();
    if (!silent) setStatus('loading');
    void fetchServiceDeskRequests(filters, controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return;
        setRequests(items);
        setStatus('ready');
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        if (!silent) {
          setRequests([]);
          setStatus('error');
        }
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

  // Статусы нужны фильтру заявок.
  useEffect(() => {
    const controller = new AbortController();
    void fetchServiceDeskStatuses(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setStatusOptions(list);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const hasActiveFilters =
    search.trim() !== '' ||
    directionIds.length > 0 ||
    statusTitles.length > 0 ||
    dateFrom !== '' ||
    dateTo !== '';

  const directionLabel =
    directionIds.length === 0
      ? 'Все'
      : directionIds.length === 1
        ? (directions.find((item) => item.id === directionIds[0])?.title ?? 'Выбрано: 1')
        : `Выбрано: ${directionIds.length}`;

  /** Подпись отбора по статусам: «Все» или выбранные. */
  const statusLabel =
    statusTitles.length === 0
      ? 'Все'
      : statusTitles.length === 1
        ? statusTitles[0]
        : `Выбрано: ${statusTitles.length}`;

  return (
    <div className="crm-view interactions-board sd-tickets">
      <div className="sd-tickets__toolbar">
        <button type="button" className="create-button" onClick={() => setCreateOpen(true)}>
          Создать заявку
        </button>

        <div className="interactions-board__field sd-tickets__multi">
          <span className="interactions-board__label">Направление</span>
          <details className="sd-tickets__multi-dropdown">
            <summary className="interactions-board__control sd-tickets__multi-summary">
              {directionLabel}
            </summary>
            <div className="sd-tickets__multi-panel">
              {directions.map((item) => (
                <label key={item.id} className="sd-tickets__multi-item">
                  <input
                    type="checkbox"
                    checked={directionIds.includes(item.id)}
                    onChange={() => toggleDirection(item.id)}
                  />
                  <span>{item.title}</span>
                </label>
              ))}
            </div>
          </details>
        </div>

        <div className="interactions-board__field sd-tickets__multi">
          <span className="interactions-board__label">Статус</span>
          <details className="sd-tickets__multi-dropdown">
            <summary className="interactions-board__control sd-tickets__multi-summary">
              {statusLabel}
            </summary>
            <div className="sd-tickets__multi-panel">
              {statusOptions.map((title) => (
                <label key={title} className="sd-tickets__multi-item">
                  <input
                    type="checkbox"
                    checked={statusTitles.includes(title)}
                    onChange={() => toggleStatus(title)}
                  />
                  <span>{title}</span>
                </label>
              ))}
            </div>
          </details>
        </div>

        <label className="interactions-board__field" htmlFor="sd-filter-date-from">
          <span className="interactions-board__label">Дата с</span>
          <input
            id="sd-filter-date-from"
            className="interactions-board__control"
            type="date"
            value={dateFrom}
            onChange={(event) => setDateFrom(event.target.value)}
          />
        </label>

        <label className="interactions-board__field" htmlFor="sd-filter-date-to">
          <span className="interactions-board__label">Дата по</span>
          <input
            id="sd-filter-date-to"
            className="interactions-board__control"
            type="date"
            value={dateTo}
            onChange={(event) => setDateTo(event.target.value)}
          />
        </label>

        <button
          type="button"
          className="interactions__filter interactions-board__reset"
          onClick={() => {
            setSearch('');
            setDirectionIds([]);
            setStatusTitles([]);
            setDateFrom('');
            setDateTo('');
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
                <th scope="col">Исполнитель</th>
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
                  <td>{shortName(request.initiatorFullName)}</td>
                  <td>{request.assigneeFullName ? shortName(request.assigneeFullName) : '—'}</td>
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

      <TicketCardModal
        requestId={cardId}
        onClose={() => setCardId(null)}
        onChanged={() => {
          // Таблица заявок и счётчик вкладки обновляются без перезагрузки страницы.
          reload();
          onChanged?.();
        }}
      />

      <Toast visible={toast !== null} version={toast?.version ?? 0} onClose={() => setToast(null)}>
        {toast?.message ?? ''}
      </Toast>
    </div>
  );
}
