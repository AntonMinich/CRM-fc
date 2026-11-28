/** Бэклог: карточки идей и задач на перспективу, перевод в задачу. */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import { TaskModal } from '../../../tasks/components/TaskModal/TaskModal';
import type { Task } from '../../../tasks/types';
import { convertBacklogCard, deleteBacklogCard, fetchBacklog } from '../../api/notesApi';
import type { BacklogCard, BacklogFilter, BacklogType } from '../../types';
import { BacklogModal } from './BacklogModal';
import './BacklogPanel.css';

const TYPE_LABELS: Record<BacklogType, string> = {
  idea: 'Идея',
  perspective: 'Задача на перспективу',
};

type LoadStatus = 'loading' | 'ready' | 'error';

export function BacklogPanel() {
  const [filter, setFilter] = useState<BacklogFilter>('active');
  const [cards, setCards] = useState<BacklogCard[]>([]);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [reloadToken, setReloadToken] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BacklogCard | null>(null);
  /** Карточка, для которой открыто окно создания задачи. */
  const [taskCard, setTaskCard] = useState<BacklogCard | null>(null);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    void fetchBacklog(filter, controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return;
        setCards(items);
        setStatus('ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('error');
      });
    return () => controller.abort();
  }, [filter, reloadToken]);

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (card: BacklogCard) => {
    setEditing(card);
    setModalOpen(true);
  };

  const handleSaved = () => {
    setModalOpen(false);
    reload();
  };

  const handleDelete = (card: BacklogCard) => {
    if (!window.confirm(`Удалить карточку «${card.title}»?`)) return;
    void deleteBacklogCard(card.id)
      .then(reload)
      .catch(() => undefined);
  };

  /** Задача создана: карточка получает ссылку и уходит в «Переведённые». */
  const handleTaskCreated = (task?: Task) => {
    const card = taskCard;
    if (!task || !card) {
      setTaskCard(null);
      return;
    }
    void convertBacklogCard(card.id, task.id)
      .then(() => {
        setTaskCard(null);
        setFilter('converted');
        reload();
      })
      .catch(() => setTaskCard(null));
  };

  const preset = useMemo(
    () => (taskCard ? { title: taskCard.title, description: taskCard.description ?? '' } : null),
    [taskCard],
  );

  const emptyText =
    filter === 'active' ? 'Активных карточек пока нет' : 'Переведённых карточек пока нет';

  return (
    <div className="backlog">
      <div className="backlog__bar">
        <button type="button" className="create-button" onClick={openCreate}>
          Создать карточку
        </button>
        <label className="interactions-board__field" htmlFor="backlog-filter">
          <span className="interactions-board__label">Фильтр</span>
          <select
            id="backlog-filter"
            className="interactions-board__control"
            value={filter}
            onChange={(event) => setFilter(event.target.value as BacklogFilter)}
          >
            <option value="active">Активные</option>
            <option value="converted">Переведённые</option>
          </select>
        </label>
      </div>

      {status === 'loading' ? <p className="notes-state">Загрузка…</p> : null}
      {status === 'error' ? (
        <div className="notes-state">
          <p>Не удалось загрузить бэклог</p>
          <button type="button" className="client-more" onClick={reload}>
            Повторить
          </button>
        </div>
      ) : null}
      {status === 'ready' ? (
        <div className="backlog__list">
          {cards.length === 0 ? (
            <p className="notes-state notes-state--empty">{emptyText}</p>
          ) : null}
          {cards.map((card) => (
            <article className="backlog-card" key={card.id}>
              <div className="backlog-card__top">
                <span
                  className={`backlog-card__type backlog-card__type--${card.type}`}
                >
                  {TYPE_LABELS[card.type]}
                </span>
                <time className="backlog-card__date" dateTime={card.createdAt}>
                  {formatDateTime(card.createdAt)}
                </time>
              </div>
              <h3 className="backlog-card__title">{card.title}</h3>
              {card.description ? (
                <p className="backlog-card__description">{card.description}</p>
              ) : null}
              {card.taskId ? (
                <p className="backlog-card__status">
                  Переведено в задачу · <Link to="/tasks">Открыть задачу</Link>
                </p>
              ) : null}
              <div className="backlog-card__actions">
                {card.taskId ? null : (
                  <button
                    type="button"
                    className="client-button client-button--secondary"
                    onClick={() => setTaskCard(card)}
                  >
                    Перевести в задачу
                  </button>
                )}
                <button
                  type="button"
                  className="client-button client-button--secondary"
                  onClick={() => openEdit(card)}
                >
                  Редактировать
                </button>
                <button
                  type="button"
                  className="client-button client-button--secondary"
                  onClick={() => handleDelete(card)}
                >
                  Удалить
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : null}

      <BacklogModal
        open={modalOpen}
        card={editing}
        onClose={() => setModalOpen(false)}
        onSaved={handleSaved}
      />

      {taskCard ? (
        <TaskModal
          open
          preset={preset}
          interaction={null}
          onClose={() => setTaskCard(null)}
          onCreated={handleTaskCreated}
        />
      ) : null}
    </div>
  );
}