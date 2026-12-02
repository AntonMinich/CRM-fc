/**
 * Раздел «Комитет»: список комитетов с отбором по дате создания, инициатору и
 * статусу. Карточка открывается по клику на запись; удаления нет — записи
 * комитетов хранятся все, старые остаются в истории сделки.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { useDebouncedValue } from '../../../clients/hooks/useDebouncedValue';
import { fetchResponsibleUsers } from '../../../clients/api/clientsApi';
import type { ResponsibleUser } from '../../../clients/types';
import { fetchCommittees, type CommitteeFilter } from '../../api/committeesApi';
import type { CommitteeStatus, CommitteeSummary } from '../../types';
import {
  COMMITTEE_STATUS_OPTIONS,
  committeeStatusTone,
  formatCommitteeMoment,
} from '../../utils/committeeDisplay';
import { CommitteeCardModal } from '../CommitteeCardModal/CommitteeCardModal';
// Стили панели отбора — те же, что на страницах списков CRM.
import '../../../crm/components/CRMToolbar/CRMToolbar.css';
import '../../../clients/components/ClientToolbar/ClientToolbar.css';
import '../../../interactions/components/InteractionsBoard/InteractionsBoard.css';
import '../../../interactions/components/InteractionsPanel/InteractionsPanel.css';
import './CommitteePanel.css';

/** Задержка поиска по мере ввода. */
const SEARCH_DELAY_MS = 300;

type Status = 'loading' | 'ready' | 'error';

/** Флажок инициатора: повторный выбор снимает его. */
function toggleId(current: string[], id: string): string[] {
  return current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
}

/** Краткая сводка выбранных инициаторов. */
function initiatorSummary(selected: string[], users: ResponsibleUser[]): string {
  if (selected.length === 0) return 'Все инициаторы';
  if (selected.length === 1) {
    return users.find((user) => user.id === selected[0])?.fullName ?? 'Выбрано: 1';
  }
  return `Выбрано: ${selected.length}`;
}

export function CommitteePanel() {
  const [items, setItems] = useState<CommitteeSummary[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, SEARCH_DELAY_MS);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  /** Отбор по инициаторам: идентификаторы выбранных пользователей. */
  const [initiator, setInitiator] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [users, setUsers] = useState<ResponsibleUser[]>([]);
  const [initiatorOpen, setInitiatorOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement | null>(null);
  /** Открытая карточка комитета; null — окно закрыто. */
  const [openId, setOpenId] = useState<string | null>(null);
  const rowTriggerRef = useRef<HTMLButtonElement | null>(null);
  const wasOpen = useRef(false);
  /** Переход из уведомления: карточка открывается по ссылке /committees?open=… */
  const [searchParams] = useSearchParams();
  const entryId = searchParams.get('open');
  const handledEntryRef = useRef<string | null>(null);

  const filters = useMemo<CommitteeFilter>(
    () => ({
      search: debouncedSearch.trim(),
      dateFrom,
      dateTo,
      initiator,
      status: statusFilter,
    }),
    [debouncedSearch, dateFrom, dateTo, initiator, statusFilter],
  );

  const load = useCallback(async (active: CommitteeFilter, signal?: AbortSignal) => {
    setStatus('loading');
    try {
      const list = await fetchCommittees(active, signal);
      if (signal?.aborted) return;
      setItems(list);
      setStatus('ready');
    } catch {
      if (signal?.aborted) return;
      setItems([]);
      setStatus('error');
    }
  }, []);

  // Смена отбора перечитывает список.
  useEffect(() => {
    const controller = new AbortController();
    void load(filters, controller.signal);
    return () => controller.abort();
  }, [filters, load]);

  // Справочник пользователей нужен отбору по инициатору.
  useEffect(() => {
    const controller = new AbortController();
    void fetchResponsibleUsers(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setUsers(list);
      })
      .catch(() => {
        if (!controller.signal.aborted) setUsers([]);
      });
    return () => controller.abort();
  }, []);

  // Клик вне списка инициаторов закрывает его.
  useEffect(() => {
    if (!initiatorOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (!filterRef.current?.contains(event.target as Node)) setInitiatorOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [initiatorOpen]);

  // Открытие карточки из уведомления: ссылка содержит идентификатор комитета.
  useEffect(() => {
    if (!entryId || handledEntryRef.current === entryId) return;
    handledEntryRef.current = entryId;
    rowTriggerRef.current = null;
    setOpenId(entryId);
  }, [entryId]);

  // После закрытия карточки фокус возвращается на кнопку строки.
  useEffect(() => {
    if (wasOpen.current && openId === null) {
      const trigger = rowTriggerRef.current;
      if (trigger?.isConnected) trigger.focus();
      rowTriggerRef.current = null;
    }
    wasOpen.current = openId !== null;
  }, [openId]);

  const handleReset = useCallback(() => {
    setSearch('');
    setDateFrom('');
    setDateTo('');
    setInitiator([]);
    setStatusFilter('');
  }, []);

  /**
   * Изменения в карточке комитета: статус, итог и непросмотренные сообщения
   * обновляются в списке сразу — без перезагрузки страницы.
   */
  const handleCommitteeChange = useCallback(
    (update: {
      id: string;
      status: CommitteeStatus;
      statusLabel: string;
      decidedAt: string | null;
      unreadMessages: number;
    }) => {
      setItems((current) =>
        current.map((item) =>
          item.id === update.id
            ? {
                ...item,
                status: update.status,
                statusLabel: update.statusLabel,
                decidedAt: update.decidedAt,
                unreadMessages: update.unreadMessages,
              }
            : item,
        ),
      );
    },
    [],
  );

  const hasFilter =
    search.trim() !== '' ||
    dateFrom !== '' ||
    dateTo !== '' ||
    initiator.length > 0 ||
    statusFilter !== '';

  return (
    <div className="crm-view crm-view--table committee-panel">
      <div className="crm-toolbar">
        <div className="responsible-filter" ref={filterRef}>
          <button
            type="button"
            className="responsible-filter__toggle"
            aria-expanded={initiatorOpen}
            aria-haspopup="listbox"
            onClick={() => setInitiatorOpen((previous) => !previous)}
          >
            {initiatorSummary(initiator, users)}
          </button>
          {initiatorOpen ? (
            <div
              className="responsible-filter__panel"
              role="listbox"
              aria-multiselectable="true"
              aria-label="Инициатор"
            >
              {users.map((user) => (
                <label key={user.id} className="responsible-filter__option">
                  <input
                    type="checkbox"
                    checked={initiator.includes(user.id)}
                    onChange={() => setInitiator((current) => toggleId(current, user.id))}
                  />
                  <span>{user.fullName}</span>
                </label>
              ))}
              <button
                type="button"
                className="responsible-filter__reset"
                onClick={() => setInitiator([])}
              >
                Сбросить
              </button>
            </div>
          ) : null}
        </div>

        <input
          id="committees-date-from"
          className="interactions-board__control crm-toolbar__date"
          type="date"
          value={dateFrom}
          onChange={(event) => setDateFrom(event.target.value)}
          aria-label="Дата создания с"
          title="Дата создания с"
        />
        <input
          id="committees-date-to"
          className="interactions-board__control crm-toolbar__date"
          type="date"
          value={dateTo}
          onChange={(event) => setDateTo(event.target.value)}
          aria-label="Дата создания по"
          title="Дата создания по"
        />

        <select
          className="interactions-board__control committee-panel__status"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          aria-label="Статус комитета"
          title="Статус комитета"
        >
          {COMMITTEE_STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        <input
          className="interactions-board__control crm-toolbar__search"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Поиск: комитет, сделка, клиент…"
          aria-label="Поиск по комитетам"
          autoComplete="off"
        />

        <button
          type="button"
          className="interactions__filter crm-toolbar__reset"
          onClick={handleReset}
          disabled={!hasFilter}
        >
          Сбросить
        </button>
      </div>

      {status === 'loading' ? (
        <div className="client-table-wrap">
          <p className="client-table-state">
            <span className="client-spinner" aria-hidden="true" />
            Загрузка…
          </p>
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="client-table-wrap">
          <div className="client-table-state client-table-state--error">
            <p className="client-table-state__text">Не удалось загрузить комитеты</p>
            <button type="button" className="client-retry" onClick={() => void load(filters)}>
              Повторить
            </button>
          </div>
        </div>
      ) : null}

      {status === 'ready' && items.length === 0 ? (
        <div className="client-table-wrap">
          <p className="client-table-state">
            {hasFilter ? 'Комитеты не найдены' : 'Комитеты пока не созданы'}
          </p>
        </div>
      ) : null}

      {status === 'ready' && items.length > 0 ? (
        <div className="client-table-wrap">
          <table className="client-table">
            <thead>
              <tr>
                <th scope="col">Комитет</th>
                <th scope="col">Сделка</th>
                <th scope="col">Клиент</th>
                <th scope="col">Инициатор</th>
                <th scope="col">Создан</th>
                <th scope="col">Итог</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr
                  key={item.id}
                  className="client-table__row"
                  onClick={(event) => {
                    // Клик по любой ячейке строки открывает карточку комитета.
                    const trigger = event.currentTarget.querySelector<HTMLButtonElement>(
                      '.client-row-open',
                    );
                    if (trigger) {
                      rowTriggerRef.current = trigger;
                      setOpenId(item.id);
                    }
                  }}
                >
                  <td>
                    <button
                      type="button"
                      className="client-row-open"
                      aria-label={`Открыть карточку: ${item.title}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        rowTriggerRef.current = event.currentTarget;
                        setOpenId(item.id);
                      }}
                    >
                      {item.title}
                    </button>
                    {/* Непросмотренные сообщения чатов: отметка в списке. */}
                    {item.unreadMessages > 0 ? (
                      <span
                        className="committee-unread"
                        title={`Непросмотренные сообщения: ${item.unreadMessages}`}
                      >
                        {item.unreadMessages}
                      </span>
                    ) : null}
                  </td>
                  <td>{item.dealTitle}</td>
                  <td>{item.clientFullName}</td>
                  <td>{item.initiatorFullName || '—'}</td>
                  <td>{formatCommitteeMoment(item.createdAt)}</td>
                  <td>
                    <span className={`committee-status ${committeeStatusTone(item.status)}`}>
                      {item.statusLabel}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <CommitteeCardModal
        committeeId={openId}
        onClose={() => setOpenId(null)}
        onCommitteeChange={handleCommitteeChange}
      />
    </div>
  );
}


