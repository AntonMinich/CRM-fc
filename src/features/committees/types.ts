/**
 * Типы модуля «Комитет».
 * Контракт общий: сервер — snake_case, интерфейс — camelCase.
 */

/** Статус комитета: до итога — «На рассмотрении». */
export type CommitteeStatus = 'pending' | 'approved' | 'approved_with_conditions' | 'rejected';

/** Решение участника голосования. */
export type CommitteeDecision = 'rejected' | 'approved' | 'approved_with_conditions';

/** Дополнительное условие решения «Одобрено с доп. условиями». */
export type CommitteeCondition = 'advance' | 'pdk' | 'guarantor';

/** Чат карточки комитета: участников и общий. */
export type CommitteeChat = 'members' | 'general';

/** Участник комитета из «Справочника». */
export interface CommitteeMember {
  id: string;
  userId: string;
  fullName: string;
  /** Начало периода участия; null — без ограничения. */
  startsAt: string | null;
  /** Конец периода участия; null — без ограничения. */
  endsAt: string | null;
}

/** Запись списка комитетов. */
export interface CommitteeSummary {
  id: string;
  dealId: string;
  title: string;
  status: CommitteeStatus;
  statusLabel: string;
  dealTitle: string;
  clientFullName: string;
  initiatorUserId: string | null;
  initiatorFullName: string;
  createdAt: string;
  decidedAt: string | null;
  /** Непрочитанные сообщения чатов: отметка в таблице комитетов. */
  unreadMessages: number;
}

/** Голос участника. */
export interface CommitteeVote {
  id: string;
  userId: string;
  fullName: string;
  decision: CommitteeDecision;
  decisionLabel: string;
  conditions: CommitteeCondition[];
  conditionsLabels: string[];
  createdAt: string;
  updatedAt: string;
}

/** Участник комитета с его голосом: голос есть не у всех. */
export interface CommitteeVoter {
  userId: string;
  fullName: string;
  /** Участник, за которого голосует замещающий. */
  originalUserId: string;
  originalFullName: string;
  /** true — сейчас за место голосует замещающий пользователь. */
  substituted: boolean;
  substitutionId: string | null;
  hasVoted: boolean;
  vote: CommitteeVote | null;
}

/** Замена участника: во время срока вместо него голосует замещающий. */
export interface CommitteeSubstitution {
  id: string;
  replacedUserId: string;
  replacedFullName: string;
  substituteUserId: string;
  substituteFullName: string;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
  /** Действует сейчас. */
  isActive: boolean;
  /** Срок ещё не начался. */
  isPlanned: boolean;
  /** Срок уже прошёл: замена больше не действует. */
  isFinished: boolean;
}

/** Запись журнала справочника «Комитет». */
export interface CommitteeLogEntry {
  id: string;
  action: string;
  description: string;
  userFullName: string;
  createdAt: string;
}

/** Сообщение чата. */
export interface CommitteeMessage {
  id: string;
  chat: CommitteeChat;
  userId: string;
  authorFullName: string;
  body: string;
  createdAt: string;
}

/** Запись журнала комитета. */
export interface CommitteeHistoryEntry {
  id: string;
  action: string;
  description: string;
  userFullName: string;
  createdAt: string;
}

/** Права текущего пользователя в комитете. */
export interface CommitteeAccess {
  isVoter: boolean;
  isInitiator: boolean;
  /** Участник комитета: согласующее лицо (в том числе замещающее) или инициатор. */
  isParticipant: boolean;
  /** Доступ к карточке: только у участников комитета. */
  canView: boolean;
  /** Чат участников: у инициатора комитета его нет. */
  canViewMembersChat: boolean;
  canVote: boolean;
  canWriteMembersChat: boolean;
  canWriteGeneralChat: boolean;
}

/** Непрочитанные сообщения чатов комитета: у каждого пользователя свои. */
export interface CommitteeUnread {
  members: number;
  general: number;
}

/** Идентификаторы непрочитанных сообщений: чат открывается на первом из них. */
export interface CommitteeUnreadMessageIds {
  members: string[];
  general: string[];
}

/** Данные клиента в снимке комитета. */
export interface CommitteeSnapshotClient {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  comment: string | null;
  address: { label: string; value: string }[];
}

/** Действующий график в снимке комитета. */
export interface CommitteeSnapshotSchedule {
  id: string;
  number: number;
  createdAt: string;
  valueWithVat: number;
  vatMode: 'none' | '20';
  leaseTermMonths: number;
  leaseRatePercent: number;
  advanceAmount: number;
  advanceDate: string;
  userFullName: string;
}

/** Данные сделки в снимке комитета. */
export interface CommitteeSnapshotDeal {
  title: string;
  createdAt: string | null;
  managerUserId: string | null;
  managerFullName: string;
}

/** Предмет лизинга в снимке комитета: наименования и числовые поля. */
export interface CommitteeSnapshotLeaseItem {
  markName: string | null;
  modelName: string | null;
  year: number | null;
  mileage: number | null;
}

/** Снимок данных сделки на момент создания комитета. */
export interface CommitteeSnapshot {
  client: CommitteeSnapshotClient | null;
  deal: CommitteeSnapshotDeal | null;
  leaseItem: CommitteeSnapshotLeaseItem | null;
  schedule: CommitteeSnapshotSchedule | null;
  initiator: { userId: string; fullName: string } | null;
  voters: { userId: string; fullName: string }[];
}

/** Полная карточка комитета. */
export interface CommitteeDetails extends CommitteeSummary {
  snapshot: CommitteeSnapshot;
  votes: CommitteeVote[];
  voters: CommitteeVoter[];
  resultConditions: CommitteeCondition[];
  history: CommitteeHistoryEntry[];
  messages: Record<CommitteeChat, CommitteeMessage[]>;
  /** Непрочитанные сообщения: показываются у вкладки «Чаты». */
  unread: CommitteeUnread;
  /** Чат открывается на первом непрочитанном сообщении. */
  unreadMessageIds: CommitteeUnreadMessageIds;
  access: CommitteeAccess;
  /** Голос текущего пользователя: форма голосования предзаполняется им. */
  myVote: CommitteeVote | null;
}

/** Комитет сделки со сведениями о голосовании: вкладка «Комитет» карточки сделки. */
export interface DealCommittee extends CommitteeSummary {
  voters: CommitteeVoter[];
}
