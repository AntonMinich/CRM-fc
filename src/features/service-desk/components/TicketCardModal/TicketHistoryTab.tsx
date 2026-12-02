/**
 * Вкладка «История» карточки заявки: журнал работы с заявкой, только чтение.
 * Оформление списка — как у истории задачи (общие классы .task-history).
 */

import { useCallback, useEffect, useState } from 'react';

import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import { fetchServiceDeskTicketHistory } from '../../api/serviceDeskApi';
import type { ServiceDeskTicketHistoryEntry } from '../../types';

interface TicketHistoryTabProps {
  ticketId: string;
  /** Признак обновления: смена значения перечитывает журнал. */
  reloadKey?: number;
}

type Status = 'loading' | 'ready' | 'error';

export function TicketHistoryTab({ ticketId, reloadKey = 0 }: TicketHistoryTabProps) {
  const [status, setStatus] = useState<Status>('loading');
  const [items, setItems] = useState<ServiceDeskTicketHistoryEntry[]>([]);
  const [reloadToken, setReloadToken] = useState(0);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    void fetchServiceDeskTicketHistory(ticketId, controller.signal)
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
  }, [ticketId, reloadToken, reloadKey]);

  if (status === 'loading') return <p className="client-table-state">Загрузка…</p>;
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
  if (items.length === 0) return <p className="client-table-state">Записей пока нет</p>;

  return (
    <ol className="task-history__list">
      {items.map((entry) => (
        <li className="task-history__item" key={entry.id}>
          <span className="task-history__date">{formatDateTime(entry.createdAt)}</span>
          <p className="task-history__text">
            <span className="task-history__user">{entry.userFullName}</span>
            <span className="task-history__action">
              {' — '}
              {entry.description}
              {entry.changes.map((change, index) => (
                <span className="task-history__change" key={`${entry.id}-${index}`}>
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
              ))}
            </span>
          </p>
        </li>
      ))}
    </ol>
  );
}
