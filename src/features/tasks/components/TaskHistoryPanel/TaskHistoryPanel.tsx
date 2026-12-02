/**
 * Вкладка «История» карточки задачи: журнал работы с задачей, только чтение.
 * Оформление списка — как у истории сделки (общие классы .deal-history).
 */

import { useCallback, useEffect, useState } from 'react';

import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import { fetchTaskHistory } from '../../api/tasksApi';
import type { TaskHistoryEntry } from '../../types';
import './TaskHistoryPanel.css';

interface TaskHistoryPanelProps {
  taskId: string;
  /** Признак обновления: смена значения перечитывает журнал. */
  reloadKey?: number;
}

type PanelStatus = 'loading' | 'ready' | 'error';

export function TaskHistoryPanel({ taskId, reloadKey = 0 }: TaskHistoryPanelProps) {
  const [status, setStatus] = useState<PanelStatus>('loading');
  const [items, setItems] = useState<TaskHistoryEntry[]>([]);
  const [reloadToken, setReloadToken] = useState(0);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    void fetchTaskHistory(taskId, controller.signal)
      .then((list) => {
        if (controller.signal.aborted) return;
        setItems(list);
        setStatus('ready');
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setItems([]);
        setStatus('error');
      });
    return () => controller.abort();
  }, [taskId, reloadToken, reloadKey]);

  if (status === 'loading') {
    return (
      <div className="task-history">
        <p className="client-table-state">
          <span className="client-spinner" aria-hidden="true" />
          Загрузка…
        </p>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="task-history">
        <div className="client-table-state client-table-state--error">
          <p className="client-table-state__text">Не удалось загрузить историю</p>
          <button type="button" className="client-retry" onClick={reload}>
            Повторить
          </button>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="task-history">
        <p className="client-table-state">Записей пока нет</p>
      </div>
    );
  }

  return (
    <div className="task-history">
      <ol className="task-history__list">
        {items.map((entry) => (
          <li className="task-history__item" key={entry.id}>
            <span className="task-history__date">{formatDateTime(entry.createdAt)}</span>
            <p className="task-history__text">
              <span className="task-history__user">{entry.userFullName}</span>
              <span className="task-history__action">
                {' — '}
                {entry.description}
                {entry.changes.length > 0
                  ? entry.changes.map((change, index) => (
                      <span
                        className="task-history__change"
                        key={`${entry.id}-${change.field}-${index}`}
                      >
                        {index === 0 ? ': ' : '; '}
                        {change.field}
                        {': '}
                        <span className="task-history__value">{change.before}</span>
                        {'\u00A0'}
                        <span className="task-history__arrow" aria-hidden="true">
                          →
                        </span>
                        {'\u00A0'}
                        <span className="task-history__value">{change.after}</span>
                      </span>
                    ))
                  : null}
              </span>
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
