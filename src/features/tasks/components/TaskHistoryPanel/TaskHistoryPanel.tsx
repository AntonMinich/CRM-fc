/**
 * Вкладка «История» карточки задачи: журнал работы с задачей, только чтение.
 * Оформление списка — как у истории сделки (общие классы .deal-history).
 */

import { useCallback, useEffect, useState } from 'react';

import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import { fetchTaskHistory } from '../../api/tasksApi';
import type { TaskHistoryEntry } from '../../types';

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
      <p className="client-table-state">
        <span className="client-spinner" aria-hidden="true" />
        Загрузка…
      </p>
    );
  }

  if (status === 'error') {
    return (
      <div className="client-table-state client-table-state--error">
        <p className="client-table-state__text">Не удалось загрузить историю</p>
        <button type="button" className="client-retry" onClick={reload}>
          Повторить
        </button>
      </div>
    );
  }

  if (items.length === 0) {
    return <p className="client-table-state">Записей пока нет</p>;
  }

  return (
    <div className="deal-history">
      <ol className="deal-history__list">
        {items.map((entry) => (
          <li className="deal-history__item" key={entry.id}>
            <p className="deal-history__head">
              <span className="deal-history__date">{formatDateTime(entry.createdAt)}</span>
              <span className="deal-history__user">{entry.userFullName}</span>
              <span className="deal-history__action">{entry.description}</span>
            </p>
            {entry.changes.length > 0 ? (
              <dl className="deal-history__changes">
                {entry.changes.map((change, index) => (
                  <div className="deal-history__change" key={`${entry.id}-${change.field}-${index}`}>
                    <dt className="deal-history__field">{change.field}</dt>
                    <dd className="deal-history__values">
                      <span className="deal-history__before">{change.before}</span>
                      <span className="deal-history__arrow" aria-hidden="true">
                        →
                      </span>
                      <span className="deal-history__after">{change.after}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
