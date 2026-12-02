/**
 * Настройки Service Desk: журнал изменений справочников и календаря.
 * Формат записи повторяет историю задачи: дата и время, автор и действие,
 * затем изменения «было → стало».
 */

import { useCallback, useEffect, useState } from 'react';

import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import { fetchServiceDeskJournal } from '../../api/serviceDeskApi';
import type { ServiceDeskJournalEntry } from '../../types';

type Status = 'loading' | 'ready' | 'error';

export function JournalSettings() {
  const [items, setItems] = useState<ServiceDeskJournalEntry[]>([]);
  const [status, setStatus] = useState<Status>('loading');

  const load = useCallback(async (signal?: AbortSignal) => {
    setStatus('loading');
    try {
      const list = await fetchServiceDeskJournal(signal);
      if (signal?.aborted) return;
      setItems(list);
      setStatus('ready');
    } catch {
      if (signal?.aborted) return;
      setItems([]);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  if (status === 'loading') return <p className="dictionaries__state">Загрузка…</p>;
  if (status === 'error') return <p className="dictionaries__state">Не удалось загрузить журнал</p>;
  if (items.length === 0) return <p className="dictionaries__state">Записей пока нет</p>;

  return (
    <ol className="task-history__list sd-settings__journal">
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
