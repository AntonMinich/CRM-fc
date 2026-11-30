/**
 * Вкладка «История» карточки сделки: журнал изменений, только чтение.
 * Записи идут от новых к старым и подгружаются страницами по 50.
 */

import { useCallback, useEffect, useState } from 'react';

import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import { fetchDealHistory } from '../../api/dealsApi';
import type { DealHistoryEntry } from '../../types';
import './DealHistoryPanel.css';

/** Состояние загрузки журнала. */
type PanelStatus = 'loading' | 'ready' | 'error';

interface DealHistoryPanelProps {
  /** Сделка открытой карточки; null — сделка ещё не сохранена. */
  dealId: string | null;
  /** Признак обновления: смена значения перечитывает журнал. */
  reloadKey?: number;
}

export function DealHistoryPanel({ dealId, reloadKey = 0 }: DealHistoryPanelProps) {
  const [status, setStatus] = useState<PanelStatus>('loading');
  const [items, setItems] = useState<DealHistoryEntry[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  // Первая страница журнала: перезагружается при смене сделки.
  useEffect(() => {
    if (dealId === null) {
      setItems([]);
      setHasMore(false);
      setStatus('ready');
      return;
    }

    const controller = new AbortController();
    setStatus('loading');
    void (async () => {
      try {
        const page = await fetchDealHistory(dealId, 0, controller.signal);
        if (controller.signal.aborted) return;
        setItems(page.items);
        setHasMore(page.hasMore);
        setStatus('ready');
      } catch {
        if (controller.signal.aborted) return;
        setItems([]);
        setHasMore(false);
        setStatus('error');
      }
    })();

    return () => controller.abort();
  }, [dealId, reloadToken, reloadKey]);

  /** Подгрузка следующей страницы: записи добавляются к уже показанным. */
  const loadMore = useCallback(async () => {
    if (dealId === null || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await fetchDealHistory(dealId, items.length);
      setItems((previous) => [...previous, ...page.items]);
      setHasMore(page.hasMore);
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  }, [dealId, items.length, loadingMore]);

  if (dealId === null) {
    return <p className="interactions__hint">Сохраните сделку, чтобы увидеть историю изменений</p>;
  }

  return (
    <div className="deal-history">
      {status === 'loading' ? (
        <div className="client-table-wrap deal-history__wrap">
          <p className="client-table-state">
            <span className="client-spinner" aria-hidden="true" />
            Загрузка…
          </p>
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="client-table-wrap deal-history__wrap">
          <div className="client-table-state client-table-state--error">
            <p className="client-table-state__text">Не удалось загрузить историю</p>
            <button type="button" className="client-retry" onClick={reload}>
              Повторить
            </button>
          </div>
        </div>
      ) : null}

      {status === 'ready' && items.length === 0 ? (
        <div className="client-table-wrap deal-history__wrap">
          <p className="client-table-state">Изменений пока нет</p>
        </div>
      ) : null}

      {status === 'ready' && items.length > 0 ? (
        <div className="deal-history__scroll">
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
                      <div
                        className="deal-history__change"
                        key={`${entry.id}-${change.field}-${index}`}
                      >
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
          {hasMore ? (
            <button
              type="button"
              className="client-button client-button--secondary deal-history__more"
              onClick={() => void loadMore()}
              disabled={loadingMore}
            >
              {loadingMore ? 'Загрузка…' : 'Показать ещё'}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
