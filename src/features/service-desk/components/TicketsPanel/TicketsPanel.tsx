/**
 * Страница «Заявки»: таблица с внутренней прокруткой, фильтры и поиск.
 * Состав строк определяет сервер по функции видимости.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';

import { Toast } from '../../../../components/Toast/Toast';
import { useAuth } from '../../../auth/AuthContext';
import { fetchResponsibleUsers } from '../../../clients/api/clientsApi';
import { useDebouncedValue } from '../../../clients/hooks/useDebouncedValue';
import type { ResponsibleUser } from '../../../clients/types';
import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import {
  fetchServiceDeskBoard,
  fetchServiceDeskCatalogs,
  fetchServiceDeskProjects,
  fetchServiceDeskTickets,
  changeServiceDeskStatus,
  ServiceDeskApiError,
  type ServiceDeskBoardColumn,
} from '../../api/serviceDeskApi';
import type {
  ServiceDeskCatalogs,
  ServiceDeskProject,
  ServiceDeskTicket,
  ServiceDeskTicketFilters,
} from '../../types';
import { CreateTicketModal } from '../CreateTicketModal/CreateTicketModal';
import { TicketCardModal } from '../TicketCardModal/TicketCardModal';
import { slaIndicatorText, slaStateClass } from '../../utils/slaDisplay';
import '../../../interactions/components/InteractionsPanel/InteractionsPanel.css';
import './TicketsPanel.css';

/** Задержка поиска по мере ввода, как в остальных списках. */
const SEARCH_DELAY_MS = 300;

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

type Status = 'loading' | 'ready' | 'error';

export function TicketsPanel() {
  const { user } = useAuth();
  /** Быстрый фильтр и выбор ответственного — только сотрудникам IT и полному доступу. */
  const isStaff = user?.sdRole === 'it' || user?.sdRole === 'full';

  const [filters, setFilters] = useState<ServiceDeskTicketFilters>(EMPTY_FILTERS);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, SEARCH_DELAY_MS);
  const [tickets, setTickets] = useState<ServiceDeskTicket[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [catalogs, setCatalogs] = useState<ServiceDeskCatalogs | null>(null);
  const [projects, setProjects] = useState<ServiceDeskProject[]>([]);
  const [users, setUsers] = useState<ResponsibleUser[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [cardId, setCardId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; version: number } | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  /** Вид страницы: таблица или канбан. */
  const [view, setView] = useState<'table' | 'kanban'>('table');
  const [board, setBoard] = useState<ServiceDeskBoardColumn[]>([]);
  /** Карточка, которую перетаскивают: для канбана. */
  const [dragId, setDragId] = useState<string | null>(null);
  /** Причина отклонённого перехода: показывается над канбаном. */
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  const activeFilters = useMemo<ServiceDeskTicketFilters>(
    () => ({ ...filters, search: debouncedSearch.trim() }),
    [debouncedSearch, filters],
  );

  // Список заявок: поиск и фильтры применяет сервер.
  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    void fetchServiceDeskTickets(activeFilters, controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return;
        setTickets(items);
        setStatus('ready');
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setTickets([]);
        setStatus('error');
      });
    return () => controller.abort();
  }, [activeFilters, reloadToken]);

  // Канбан: колонки по статусам выбранного типа.
  useEffect(() => {
    if (view !== 'kanban') return;
    const controller = new AbortController();
    setStatus('loading');
    void fetchServiceDeskBoard(activeFilters, controller.signal)
      .then((columns) => {
        if (controller.signal.aborted) return;
        setBoard(columns);
        setStatus('ready');
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setBoard([]);
        setStatus('error');
      });
    return () => controller.abort();
  }, [activeFilters, reloadToken, view]);

  // Справочники для фильтров: типы, платформы, статусы и проекты.
  useEffect(() => {
    const controller = new AbortController();
    void fetchServiceDeskCatalogs(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setCatalogs(data);
      })
      .catch(() => undefined);
    void fetchServiceDeskProjects({ includeArchived: true }, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setProjects(list);
      })
      .catch(() => undefined);
    void fetchResponsibleUsers(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setUsers(list);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const patchFilters = (patch: Partial<ServiceDeskTicketFilters>) =>
    setFilters((previous) => ({ ...previous, ...patch }));

  /** Перетаскивание карточки канбана: переход проверяет сервер. */
  const dropOn = (column: ServiceDeskBoardColumn) => {
    const ticketId = dragId;
    setDragId(null);
    if (!ticketId) return;
    const ticket = board.flatMap((item) => item.items).find((item) => item.id === ticketId);
    if (!ticket || ticket.statusCode === column.statusCode) return;
    setNotice(null);
    void changeServiceDeskStatus(ticketId, { status_code: column.statusCode })
      .then(() => reload())
      .catch((caught) => {
        setNotice(
          caught instanceof ServiceDeskApiError && caught.status === 403
            ? 'Переход недоступен: нет права на смену статуса'
            : 'Переход недоступен: откройте карточку и укажите обязательные поля',
        );
      });
  };

  const hasActiveFilters =
    search.trim() !== '' ||
    filters.project !== 'all' ||
    filters.type !== 'all' ||
    filters.platform !== 'all' ||
    filters.status !== 'all' ||
    filters.responsible !== 'all' ||
    filters.initiator !== 'all' ||
    filters.dateFrom !== '' ||
    filters.dateTo !== '' ||
    filters.unassigned;

  return (
    <div className="crm-view interactions-board sd-tickets">
      <div className="interactions-board__top">
        <div className="interactions__actions">
          <button type="button" className="create-button" onClick={() => setCreateOpen(true)}>
            Создать заявку
          </button>

          {isStaff ? (
            <button
              type="button"
              className={`interactions__filter sd-tickets__quick${
                filters.unassigned ? ' sd-tickets__quick--active' : ''
              }`}
              aria-pressed={filters.unassigned}
              onClick={() => patchFilters({ unassigned: !filters.unassigned })}
            >
              Новые без ответственного
            </button>
          ) : null}

          <div className="tasks-view" role="group" aria-label="Вид раздела">
            {(
              [
                { id: 'table', label: 'Таблица' },
                { id: 'kanban', label: 'Канбан' },
              ] as const
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                className={`tasks-view__button${
                  view === option.id ? ' tasks-view__button--active' : ''
                }`}
                aria-pressed={view === option.id}
                onClick={() => setView(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <input
          className="client-search interactions-board__search"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Поиск по номеру или наименованию…"
          aria-label="Поиск по номеру или наименованию"
          autoComplete="off"
        />
      </div>

      <div className="interactions-board__filters">
        <label className="interactions-board__field" htmlFor="sd-filter-project">
          <span className="interactions-board__label">Проект</span>
          <select
            id="sd-filter-project"
            className="interactions-board__control"
            value={filters.project}
            onChange={(event) => patchFilters({ project: event.target.value })}
          >
            <option value="all">Все</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.title}
              </option>
            ))}
          </select>
        </label>

        <label className="interactions-board__field" htmlFor="sd-filter-type">
          <span className="interactions-board__label">Тип</span>
          <select
            id="sd-filter-type"
            className="interactions-board__control"
            value={filters.type}
            onChange={(event) => patchFilters({ type: event.target.value })}
          >
            <option value="all">Все</option>
            {(catalogs?.ticketTypes ?? []).map((item) => (
              <option key={item.id} value={item.code}>
                {item.title}
              </option>
            ))}
          </select>
        </label>

        <label className="interactions-board__field" htmlFor="sd-filter-platform">
          <span className="interactions-board__label">Платформа</span>
          <select
            id="sd-filter-platform"
            className="interactions-board__control"
            value={filters.platform}
            onChange={(event) => patchFilters({ platform: event.target.value })}
          >
            <option value="all">Все</option>
            {(catalogs?.platforms ?? []).map((item) => (
              <option key={item.id} value={item.code}>
                {item.title}
              </option>
            ))}
          </select>
        </label>

        <label className="interactions-board__field" htmlFor="sd-filter-status">
          <span className="interactions-board__label">Статус</span>
          <select
            id="sd-filter-status"
            className="interactions-board__control"
            value={filters.status}
            onChange={(event) => patchFilters({ status: event.target.value })}
          >
            <option value="all">Все</option>
            {(catalogs?.statuses ?? []).map((item) => (
              <option key={item.id} value={item.code}>
                {item.title}
              </option>
            ))}
          </select>
        </label>

        <label className="interactions-board__field" htmlFor="sd-filter-responsible">
          <span className="interactions-board__label">Ответственный</span>
          <select
            id="sd-filter-responsible"
            className="interactions-board__control"
            value={filters.responsible}
            onChange={(event) => patchFilters({ responsible: event.target.value })}
          >
            <option value="all">Все</option>
            {users.map((item) => (
              <option key={item.id} value={item.id}>
                {item.fullName}
              </option>
            ))}
          </select>
        </label>

        <label className="interactions-board__field" htmlFor="sd-filter-initiator">
          <span className="interactions-board__label">Инициатор</span>
          <select
            id="sd-filter-initiator"
            className="interactions-board__control"
            value={filters.initiator}
            onChange={(event) => patchFilters({ initiator: event.target.value })}
          >
            <option value="all">Все</option>
            {users.map((item) => (
              <option key={item.id} value={item.id}>
                {item.fullName}
              </option>
            ))}
          </select>
        </label>

        <label className="interactions-board__field" htmlFor="sd-filter-from">
          <span className="interactions-board__label">Дата с</span>
          <input
            id="sd-filter-from"
            className="interactions-board__control"
            type="date"
            value={filters.dateFrom}
            onChange={(event) => patchFilters({ dateFrom: event.target.value })}
          />
        </label>

        <label className="interactions-board__field" htmlFor="sd-filter-to">
          <span className="interactions-board__label">Дата по</span>
          <input
            id="sd-filter-to"
            className="interactions-board__control"
            type="date"
            value={filters.dateTo}
            onChange={(event) => patchFilters({ dateTo: event.target.value })}
          />
        </label>

        <button
          type="button"
          className="interactions__filter interactions-board__reset"
          onClick={() => {
            setSearch('');
            setFilters(EMPTY_FILTERS);
          }}
        >
          Сбросить
        </button>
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

      {status === 'ready' && tickets.length === 0 ? (
        <div className="client-table-wrap interactions-board__wrap">
          <p className="client-table-state">
            {hasActiveFilters ? 'Заявки не найдены' : 'Заявок пока нет'}
          </p>
        </div>
      ) : null}

      {status === 'ready' && tickets.length > 0 ? (
        <div className="client-table-wrap interactions-board__wrap sd-tickets__wrap">
          <table className="client-table interactions-table sd-tickets__table">
            <thead>
              <tr>
                <th scope="col">Номер</th>
                <th scope="col">Наименование</th>
                <th scope="col">Тип</th>
                <th scope="col">Платформа</th>
                <th scope="col">Проект</th>
                <th scope="col">Статус</th>
                <th scope="col">Ответственный</th>
                <th scope="col">Инициатор</th>
                <th scope="col">Плановый срок</th>
                <th scope="col">SLA</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((ticket) => (
                <tr key={ticket.id} onClick={() => setCardId(ticket.id)}>
                  <td>
                    <button
                      type="button"
                      className="client-row-open"
                      onClick={() => setCardId(ticket.id)}
                    >
                      {ticket.numberLabel}
                    </button>
                  </td>
                  <td>
                    <span className="interaction-title">{ticket.title}</span>
                  </td>
                  <td>{ticket.ticketTypeTitle ?? '—'}</td>
                  <td>{ticket.platformTitle ?? '—'}</td>
                  <td>{ticket.projectTitle ?? '—'}</td>
                  <td>
                    <span
                      className="sd-tickets__status"
                      style={ticket.statusColor ? { color: ticket.statusColor } : undefined}
                    >
                      {ticket.statusTitle}
                    </span>
                  </td>
                  <td>{ticket.responsibleFullName ?? '—'}</td>
                  <td>{ticket.initiatorFullName}</td>
                  <td>{ticket.plannedDueAt ? formatDateTime(ticket.plannedDueAt) : '—'}</td>
                  <td>
                    <span className="sd-tickets__sla">
                      <span className={`sd-sla ${slaStateClass(ticket.sla.reaction.state)}`}>
                        {slaIndicatorText(ticket.sla.reaction)}
                      </span>
                      <span className={`sd-sla ${slaStateClass(ticket.sla.solution.state)}`}>
                        {slaIndicatorText(ticket.sla.solution)}
                      </span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {view === 'kanban' && status === 'ready' ? (
        <>
          {notice ? (
            <p className="sd-kanban__notice" role="alert">
              {notice}
            </p>
          ) : null}

          {filters.type === 'all' ? (
            <p className="dictionaries__state">Выберите тип в фильтре, чтобы увидеть канбан</p>
          ) : (
            <div className="sd-kanban">
              {board.map((column) => (
                <section
                  className="sd-kanban__column"
                  key={column.statusCode}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => dropOn(column)}
                >
                  <header className="sd-kanban__head">
                    <span>{column.title}</span>
                    <span className="sd-kanban__count">{column.items.length}</span>
                  </header>

                  <div className="sd-kanban__body">
                    {column.items.length === 0 ? (
                      <p className="sd-kanban__empty">Нет заявок</p>
                    ) : (
                      column.items.map((ticket) => (
                        <div
                          key={ticket.id}
                          className={`sd-kanban__card${
                            ticket.statusCode === 'new' ? ' sd-kanban__card--locked' : ''
                          }${dragId === ticket.id ? ' sd-kanban__card--dragging' : ''}`}
                          draggable={ticket.statusCode !== 'new'}
                          onDragStart={() => setDragId(ticket.id)}
                          onClick={() => setCardId(ticket.id)}
                        >
                          <span className="sd-kanban__number">{ticket.numberLabel}</span>
                          <span className="sd-kanban__title">{ticket.title}</span>
                          <span className="sd-kanban__meta">
                            {ticket.responsibleFullName ?? 'Без ответственного'}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      ) : null}

      <CreateTicketModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(ticket) => {
          setCreateOpen(false);
          setToast({ message: `Заявка ${ticket.numberLabel} создана`, version: Date.now() });
          reload();
        }}
      />

      <TicketCardModal ticketId={cardId} onClose={() => setCardId(null)} onChanged={reload} />

      <Toast visible={toast !== null} version={toast?.version ?? 0} onClose={() => setToast(null)}>
        {toast?.message ?? ''}
      </Toast>
    </div>
  );
}
