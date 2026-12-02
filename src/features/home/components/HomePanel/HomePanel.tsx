/**
 * «Главная»: приветствие с ФИО, текущие дата и время, блоки задач, комитетов,
 * взаимодействий на сегодня и сделок без движения. Данные отбираются по
 * текущему пользователю на сервере; обновление при открытии страницы и при
 * возврате на вкладку браузера.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '../../../auth/AuthContext';
import { InfoIcon } from '../../../../components/icons/InfoIcon';
import { DealOverlay } from '../../../crm/components/DealOverlay/DealOverlay';
import { typeLabel } from '../../../interactions/config/interactionFields';
import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import { CommitteeCardModal } from '../../../committees/components/CommitteeCardModal/CommitteeCardModal';
import {
  InteractionOverlay,
  TaskCardModal,
} from '../../../tasks/components/TaskCardModal/TaskCardModal';
import {
  fetchHomeCommittees,
  fetchHomeDeals,
  fetchHomeInteractions,
  fetchHomeInteractionsOther,
  fetchHomeTasks,
  type HomeCommittee,
  type HomeDeal,
  type HomeInteraction,
  type HomeTask,
} from '../../api/homeApi';
import './HomePanel.css';

/** Обновление времени в шапке — раз в минуту. */
const CLOCK_MS = 60 * 1000;

const pad = (value: number) => String(value).padStart(2, '0');

/** Календарный ключ даты в часовом поясе пользователя. */
function dayKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Дата и время для шапки: «вторник, 2 декабря 2026, 14:30». */
function formatClock(date: Date): string {
  return date.toLocaleString('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function HomePanel() {
  const { user } = useAuth();
  const [now, setNow] = useState(() => new Date());
  const [tasks, setTasks] = useState<HomeTask[]>([]);
  const [committees, setCommittees] = useState<HomeCommittee[]>([]);
  const [committeesVisible, setCommitteesVisible] = useState(false);
  const [interactions, setInteractions] = useState<HomeInteraction[]>([]);
  const [interactionsOther, setInteractionsOther] = useState<HomeInteraction[]>([]);
  const [deals, setDeals] = useState<HomeDeal[]>([]);
  const [loaded, setLoaded] = useState(false);

  /** Открытые поверх «Главной»: задача, комитет, взаимодействие и сделка. */
  const [taskId, setTaskId] = useState<string | null>(null);
  const [committeeId, setCommitteeId] = useState<string | null>(null);
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [dealId, setDealId] = useState<string | null>(null);

  /** Сетка блоков и число её колонок: последний блок заполняет пустые места ряда. */
  const blocksRef = useRef<HTMLDivElement | null>(null);
  const [columns, setColumns] = useState(1);

  // Часы обновляются раз в минуту.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), CLOCK_MS);
    return () => window.clearInterval(timer);
  }, []);

  // Число колонок сетки блоков: считается из вычисленного стиля, поэтому
  // не дублирует размеры из CSS и обновляется при изменении ширины окна.
  useEffect(() => {
    const element = blocksRef.current;
    if (!element) return;
    const update = () => {
      const tracks = getComputedStyle(element).gridTemplateColumns;
      const count = tracks.split(/\s+/).filter((track) => track !== '').length;
      setColumns(count > 0 ? count : 1);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const hasCrmAccess = user?.hasCrmAccess === true;

  /** Загрузка всех блоков: отбор по пользователю выполняется на сервере. */
  const reload = useCallback(
    async (signal?: AbortSignal) => {
      const [taskList, committeePage, interactionList, interactionOtherList, dealList] =
        await Promise.all([
          fetchHomeTasks(signal).catch(() => []),
          fetchHomeCommittees(signal).catch(() => ({ visible: false, items: [] })),
          fetchHomeInteractions(signal).catch(() => []),
          fetchHomeInteractionsOther(signal).catch(() => []),
          hasCrmAccess ? fetchHomeDeals(signal).catch(() => []) : Promise.resolve([]),
        ]);
      if (signal?.aborted) return;
      setTasks(taskList);
      setCommitteesVisible(committeePage.visible);
      setCommittees(committeePage.items);
      setInteractions(interactionList);
      setInteractionsOther(interactionOtherList);
      setDeals(dealList);
      setLoaded(true);
    },
    [hasCrmAccess],
  );

  /** Изменения в карточке комитета: блоки «Главной» перечитываются. */
  const handleCommitteeChange = useCallback(() => {
    void reload();
  }, [reload]);

  // Загрузка при открытии страницы и при возврате на вкладку браузера.
  useEffect(() => {
    const controller = new AbortController();
    void reload(controller.signal);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      controller.abort();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [reload]);

  const today = dayKey(now);
  const dueToday = (task: HomeTask) => dayKey(new Date(task.due_at)) === today;
  const overdueTasks = tasks.filter((task) => task.status_view === 'overdue');
  const activeTasks = tasks.filter((task) => task.status_view !== 'overdue');
  const todayTasks = activeTasks.filter(dueToday);
  const otherTasks = activeTasks.filter((task) => !dueToday(task));

  /** Открытие задачи: задача комитета открывает карточку комитета, не задачи. */
  const openTask = useCallback((task: HomeTask) => {
    if (task.committee_id) {
      setCommitteeId(task.committee_id);
      return;
    }
    setTaskId(task.id);
  }, []);

  // Последний блок растягивается на пустые места неполного последнего ряда.
  const blockCount = 5 + (committeesVisible ? 1 : 0) + (hasCrmAccess ? 1 : 0);
  const lastRowCount = blockCount % columns;
  const lastSpan = lastRowCount === 0 ? 1 : columns - lastRowCount + 1;
  const lastBlockStyle = lastSpan > 1 ? { gridColumn: `span ${lastSpan}` } : undefined;
  // Последний показанный блок: сделки, иначе комитеты, иначе взаимодействия.
  const lastBlock = hasCrmAccess ? 'deals' : committeesVisible ? 'committees' : 'interactionsOther';

  return (
    <div className="home">
      <header className="home__header">
        <h2 className="home__greeting">Здравствуйте, {user?.fullName ?? ''}!</h2>
        <p className="home__datetime">{formatClock(now)}</p>
      </header>

      <div className="home__blocks" ref={blocksRef}>
        <section className="home-block" aria-label="Задачи на сегодня">
          <h3 className="home-block__title">
            <span className="home-block__name">На сегодня</span>
            <span className="home-block__count">{todayTasks.length} шт.</span>
          </h3>
          <div className="home-block__body">
            {todayTasks.map((task) => (
              <TaskRow key={task.id} task={task} onOpen={openTask} />
            ))}
            {loaded && todayTasks.length === 0 ? (
              <p className="home-block__empty">Нет задач на сегодня</p>
            ) : null}
          </div>
        </section>

        <section className="home-block" aria-label="Задачи">
          <h3 className="home-block__title">
            <span className="home-block__name">Задачи</span>
            <span className="home-block__count">{otherTasks.length} шт.</span>
          </h3>
          <div className="home-block__body">
            {otherTasks.map((task) => (
              <TaskRow key={task.id} task={task} onOpen={openTask} />
            ))}
            {loaded && otherTasks.length === 0 ? (
              <p className="home-block__empty">Нет активных задач</p>
            ) : null}
          </div>
        </section>

        <section className="home-block" aria-label="Просроченные задачи">
          <h3 className="home-block__title">
            <span className="home-block__name">Просроченные</span>
            <span className="home-block__count">{overdueTasks.length} шт.</span>
          </h3>
          <div className="home-block__body">
            {overdueTasks.map((task) => (
              <TaskRow key={task.id} task={task} onOpen={openTask} />
            ))}
            {loaded && overdueTasks.length === 0 ? (
              <p className="home-block__empty">Нет просроченных задач</p>
            ) : null}
          </div>
        </section>

        <section className="home-block" aria-label="Взаимодействия на сегодня">
          <h3 className="home-block__title">
            <span className="home-block__name">Взаимодействия на сегодня</span>
            <span className="home-block__count">{interactions.length} шт.</span>
          </h3>
          <div className="home-block__body">
            {interactions.map((item) => (
              <button
                type="button"
                className="home-row"
                key={item.id}
                onClick={() => setInteractionId(item.id)}
              >
                <span className="home-row__title">
                  {new Date(item.planned_at).toLocaleTimeString('ru-RU', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                  {' · '}
                  {typeLabel(item.type as never)}
                </span>
                <span className="home-row__meta">
                  <span>{item.counterparty_name || '—'}</span>
                  <span>{item.deal_title ?? item.title}</span>
                </span>
              </button>
            ))}
            {loaded && interactions.length === 0 ? (
              <p className="home-block__empty">Нет взаимодействий на сегодня</p>
            ) : null}
          </div>
        </section>

        <section
          className="home-block"
          aria-label="Взаимодействия"
          style={lastBlock === 'interactionsOther' ? lastBlockStyle : undefined}
        >
          <h3 className="home-block__title">
            <span className="home-block__name">Взаимодействия</span>
            <span className="home-block__count">{interactionsOther.length} шт.</span>
          </h3>
          <div className="home-block__body">
            {interactionsOther.map((item) => (
              <button
                type="button"
                className="home-row"
                key={item.id}
                onClick={() => setInteractionId(item.id)}
              >
                <span className="home-row__title">
                  {formatDateTime(item.planned_at)}
                  {' · '}
                  {typeLabel(item.type as never)}
                </span>
                <span className="home-row__meta">
                  <span>{item.counterparty_name || '—'}</span>
                  <span>{item.deal_title ?? item.title}</span>
                </span>
              </button>
            ))}
            {loaded && interactionsOther.length === 0 ? (
              <p className="home-block__empty">Нет других взаимодействий</p>
            ) : null}
          </div>
        </section>

        {committeesVisible ? (
          <section
            className="home-block"
            aria-label="Комитеты"
            style={lastBlock === 'committees' ? lastBlockStyle : undefined}
          >
            <h3 className="home-block__title">
              <span className="home-block__name">Комитеты</span>
              <span className="home-block__count">{committees.length} шт.</span>
            </h3>
            <div className="home-block__body">
              {committees.map((committee) => (
                <button
                  type="button"
                  className="home-row"
                  key={committee.id}
                  onClick={() => setCommitteeId(committee.id)}
                >
                  <span className="home-row__title">{committee.title}</span>
                  <span className="home-row__meta">
                    <span>Инициатор: {committee.initiator_full_name || '—'}</span>
                    <span>{formatDateTime(committee.created_at)}</span>
                  </span>
                </button>
              ))}
              {loaded && committees.length === 0 ? (
                <p className="home-block__empty">Нет комитетов, ожидающих вашего голоса</p>
              ) : null}
            </div>
          </section>
        ) : null}

        {hasCrmAccess ? (
          <section className="home-block" aria-label="Сделки без движения" style={lastBlockStyle}>
          <h3 className="home-block__title">
            <span className="home-block__name">
              Сделки без движения
              <span className="home-block__info" aria-hidden="true">
                <InfoIcon />
              </span>
            </span>
            <span className="home-block__count">{deals.length} шт.</span>
          </h3>
          <span className="home-block__tip" role="note">
            Сюда попадают сделки без изменений (правок, смены этапа, записей истории) более 24 часов
          </span>
          <div className="home-block__body">
            {deals.map((deal) => (
              <button
                type="button"
                className="home-row"
                key={deal.id}
                onClick={() => setDealId(deal.id)}
              >
                <span className="home-row__title">{deal.title}</span>
                <span className="home-row__meta">
                  <span>{deal.client_name || '—'}</span>
                  <span>{deal.status_label}</span>
                  <span>Изменена {formatDateTime(deal.changed_at)}</span>
                </span>
              </button>
            ))}
            {loaded && deals.length === 0 ? (
              <p className="home-block__empty">Все сделки обновлялись недавно</p>
            ) : null}
          </div>
          </section>
        ) : null}
      </div>

      <TaskCardModal
        taskId={taskId}
        onClose={() => setTaskId(null)}
        onChanged={() => void reload()}
      />
      <CommitteeCardModal
        committeeId={committeeId}
        onClose={() => setCommitteeId(null)}
        // Голосование меняет состав блока «Комитеты»: обновляем без перезагрузки.
        onCommitteeChange={handleCommitteeChange}
      />
      <InteractionOverlay
        interactionId={interactionId}
        onClose={() => setInteractionId(null)}
        // Результат взаимодействия убирает запись из блока «на сегодня».
        onSaved={() => void reload()}
      />
      <DealOverlay dealId={dealId} onClose={() => setDealId(null)} onChanged={() => void reload()} />
    </div>
  );
}

/** Строка задачи: наименование, срок (просроченный — красным) и связанная сделка. */
function TaskRow({ task, onOpen }: { task: HomeTask; onOpen: (task: HomeTask) => void }) {
  const late = task.status_view === 'overdue';
  return (
    <button type="button" className="home-row" onClick={() => onOpen(task)}>
      <span className="home-row__title">{task.title}</span>
      <span className="home-row__meta">
        <span className={late ? 'home-row__late' : undefined}>
          {late ? 'Просрочено: ' : 'Срок: '}
          {formatDateTime(task.due_at)}
        </span>
        {task.deal_title ? <span className="home-row__deal">{task.deal_title}</span> : null}
      </span>
    </button>
  );
}
