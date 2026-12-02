/**
 * Клиентская часть обращений к API модуля «Комитет».
 * Контракт повторяет остальные разделы: сервер — snake_case, интерфейс — camelCase.
 */

import type {
  CommitteeAccess,
  CommitteeChat,
  CommitteeCondition,
  CommitteeDecision,
  CommitteeDetails,
  CommitteeHistoryEntry,
  CommitteeLogEntry,
  CommitteeMember,
  CommitteeMessage,
  CommitteeSnapshot,
  CommitteeStatus,
  CommitteeSubstitution,
  CommitteeSummary,
  CommitteeVote,
  CommitteeVoter,
  DealCommittee,
} from '../types';

const API_BASE = '/api';

/** Ошибка запроса: статус и ошибки полей. */
export class CommitteeApiError extends Error {
  readonly status: number;
  readonly fieldErrors: Record<string, string> | null;

  constructor(status: number, message: string, fieldErrors: Record<string, string> | null = null) {
    super(message);
    this.name = 'CommitteeApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      headers: { Accept: 'application/json', ...(init.headers ?? {}) },
      ...init,
    });
  } catch {
    throw new CommitteeApiError(0, 'Нет связи с сервером');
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
    const body = (payload ?? {}) as {
      error?: { message?: string; fieldErrors?: Record<string, string> };
    };
    throw new CommitteeApiError(
      response.status,
      body.error?.message ?? 'Ошибка сервера',
      body.error?.fieldErrors ?? null,
    );
  }

  return payload as T;
}

interface CommitteeMemberDto {
  id: string;
  user_id: string;
  full_name: string;
  starts_at: string | null;
  ends_at: string | null;
}

function toMember(dto: CommitteeMemberDto): CommitteeMember {
  return {
    id: dto.id,
    userId: dto.user_id,
    fullName: dto.full_name,
    startsAt: dto.starts_at ?? null,
    endsAt: dto.ends_at ?? null,
  };
}

interface CommitteeSubstitutionDto {
  id: string;
  replaced_user_id: string;
  replaced_full_name: string;
  substitute_user_id: string;
  substitute_full_name: string;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
  is_active: boolean;
  is_planned: boolean;
  is_finished: boolean;
}

function toSubstitution(dto: CommitteeSubstitutionDto): CommitteeSubstitution {
  return {
    id: dto.id,
    replacedUserId: dto.replaced_user_id,
    replacedFullName: dto.replaced_full_name,
    substituteUserId: dto.substitute_user_id,
    substituteFullName: dto.substitute_full_name,
    startsAt: dto.starts_at ?? null,
    endsAt: dto.ends_at ?? null,
    createdAt: dto.created_at,
    isActive: dto.is_active === true,
    isPlanned: dto.is_planned === true,
    isFinished: dto.is_finished === true,
  };
}

interface CommitteeLogDto {
  id: string;
  action: string;
  description: string;
  user_full_name: string;
  created_at: string;
}

function toLogEntry(dto: CommitteeLogDto): CommitteeLogEntry {
  return {
    id: dto.id,
    action: dto.action,
    description: dto.description,
    userFullName: dto.user_full_name,
    createdAt: dto.created_at,
  };
}

interface CommitteeSummaryDto {
  id: string;
  deal_id: string;
  title: string;
  status: string;
  status_label: string;
  deal_title: string;
  client_full_name: string;
  initiator_user_id: string | null;
  initiator_full_name: string;
  created_at: string;
  decided_at: string | null;
  /** Непрочитанные сообщения чатов: считаются по пользователю. */
  unread_messages?: number;
}

function toSummary(dto: CommitteeSummaryDto): CommitteeSummary {
  return {
    id: dto.id,
    dealId: dto.deal_id,
    title: dto.title,
    status: dto.status as CommitteeStatus,
    statusLabel: dto.status_label,
    dealTitle: dto.deal_title,
    clientFullName: dto.client_full_name,
    initiatorUserId: dto.initiator_user_id ?? null,
    initiatorFullName: dto.initiator_full_name,
    createdAt: dto.created_at,
    decidedAt: dto.decided_at ?? null,
    unreadMessages: dto.unread_messages ?? 0,
  };
}

interface CommitteeVoteDto {
  id: string;
  user_id: string;
  full_name: string;
  decision: string;
  decision_label: string;
  conditions: string[];
  conditions_labels: string[];
  created_at: string;
  updated_at: string;
}

function toVote(dto: CommitteeVoteDto): CommitteeVote {
  return {
    id: dto.id,
    userId: dto.user_id,
    fullName: dto.full_name,
    decision: dto.decision as CommitteeDecision,
    decisionLabel: dto.decision_label,
    conditions: (dto.conditions ?? []) as CommitteeCondition[],
    conditionsLabels: dto.conditions_labels ?? [],
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
  };
}

interface CommitteeMessageDto {
  id: string;
  chat: string;
  user_id: string;
  author_full_name: string;
  body: string;
  created_at: string;
}

function toMessage(dto: CommitteeMessageDto): CommitteeMessage {
  return {
    id: dto.id,
    chat: dto.chat as CommitteeChat,
    userId: dto.user_id,
    authorFullName: dto.author_full_name,
    body: dto.body,
    createdAt: dto.created_at,
  };
}

interface CommitteeHistoryDto {
  id: string;
  action: string;
  description: string;
  user_full_name: string;
  created_at: string;
}

function toHistory(dto: CommitteeHistoryDto): CommitteeHistoryEntry {
  return {
    id: dto.id,
    action: dto.action,
    description: dto.description,
    userFullName: dto.user_full_name,
    createdAt: dto.created_at,
  };
}

interface CommitteeAccessDto {
  is_voter: boolean;
  is_initiator: boolean;
  is_participant: boolean;
  can_view: boolean;
  can_view_members_chat: boolean;
  can_vote: boolean;
  can_write_members_chat: boolean;
  can_write_general_chat: boolean;
}

function toAccess(dto: CommitteeAccessDto): CommitteeAccess {
  return {
    isVoter: dto.is_voter === true,
    isInitiator: dto.is_initiator === true,
    isParticipant: dto.is_participant === true,
    canView: dto.can_view === true,
    canViewMembersChat: dto.can_view_members_chat === true,
    canVote: dto.can_vote === true,
    canWriteMembersChat: dto.can_write_members_chat === true,
    canWriteGeneralChat: dto.can_write_general_chat === true,
  };
}

interface CommitteeSnapshotDto {
  client?: {
    id: string;
    full_name: string;
    phone: string;
    email?: string | null;
    comment?: string | null;
    address?: { label: string; value: string }[];
  } | null;
  deal?: {
    title: string;
    created_at: string | null;
    manager_user_id: string | null;
    manager_full_name: string;
  } | null;
  lease_item?: {
    mark_name?: string | null;
    model_name?: string | null;
    year?: number | null;
    mileage?: number | null;
  } | null;
  schedule?: {
    id: string;
    number: number;
    created_at: string;
    value_with_vat: number;
    vat_mode: string;
    lease_term_months: number;
    lease_rate_percent: number;
    advance_amount: number;
    advance_date: string;
    user_full_name: string;
  } | null;
  initiator?: { user_id: string; full_name: string } | null;
  voters?: { user_id: string; full_name: string }[];
}

/** Снимок комитета: значения зафиксированы на момент создания записи. */
function toSnapshot(dto: CommitteeSnapshotDto | null | undefined): CommitteeSnapshot {
  const source = dto ?? {};
  return {
    client: source.client
      ? {
          id: source.client.id,
          fullName: source.client.full_name,
          phone: source.client.phone,
          email: source.client.email ?? null,
          comment: source.client.comment ?? null,
          address: source.client.address ?? [],
        }
      : null,
    deal: source.deal
      ? {
          title: source.deal.title,
          createdAt: source.deal.created_at ?? null,
          managerUserId: source.deal.manager_user_id ?? null,
          managerFullName: source.deal.manager_full_name ?? '',
        }
      : null,
    leaseItem: source.lease_item
      ? {
          markName: source.lease_item.mark_name ?? null,
          modelName: source.lease_item.model_name ?? null,
          year: source.lease_item.year ?? null,
          mileage: source.lease_item.mileage ?? null,
        }
      : null,
    schedule: source.schedule
      ? {
          id: source.schedule.id,
          number: source.schedule.number,
          createdAt: source.schedule.created_at,
          valueWithVat: source.schedule.value_with_vat,
          vatMode: source.schedule.vat_mode === '20' ? '20' : 'none',
          leaseTermMonths: source.schedule.lease_term_months,
          leaseRatePercent: source.schedule.lease_rate_percent,
          advanceAmount: source.schedule.advance_amount,
          advanceDate: source.schedule.advance_date,
          userFullName: source.schedule.user_full_name,
        }
      : null,
    initiator: source.initiator
      ? { userId: source.initiator.user_id, fullName: source.initiator.full_name }
      : null,
    voters: (source.voters ?? []).map((voter) => ({
      userId: voter.user_id,
      fullName: voter.full_name,
    })),
  };
}

interface CommitteeVoterDto {
  user_id: string;
  full_name: string;
  original_user_id: string;
  original_full_name: string;
  substituted: boolean;
  substitution_id: string | null;
  has_voted: boolean;
  vote: CommitteeVoteDto | null;
}

function toVoter(voter: CommitteeVoterDto): CommitteeVoter {
  return {
    userId: voter.user_id,
    fullName: voter.full_name,
    originalUserId: voter.original_user_id ?? voter.user_id,
    originalFullName: voter.original_full_name ?? voter.full_name,
    substituted: voter.substituted === true,
    substitutionId: voter.substitution_id ?? null,
    hasVoted: voter.has_voted === true,
    vote: voter.vote ? toVote(voter.vote) : null,
  };
}

interface CommitteeDetailsDto extends CommitteeSummaryDto {
  snapshot: CommitteeSnapshotDto;
  votes: CommitteeVoteDto[];
  voters: CommitteeVoterDto[];
  result_conditions: string[];
  history: CommitteeHistoryDto[];
  messages: Record<string, CommitteeMessageDto[]>;
  /** Непрочитанные сообщения чатов: считаются по пользователю. */
  unread?: { members?: number; general?: number };
  /** Идентификаторы непрочитанных сообщений: чат открывается на первом из них. */
  unread_message_ids?: { members?: string[]; general?: string[] };
  access: CommitteeAccessDto;
  my_vote: CommitteeVoteDto | null;
}

function toDetails(dto: CommitteeDetailsDto): CommitteeDetails {
  const voters: CommitteeVoter[] = (dto.voters ?? []).map(toVoter);
  return {
    ...toSummary(dto),
    snapshot: toSnapshot(dto.snapshot),
    votes: (dto.votes ?? []).map(toVote),
    voters,
    resultConditions: (dto.result_conditions ?? []) as CommitteeCondition[],
    history: (dto.history ?? []).map(toHistory),
    messages: {
      members: (dto.messages?.members ?? []).map(toMessage),
      general: (dto.messages?.general ?? []).map(toMessage),
    },
    unread: {
      members: dto.unread?.members ?? 0,
      general: dto.unread?.general ?? 0,
    },
    unreadMessageIds: {
      members: dto.unread_message_ids?.members ?? [],
      general: dto.unread_message_ids?.general ?? [],
    },
    access: toAccess(dto.access),
    myVote: dto.my_vote ? toVote(dto.my_vote) : null,
  };
}

/** Участники комитета и их замены: состав справочника «Комитет». */
export interface CommitteeMembersPage {
  members: CommitteeMember[];
  substitutions: CommitteeSubstitution[];
}

/** Участники комитета из «Справочника» вместе с заменами. */
export async function fetchCommitteeMembers(signal?: AbortSignal): Promise<CommitteeMembersPage> {
  const dto = await request<{
    items: CommitteeMemberDto[];
    substitutions?: CommitteeSubstitutionDto[];
  }>('/committee/members', { signal });
  return {
    members: (dto.items ?? []).map(toMember),
    substitutions: (dto.substitutions ?? []).map(toSubstitution),
  };
}

/** Новая замена участника: во время срока вместо него голосует замещающий. */
export async function createCommitteeSubstitution(
  input: {
    replacedUserId: string;
    substituteUserId: string;
    startsAt: string | null;
    endsAt: string | null;
  },
  signal?: AbortSignal,
): Promise<CommitteeSubstitution> {
  const dto = await request<CommitteeSubstitutionDto>('/committee/substitutions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      replaced_user_id: input.replacedUserId,
      substitute_user_id: input.substituteUserId,
      starts_at: input.startsAt,
      ends_at: input.endsAt,
    }),
    signal,
  });
  return toSubstitution(dto);
}

/** Правка замены: заменяющий и срок. */
export async function updateCommitteeSubstitution(
  id: string,
  input: { substituteUserId: string; startsAt: string | null; endsAt: string | null },
  signal?: AbortSignal,
): Promise<CommitteeSubstitution> {
  const dto = await request<CommitteeSubstitutionDto>(
    `/committee/substitutions/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        substitute_user_id: input.substituteUserId,
        starts_at: input.startsAt,
        ends_at: input.endsAt,
      }),
      signal,
    },
  );
  return toSubstitution(dto);
}

/** Отмена замены: подмена перестаёт действовать сразу. */
export async function deleteCommitteeSubstitution(
  id: string,
  signal?: AbortSignal,
): Promise<void> {
  await request<{ status: string }>(`/committee/substitutions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    signal,
  });
}

/** Журнал справочника «Комитет»: участники, замены и их отмена. */
export async function fetchCommitteeLog(signal?: AbortSignal): Promise<CommitteeLogEntry[]> {
  const dto = await request<{ items: CommitteeLogDto[] }>('/committee/log', { signal });
  return (dto.items ?? []).map(toLogEntry);
}

/**
 * Отметка прочитанными показанных сообщений: клиент присылает только те
 * сообщения, которые попали в зону отображения. Возвращает, сколько сообщений
 * чата осталось непрочитанными.
 */
export async function markCommitteeMessagesRead(
  id: string,
  chat: CommitteeChat,
  messageIds: string[],
  signal?: AbortSignal,
): Promise<number> {
  const dto = await request<{ unread?: number }>(
    `/committees/${encodeURIComponent(id)}/messages/read`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat, message_ids: messageIds }),
      signal,
    },
  );
  return typeof dto.unread === 'number' ? dto.unread : 0;
}

/** Добавление участника: период участия необязателен. */
export async function createCommitteeMember(
  input: { userId: string; startsAt: string | null; endsAt: string | null },
  signal?: AbortSignal,
): Promise<CommitteeMember> {
  const dto = await request<CommitteeMemberDto>('/committee/members', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user_id: input.userId,
      starts_at: input.startsAt,
      ends_at: input.endsAt,
    }),
    signal,
  });
  return toMember(dto);
}

/** Правка периода участия: пользователь записи не меняется. */
export async function updateCommitteeMember(
  id: string,
  input: { startsAt: string | null; endsAt: string | null },
  signal?: AbortSignal,
): Promise<CommitteeMember> {
  const dto = await request<CommitteeMemberDto>(
    `/committee/members/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ starts_at: input.startsAt, ends_at: input.endsAt }),
      signal,
    },
  );
  return toMember(dto);
}

export async function deleteCommitteeMember(id: string, signal?: AbortSignal): Promise<void> {
  await request<{ status: string }>(`/committee/members/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    signal,
  });
}

/** Отбор списка комитетов: дата создания, инициатор, статус и поиск. */
export interface CommitteeFilter {
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  /** Инициаторы комитета; пустой список не ограничивает. */
  initiator?: string[];
  /** Статус комитета; пустая строка не ограничивает. */
  status?: string;
}

/** Список комитетов: от новых к старым. */
export async function fetchCommittees(
  filters: CommitteeFilter = {},
  signal?: AbortSignal,
): Promise<CommitteeSummary[]> {
  const params = new URLSearchParams();
  if (filters.search) params.set('search', filters.search);
  if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
  if (filters.dateTo) params.set('dateTo', filters.dateTo);
  if (filters.status) params.set('status', filters.status);
  for (const id of filters.initiator ?? []) params.append('initiator', id);
  const query = params.toString();
  const dto = await request<{ items: CommitteeSummaryDto[] }>(
    `/committees${query ? `?${query}` : ''}`,
    { signal },
  );
  return (dto.items ?? []).map(toSummary);
}

/** Полная карточка комитета: снимок, голоса, чаты, журнал и права. */
export async function fetchCommittee(id: string, signal?: AbortSignal): Promise<CommitteeDetails> {
  const dto = await request<CommitteeDetailsDto>(`/committees/${encodeURIComponent(id)}`, {
    signal,
  });
  return toDetails(dto);
}

interface DealCommitteeDto extends CommitteeSummaryDto {
  voters: CommitteeVoterDto[];
}

function toDealCommittee(dto: DealCommitteeDto): DealCommittee {
  return {
    ...toSummary(dto),
    voters: (dto.voters ?? []).map(toVoter),
  };
}

/** Комитеты сделки: вкладка «Комитет» карточки сделки, от новых к старым. */
export async function fetchDealCommittees(
  dealId: string,
  signal?: AbortSignal,
): Promise<DealCommittee[]> {
  const dto = await request<{ items: DealCommitteeDto[] }>(
    `/deals/${encodeURIComponent(dealId)}/committees`,
    { signal },
  );
  return (dto.items ?? []).map(toDealCommittee);
}

/**
 * Перезапуск комитета: новое рассмотрение по свежему снимку сделки. Доступно,
 * когда последний комитет уже принял решение, а сделка стоит на «Комитете».
 */
export async function restartDealCommittee(
  dealId: string,
  signal?: AbortSignal,
): Promise<DealCommittee> {
  const dto = await request<DealCommitteeDto>(
    `/deals/${encodeURIComponent(dealId)}/committees`,
    { method: 'POST', signal },
  );
  return toDealCommittee(dto);
}

/** Голос участника: повторный голос заменяет прежний, пока итог не принят. */
export async function saveCommitteeVote(
  id: string,
  input: { decision: CommitteeDecision; conditions: CommitteeCondition[] },
  signal?: AbortSignal,
): Promise<CommitteeDetails> {
  const dto = await request<CommitteeDetailsDto>(
    `/committees/${encodeURIComponent(id)}/vote`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: input.decision, conditions: input.conditions }),
      signal,
    },
  );
  return toDetails(dto);
}

/** Сообщение чата: после принятого итога сервер отвечает 409. */
export async function sendCommitteeMessage(
  id: string,
  input: { chat: CommitteeChat; body: string },
  signal?: AbortSignal,
): Promise<CommitteeMessage> {
  const dto = await request<CommitteeMessageDto>(
    `/committees/${encodeURIComponent(id)}/messages`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat: input.chat, body: input.body }),
      signal,
    },
  );
  return toMessage(dto);
}


