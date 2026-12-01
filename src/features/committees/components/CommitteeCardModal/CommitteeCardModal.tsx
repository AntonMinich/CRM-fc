/**
 * Карточка комитета: снимок данных сделки, голосование, итог, журнал и два чата.
 *
 * Информация показывается из снимка, сохранённого при создании комитета, поэтому
 * правки сделки карточку не меняют. Для графика доступны те же действия, что на
 * вкладке «График» сделки: просмотр, открыть PDF и скачать.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import { useAuth } from '../../../auth/AuthContext';
import { CommitteeChat } from './CommitteeChat';
import {
  dealSchedulePdfUrl,
  fetchDealScheduleDetails,
} from '../../../crm/api/dealsApi';
import { DealSchedulePreview } from '../../../crm/components/DealSchedulePanel/DealSchedulePanel';
import type { DealScheduleDetails } from '../../../crm/types';
import { formatMoney } from '../../../crm/utils/formatMoney';
import '../../../clients/components/ClientForm/ClientForm.css';
import {
  CommitteeApiError,
  fetchCommittee,
  saveCommitteeVote,
  sendCommitteeMessage,
} from '../../api/committeesApi';
import type {
  CommitteeChat as CommitteeChatName,
  CommitteeCondition,
  CommitteeDecision,
  CommitteeDetails,
  CommitteeStatus,
} from '../../types';
import {
  COMMITTEE_CHAT_LABELS,
  COMMITTEE_CONDITION_OPTIONS,
  COMMITTEE_DECISION_OPTIONS,
  committeeStatusTone,
  formatCommitteeMoment,
} from '../../utils/committeeDisplay';
import './CommitteeCardModal.css';

type Status = 'loading' | 'ready' | 'error';

interface CommitteeCardModalProps {
  /** Идентификатор открытого комитета; null — окно закрыто. */
  committeeId: string | null;
  onClose: () => void;
  /** Непрочитанные сообщения изменились: отметка в списке комитетов обновляется. */
  onCommitteeChange?: (update: {
    id: string;
    status: CommitteeStatus;
    statusLabel: string;
    decidedAt: string | null;
    unreadMessages: number;
  }) => void;
}

/** Сумма снимка без кода валюты: валюта указана в подписи. */
function amount(value: number): string {
  return formatMoney(value).replace(/\u00A0BYN$/, '');
}

export function CommitteeCardModal({
  committeeId,
  onClose,
  onCommitteeChange,
}: CommitteeCardModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  /** Текущий пользователь: его сообщения в чатах показываются справа. */
  const { user } = useAuth();
  const [status, setStatus] = useState<Status>('loading');
  const [committee, setCommittee] = useState<CommitteeDetails | null>(null);
  const [activeTab, setActiveTab] = useState<'card' | 'history' | 'chats'>('card');
  /** Черновик голоса: решение и отмеченные условия. */
  const [decision, setDecision] = useState<CommitteeDecision>('approved');
  const [conditions, setConditions] = useState<CommitteeCondition[]>([]);
  const [voteErrors, setVoteErrors] = useState<Record<string, string>>({});
  const [voteError, setVoteError] = useState<string | null>(null);
  const [voting, setVoting] = useState(false);
  /** Раскрытый график снимка: расчёт строится по сохранённым параметрам. */
  const [schedule, setSchedule] = useState<{
    state: 'loading' | 'ready' | 'error';
    details: DealScheduleDetails | null;
  } | null>(null);
  /** Черновики сообщений чатов. */
  const [drafts, setDrafts] = useState<Record<CommitteeChatName, string>>({
    members: '',
    general: '',
  });
  const [chatBusy, setChatBusy] = useState<CommitteeChatName | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  // Нативный <dialog>: открытие и закрытие окна.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (committeeId && !dialog.open) dialog.showModal();
    if (!committeeId && dialog.open) dialog.close();
  }, [committeeId]);

  useEffect(() => {
    if (!committeeId) return;
    const controller = new AbortController();
    setStatus('loading');
    setSchedule(null);
    setVoteErrors({});
    setVoteError(null);
    setChatError(null);
    setDrafts({ members: '', general: '' });
    setActiveTab('card');
    void fetchCommittee(committeeId, controller.signal)
      .then((details) => {
        if (controller.signal.aborted) return;
        setCommittee(details);
        setStatus('ready');
        // Свой голос показывается в форме: его можно изменить, пока нет итога.
        setDecision(details.myVote?.decision ?? 'approved');
        setConditions(details.myVote?.conditions ?? []);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setCommittee(null);
        setStatus('error');
      });
    return () => controller.abort();
  }, [committeeId]);

  /** Свой голос: сервер отдаёт его отдельно, чтобы форма была предзаполнена. */
  const myVote = committee?.myVote ?? null;

  const handleClose = useCallback(() => {
    onClose();
  }, [onClose]);

  const handleVote = async () => {
    if (!committee || voting) return;
    const nextErrors: Record<string, string> = {};
    if (decision === 'approved_with_conditions' && conditions.length === 0) {
      nextErrors.conditions = 'Отметьте хотя бы одно условие';
    }
    setVoteErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setVoting(true);
    setVoteError(null);
    try {
      const details = await saveCommitteeVote(committee.id, { decision, conditions });
      setCommittee(details);
    } catch (error) {
      if (error instanceof CommitteeApiError && error.fieldErrors) {
        setVoteErrors(error.fieldErrors);
      } else {
        setVoteError('Не удалось сохранить голос. Попробуйте ещё раз');
      }
    } finally {
      setVoting(false);
    }
  };

  const handleSend = async (chat: CommitteeChatName) => {
    if (!committee || chatBusy) return;
    const body = drafts[chat].trim();
    if (body === '') {
      setChatError('Введите сообщение');
      return;
    }
    setChatBusy(chat);
    setChatError(null);
    try {
      const message = await sendCommitteeMessage(committee.id, { chat, body });
      setCommittee((current) =>
        current
          ? { ...current, messages: { ...current.messages, [chat]: [...current.messages[chat], message] } }
          : current,
      );
      setDrafts((current) => ({ ...current, [chat]: '' }));
    } catch {
      setChatError('Не удалось отправить сообщение');
    } finally {
      setChatBusy(null);
    }
  };

  /** Просмотр графика: расчёт строится по снимку параметров комитета. */
  const toggleSchedule = async () => {
    if (!committee?.snapshot.schedule) return;
    if (schedule) {
      setSchedule(null);
      return;
    }
    setSchedule({ state: 'loading', details: null });
    try {
      const details = await fetchDealScheduleDetails(
        committee.dealId,
        committee.snapshot.schedule.id,
      );
      setSchedule({ state: 'ready', details });
    } catch {
      setSchedule({ state: 'error', details: null });
    }
  };

  const client = committee?.snapshot.client ?? null;
  const scheduleSnapshot = committee?.snapshot.schedule ?? null;
  const pending = committee?.status === 'pending';
  const conditionsText = (committee?.resultConditions ?? [])
    .map(
      (condition) =>
        COMMITTEE_CONDITION_OPTIONS.find((option) => option.value === condition)?.label ??
        condition,
    )
    .join(', ');
  // Итог показывается сразу после фиксации: два отказа фиксируют его, даже если
  // проголосовали ещё не все.
  const solutionText =
    committee && committee.status !== 'pending'
      ? `${committee.statusLabel}${conditionsText === '' ? '' : ` (${conditionsText})`}`
      : '—';

  /** Новые сообщения в видимых чатах: показываются у вкладки «Чаты». */
  const unreadTotal = (committee?.unread.members ?? 0) + (committee?.unread.general ?? 0);

  /** Показанные сообщения отмечены прочитанными: счётчик чата обновляется. */
  const handleChatRead = useCallback((chat: CommitteeChatName, unread: number) => {
    setCommittee((current) =>
      current ? { ...current, unread: { ...current.unread, [chat]: unread } } : current,
    );
  }, []);

  // Изменения комитета сразу отражаются в списке: статус, итог и счётчики новых.
  useEffect(() => {
    if (!committee) return;
    onCommitteeChange?.({
      id: committee.id,
      status: committee.status,
      statusLabel: committee.statusLabel,
      decidedAt: committee.decidedAt,
      unreadMessages: unreadTotal,
    });
  }, [committee, unreadTotal, onCommitteeChange]);

  return (
    <dialog
      ref={dialogRef}
      className="client-modal committee-card"
      aria-labelledby="committee-card-title"
      onCancel={(event) => {
        event.preventDefault();
        handleClose();
      }}
    >
      <button
        type="button"
        className="client-modal__close"
        aria-label="Закрыть"
        onClick={handleClose}
      >
        ×
      </button>

      <h2 className="client-modal__title" id="committee-card-title">
        {committee?.title ?? 'Комитет'}
      </h2>

      {status === 'loading' ? (
        <p className="client-table-state">
          <span className="client-spinner" aria-hidden="true" />
          Загрузка…
        </p>
      ) : null}
      {status === 'error' ? (
        <p className="client-table-state client-table-state--error">
          Не удалось загрузить карточку комитета
        </p>
      ) : null}

      {status === 'ready' && committee ? (
        <>
          {/* Вкладки слева, статус комитета и решение — справа в той же строке. */}
          <div className="committee-card__head">
            <div className="client-tabs" role="tablist" aria-label="Разделы карточки комитета">
            {(
              [
                { id: 'card', label: 'Комитет' },
                { id: 'history', label: 'Журнал' },
                { id: 'chats', label: 'Чаты' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`committee-tab-${tab.id}`}
                className={`client-tab${activeTab === tab.id ? ' client-tab--active' : ''}`}
                aria-selected={activeTab === tab.id}
                aria-controls={`committee-panel-${tab.id}`}
                tabIndex={activeTab === tab.id ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
                {tab.id === 'chats' && unreadTotal > 0 ? (
                  <span className="client-tab__count"> ({unreadTotal})</span>
                ) : null}
              </button>
            ))}
            </div>

            {/* Статус комитета и решение — справа от вкладок, в той же строке. */}
            <div className="committee-card__result">
              <span className={`committee-status ${committeeStatusTone(committee.status)}`}>
                {committee.statusLabel}
              </span>
              {committee.decidedAt ? (
                <span className="committee-card__decided">
                  Итог зафиксирован: {formatCommitteeMoment(committee.decidedAt)}
                </span>
              ) : null}
              {/* Решение заполняется, когда проголосовали все участники. */}
              <span className="committee-card__decided">Решение: {solutionText}</span>
            </div>
          </div>

          <div
            className="client-form__fields client-form__fields--main"
            role="tabpanel"
            id="committee-panel-card"
            aria-labelledby="committee-tab-card"
            hidden={activeTab !== 'card'}
          >

            <section className="committee-card__section client-field--span-6">
              <h3 className="committee-card__heading">Данные сделки</h3>
              <dl className="committee-card__snapshot">
                {[
                  ['Сделка', committee.dealTitle],
                  ['Клиент', client?.fullName ?? '—'],
                  ['Телефон', client?.phone ?? '—'],
                  ['E-mail', client?.email ?? '—'],
                  // Ответственный за сделку и инициатор комитета — разные роли.
                  [
                    'Ответственный за сделку',
                    committee.snapshot.deal?.managerFullName ||
                      committee.snapshot.initiator?.fullName ||
                      '—',
                  ],
                  ['Инициатор комитета', committee.initiatorFullName || '—'],
                  [
                    'Создание сделки',
                    committee.snapshot.deal?.createdAt
                      ? formatCommitteeMoment(committee.snapshot.deal.createdAt)
                      : '—',
                  ],
                  ...(client?.address ?? []).map((item) => [item.label, item.value] as const),
                ].map(([label, value]) => (
                  <div className="committee-card__row" key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="committee-card__section client-field--span-6">
              <h3 className="committee-card__heading">Предмет лизинга</h3>
              <dl className="committee-card__snapshot">
                {[
                  ['Марка', committee.snapshot.leaseItem?.markName || '—'],
                  ['Модель', committee.snapshot.leaseItem?.modelName || '—'],
                  [
                    'Год выпуска',
                    committee.snapshot.leaseItem?.year != null
                      ? String(committee.snapshot.leaseItem.year)
                      : '—',
                  ],
                  [
                    'Пробег, км',
                    committee.snapshot.leaseItem?.mileage != null
                      ? String(committee.snapshot.leaseItem.mileage)
                      : '—',
                  ],
                ].map(([label, value]) => (
                  <div className="committee-card__row" key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="committee-card__section client-field--span-6">
              <h3 className="committee-card__heading">Действующий график</h3>
              {scheduleSnapshot ? (
                <>
                  <dl className="committee-card__snapshot">
                    {[
                      ['Номер графика', String(scheduleSnapshot.number)],
                      ['Сформирован', formatCommitteeMoment(scheduleSnapshot.createdAt)],
                      ['Стоимость, BYN', amount(scheduleSnapshot.valueWithVat)],
                      ['Срок, мес', String(scheduleSnapshot.leaseTermMonths)],
                      ['Ставка, %', String(scheduleSnapshot.leaseRatePercent).replace('.', ',')],
                      ['Аванс, BYN', amount(scheduleSnapshot.advanceAmount)],
                    ].map(([label, value]) => (
                      <div className="committee-card__row" key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="committee-card__actions">
                    <button
                      type="button"
                      className="client-button client-button--secondary"
                      onClick={() => void toggleSchedule()}
                    >
                      {schedule ? 'Скрыть график' : 'Показать график'}
                    </button>
                    <a
                      className="deal-schedules__link"
                      href={dealSchedulePdfUrl(committee.dealId, scheduleSnapshot.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Открыть PDF
                    </a>
                    <a
                      className="deal-schedules__link"
                      href={dealSchedulePdfUrl(committee.dealId, scheduleSnapshot.id, true)}
                    >
                      Скачать
                    </a>
                  </div>
                  {schedule?.state === 'loading' ? (
                    <p className="client-table-state">
                      <span className="client-spinner" aria-hidden="true" />
                      Загрузка графика…
                    </p>
                  ) : null}
                  {schedule?.state === 'error' ? (
                    <p className="client-table-state client-table-state--error">
                      Не удалось загрузить график
                    </p>
                  ) : null}
                  {schedule?.details ? <DealSchedulePreview details={schedule.details} /> : null}
                </>
              ) : (
                <p className="client-table-state">Действующий график не зафиксирован</p>
              )}
            </section>

            <section className="committee-card__section client-field--span-6">
              <h3 className="committee-card__heading">Голосование</h3>
              <ul className="committee-card__votes">
                {committee.voters.map((voter) => (
                  <li className="committee-card__vote" key={voter.originalUserId}>
                    <span className="committee-card__vote-name">
                      {voter.fullName}
                      {voter.substituted ? (
                        <span className="committee-card__vote-substitution">
                          {' '}
                          замена: {voter.originalFullName}
                        </span>
                      ) : null}
                    </span>
                    {voter.vote ? (
                      <span className="committee-card__vote-value">
                        {voter.vote.decisionLabel}
                        {voter.vote.conditionsLabels.length > 0
                          ? `: ${voter.vote.conditionsLabels.join(', ')}`
                          : ''}{' '}
                        · {formatCommitteeMoment(voter.vote.updatedAt)}
                      </span>
                    ) : (
                      <span className="committee-card__vote-value committee-card__vote-value--waiting">
                        Не проголосовал
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              {committee.voters.length === 0 ? (
                <p className="client-table-state">Состав голосующих не задан</p>
              ) : null}

              {committee.access.canVote ? (
                <div className="committee-card__voting">
                  {/* Решение и условия делят строку пополам. */}
                  <div
                    className={`committee-card__voting-row${
                      decision === 'approved_with_conditions'
                        ? ' committee-card__voting-row--split'
                        : ''
                    }`}
                  >
                    <fieldset className="committee-card__fieldset">
                      <legend className="committee-card__legend">Ваше решение</legend>
                    <span
                      className={`field-error-tip__control${
                        voteErrors.decision ? ' field-error-tip__control--invalid' : ''
                      }`}
                    >
                      {COMMITTEE_DECISION_OPTIONS.map((option) => (
                        <label className="committee-card__option" key={option.value}>
                          <input
                            type="radio"
                            name="committee-decision"
                            value={option.value}
                            checked={decision === option.value}
                            onChange={() => {
                              setDecision(option.value);
                              setVoteErrors({});
                            }}
                            disabled={voting}
                          />
                          <span>{option.label}</span>
                        </label>
                      ))}
                      <FieldErrorTip message={voteErrors.decision ?? null} />
                    </span>
                  </fieldset>

                  {decision === 'approved_with_conditions' ? (
                    <fieldset className="committee-card__fieldset">
                      <legend className="committee-card__legend">Дополнительные условия</legend>
                      <span
                        className={`field-error-tip__control${
                          voteErrors.conditions ? ' field-error-tip__control--invalid' : ''
                        }`}
                      >
                        {COMMITTEE_CONDITION_OPTIONS.map((option) => (
                          <label className="committee-card__option" key={option.value}>
                            <input
                              type="checkbox"
                              checked={conditions.includes(option.value)}
                              onChange={() => {
                                setConditions((current) =>
                                  current.includes(option.value)
                                    ? current.filter((item) => item !== option.value)
                                    : [...current, option.value],
                                );
                                setVoteErrors({});
                              }}
                              disabled={voting}
                            />
                            <span>{option.label}</span>
                          </label>
                        ))}
                        <FieldErrorTip message={voteErrors.conditions ?? null} />
                      </span>
                    </fieldset>
                  ) : null}
                  </div>

                  {voteError ? (
                    <p className="client-form__error" role="alert">
                      {voteError}
                    </p>
                  ) : null}

                  <div className="committee-card__actions">
                    <button
                      type="button"
                      className="client-button client-button--primary"
                      onClick={() => void handleVote()}
                      disabled={voting}
                    >
                      {voting ? 'Сохранение…' : myVote ? 'Изменить голос' : 'Проголосовать'}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="committee-card__note">
                  {pending
                    ? 'Голосовать могут только участники комитета'
                    : 'Итог принят: голосование закрыто'}
                </p>
              )}
            </section>
          </div>

          <div
            className="client-form__fields client-form__fields--main"
            role="tabpanel"
            id="committee-panel-history"
            aria-labelledby="committee-tab-history"
            hidden={activeTab !== 'history'}
          >
            <section className="committee-card__section client-field--span-6">
              <h3 className="committee-card__heading">Журнал комитета</h3>
              <ul className="committee-card__journal">
                {committee.history.map((entry) => (
                  <li className="committee-card__journal-row" key={entry.id}>
                    <span className="committee-card__journal-text">{entry.description}</span>
                    <span className="committee-card__journal-meta">
                      {entry.userFullName} · {formatCommitteeMoment(entry.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
              {committee.history.length === 0 ? (
                <p className="client-table-state">Записей пока нет</p>
              ) : null}
            </section>
          </div>

          <div
            className="client-form__fields client-form__fields--main"
            role="tabpanel"
            id="committee-panel-chats"
            aria-labelledby="committee-tab-chats"
            hidden={activeTab !== 'chats'}
          >
            {/* Чаты размещены справа налево: общий чат слева, чат участников справа.
                Инициатор комитета видит только общий чат. */}
            <div className="committee-card__chats client-field--span-6">
              {(committee.access.canViewMembersChat
                ? (['general', 'members'] as const)
                : (['general'] as const)
              ).map((chat) => (
                <CommitteeChat
                  key={`${committee.id}-${chat}`}
                  committeeId={committee.id}
                  chat={chat}
                  title={COMMITTEE_CHAT_LABELS[chat]}
                  messages={committee.messages[chat]}
                  unreadIds={committee.unreadMessageIds[chat]}
                  currentUserId={user?.id ?? null}
                  canWrite={
                    chat === 'members'
                      ? committee.access.canWriteMembersChat
                      : committee.access.canWriteGeneralChat
                  }
                  busy={chatBusy === chat}
                  draft={drafts[chat]}
                  onDraftChange={(value) => {
                    setDrafts((current) => ({ ...current, [chat]: value }));
                    setChatError(null);
                  }}
                  onSend={() => void handleSend(chat)}
                  onRead={(unread) => handleChatRead(chat, unread)}
                />
              ))}
            </div>


            {chatError ? (
              <p className="client-form__error client-field--span-6" role="alert">
                {chatError}
              </p>
            ) : null}
          </div>
        </>
      ) : null}
    </dialog>
  );
}





