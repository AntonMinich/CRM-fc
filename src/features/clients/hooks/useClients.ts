import { useCallback, useEffect, useRef, useState } from 'react';

import { fetchClients } from '../api/clientsApi';
import type { Client, LoadStatus } from '../types';

/** Объём страницы по умолчанию (раздел 5 ТЗ). */
export const CLIENTS_PAGE_SIZE = 50;

interface ClientsState {
  status: LoadStatus;
  items: Client[];
  total: number;
  hasMore: boolean;
  page: number;
  loadingMore: boolean;
}

const INITIAL_STATE: ClientsState = {
  status: 'loading',
  items: [],
  total: 0,
  hasMore: false,
  page: 1,
  loadingMore: false,
};

/** Загрузка списка клиентов с поиском, отбором по ответственным и догрузкой страниц. */
export function useClients(search: string, responsible: string[] = []) {
  const [state, setState] = useState<ClientsState>(INITIAL_STATE);
  const searchRef = useRef(search);
  const responsibleRef = useRef(responsible);
  const pageRef = useRef(1);
  const hasMoreRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  /** Отпечаток отбора: список перезагружается при смене набора ответственных. */
  const responsibleKey = responsible.join(',');

  useEffect(() => {
    searchRef.current = search;
    responsibleRef.current = responsible;
  }, [search, responsible, responsibleKey]);

  const load = useCallback(
    async (page: number, options: { search: string; responsible: string[]; append: boolean }) => {
      // Предыдущий запрос отменяется: запоздавший ответ не заменит новый результат.
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setState((previous) =>
        options.append
          ? { ...previous, loadingMore: true }
          : { ...INITIAL_STATE, status: 'loading' },
      );

      try {
        const result = await fetchClients(
          {
            search: options.search,
            responsible: options.responsible,
            page,
            pageSize: CLIENTS_PAGE_SIZE,
          },
          controller.signal,
        );
        pageRef.current = result.page;
        hasMoreRef.current = result.hasMore;
        setState((previous) => ({
          status: 'ready',
          items: options.append ? [...previous.items, ...result.items] : result.items,
          total: result.total,
          hasMore: result.hasMore,
          page: result.page,
          loadingMore: false,
        }));
      } catch {
        if (controller.signal.aborted) return;
        setState((previous) =>
          options.append ? { ...previous, loadingMore: false } : { ...INITIAL_STATE, status: 'error' },
        );
      }
    },
    [],
  );

  useEffect(() => {
    void load(1, { search, responsible, append: false });
    return () => abortRef.current?.abort();
    // Отбор сравнивается по составу (responsibleKey), а не по ссылке на массив.
  }, [load, search, responsibleKey]);

  /** Повторная загрузка с первой страницы; поиск можно задать явно. */
  const reload = useCallback(
    (searchOverride?: string) => {
      void load(1, {
        search: searchOverride ?? searchRef.current,
        responsible: responsibleRef.current,
        append: false,
      });
    },
    [load],
  );

  /** Догрузка следующей страницы с сохранением поиска и отбора. */
  const loadMore = useCallback(() => {
    if (!hasMoreRef.current) return;
    void load(pageRef.current + 1, {
      search: searchRef.current,
      responsible: responsibleRef.current,
      append: true,
    });
  }, [load]);

  return {
    status: state.status,
    items: state.items,
    total: state.total,
    hasMore: state.hasMore,
    loadingMore: state.loadingMore,
    reload,
    loadMore,
  };
}
