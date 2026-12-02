/**
 * Клиентская часть обращений к блокам «Главной».
 * Контракт повторяет остальные разделы: сервер — snake_case, интерфейс — camelCase.
 */

const API_BASE = '/api';

/** Ошибка запроса блока «Главной». */
export class HomeApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'HomeApiError';
    this.status = status;
  }
}

async function request<T>(path: string, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      headers: { Accept: 'application/json' },
      signal,
    });
  } catch {
    throw new HomeApiError(0, 'Нет связи с сервером');
  }
  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }
  if (!response.ok) {
    const body = (payload ?? {}) as { error?: { message?: string } };
    throw new HomeApiError(response.status, body.error?.message ?? 'Ошибка сервера');
  }
  return payload as T;
}

/** Задача в блоке «Задачи». */
export interface HomeTask {
  id: string;
  title: string;
  due_at: string;
  status_view: string;
  deal_id: string | null;
  deal_title: string | null;
  /** Задача поставлена комитетом: открывается карточка комитета, не задачи. */
  committee_id: string | null;
}

/** Комитет в блоке «Комитеты». */
export interface HomeCommittee {
  id: string;
  title: string;
  initiator_full_name: string;
  created_at: string;
}

/** Взаимодействие в блоке «Взаимодействия на сегодня». */
export interface HomeInteraction {
  id: string;
  type: string;
  planned_at: string;
  counterparty_name: string;
  title: string;
  deal_title: string | null;
}

/** Сделка в блоке «Сделки без движения». */
export interface HomeDeal {
  id: string;
  title: string;
  status: string;
  status_label: string;
  client_name: string;
  changed_at: string;
}

/** Комитеты блока: `visible` — показывать ли блок (только участникам). */
export interface HomeCommitteesPage {
  visible: boolean;
  items: HomeCommittee[];
}

export async function fetchHomeTasks(signal?: AbortSignal): Promise<HomeTask[]> {
  return (await request<{ items: HomeTask[] }>('/home/tasks', signal)).items ?? [];
}

export async function fetchHomeCommittees(signal?: AbortSignal): Promise<HomeCommitteesPage> {
  const dto = await request<HomeCommitteesPage>('/home/committees', signal);
  return { visible: dto.visible === true, items: dto.items ?? [] };
}

export async function fetchHomeInteractions(signal?: AbortSignal): Promise<HomeInteraction[]> {
  return (await request<{ items: HomeInteraction[] }>('/home/interactions', signal)).items ?? [];
}

/** Блок «Взаимодействия»: все записи пользователя, кроме текущего дня. */
export async function fetchHomeInteractionsOther(
  signal?: AbortSignal,
): Promise<HomeInteraction[]> {
  return (
    (await request<{ items: HomeInteraction[] }>('/home/interactions?scope=other', signal)).items ??
    []
  );
}

export async function fetchHomeDeals(signal?: AbortSignal): Promise<HomeDeal[]> {
  return (await request<{ items: HomeDeal[] }>('/home/deals', signal)).items ?? [];
}
