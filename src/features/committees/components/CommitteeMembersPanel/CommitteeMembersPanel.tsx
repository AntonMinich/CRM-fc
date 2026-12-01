/**
 * Справочник «Комитет»: участники голосования, замены участников и журнал.
 *
 * Участник добавляется из списка пользователей системы. Для участника можно
 * задать замену: во время её срока вместо него голосует замещающий, после
 * окончания срока замена перестаёт действовать. Все действия попадают в
 * журнал: добавление и удаление участников, замены, их отмена и автоматическое
 * завершение по окончании срока.
 */

import { useCallback, useEffect, useState } from 'react';

import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import { fetchResponsibleUsers } from '../../../clients/api/clientsApi';
import type { ResponsibleUser } from '../../../clients/types';
import {
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
} from '../../../interactions/utils/interactionDisplay';
import {
  CommitteeApiError,
  createCommitteeMember,
  createCommitteeSubstitution,
  deleteCommitteeMember,
  deleteCommitteeSubstitution,
  fetchCommitteeLog,
  fetchCommitteeMembers,
  updateCommitteeSubstitution,
} from '../../api/committeesApi';
import type { CommitteeLogEntry, CommitteeMember, CommitteeSubstitution } from '../../types';
import {
  formatCommitteeMoment,
  formatCommitteePeriod,
  validateCommitteePeriod,
} from '../../utils/committeeDisplay';
// Вкладки оформлены общим стилем карточек (как в карточке сделки).
import '../../../clients/components/ClientForm/ClientForm.css';
import './CommitteeMembersPanel.css';

type Status = 'loading' | 'ready' | 'error';

/** Открытая форма замены: участник, правка существующей записи и поля формы. */
interface SubstitutionForm {
  memberId: string;
  /** Идентификатор правящейся замены; null — создаётся новая. */
  substitutionId: string | null;
  substituteUserId: string;
  from: string;
  to: string;
}

/** Состояние замены для подписи в списке. */
function substitutionState(substitution: CommitteeSubstitution): string {
  if (substitution.isActive) return 'действует';
  if (substitution.isPlanned) return 'запланирована';
  return 'завершена';
}

export function CommitteeMembersPanel() {
  const [tab, setTab] = useState<'members' | 'log'>('members');
  const [members, setMembers] = useState<CommitteeMember[]>([]);
  const [substitutions, setSubstitutions] = useState<CommitteeSubstitution[]>([]);
  const [users, setUsers] = useState<ResponsibleUser[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [selectedUserId, setSelectedUserId] = useState('');
  /** Открытая форма замены; null — форма закрыта. */
  const [form, setForm] = useState<SubstitutionForm | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Журнал справочника: загружается при открытии вкладки и после действий. */
  const [log, setLog] = useState<CommitteeLogEntry[]>([]);
  const [logStatus, setLogStatus] = useState<Status>('loading');

  const loadLog = useCallback(async (signal?: AbortSignal) => {
    setLogStatus('loading');
    try {
      const items = await fetchCommitteeLog(signal);
      if (signal?.aborted) return;
      setLog(items);
      setLogStatus('ready');
    } catch {
      if (signal?.aborted) return;
      setLog([]);
      setLogStatus('error');
    }
  }, []);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setStatus('loading');
      try {
        const data = await fetchCommitteeMembers(signal);
        if (signal?.aborted) return;
        setMembers(data.members);
        setSubstitutions(data.substitutions);
        setStatus('ready');
        // Журнал перечитывается вместе с составом: в нём появились записи.
        await loadLog(signal);
      } catch {
        if (signal?.aborted) return;
        setMembers([]);
        setSubstitutions([]);
        setStatus('error');
      }
    },
    [loadLog],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    // Список пользователей системы: участником и заменяющим может быть любой.
    void fetchResponsibleUsers(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setUsers(list);
      })
      .catch(() => {
        if (!controller.signal.aborted) setUsers([]);
      });
    return () => controller.abort();
  }, [load]);

  /** Общая обёртка: выполнить действие, перечитать данные и показать ошибку. */
  const run = async (action: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await load();
    } catch (caught) {
      const fieldMessage =
        caught instanceof CommitteeApiError
          ? (caught.fieldErrors?.user_id ??
            caught.fieldErrors?.substitute_user_id ??
            caught.fieldErrors?.starts_at ??
            caught.fieldErrors?.ends_at ??
            caught.fieldErrors?.replaced_user_id ??
            null)
          : null;
      setError(fieldMessage ?? fallback);
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = () => {
    if (selectedUserId === '') return;
    void run(async () => {
      await createCommitteeMember({ userId: selectedUserId, startsAt: null, endsAt: null });
      setSelectedUserId('');
    }, 'Не удалось добавить участника. Попробуйте ещё раз');
  };

  const handleDelete = (id: string) => {
    void run(() => deleteCommitteeMember(id), 'Не удалось удалить участника');
  };

  /** Открытие формы замены: новая или правка существующей. */
  const openForm = (member: CommitteeMember, substitution: CommitteeSubstitution | null) => {
    setFormErrors({});
    setError(null);
    setForm({
      memberId: member.id,
      substitutionId: substitution?.id ?? null,
      substituteUserId: substitution?.substituteUserId ?? '',
      from: toDateTimeLocalValue(substitution?.startsAt ?? null),
      to: toDateTimeLocalValue(substitution?.endsAt ?? null),
    });
  };

  const changeForm = (patch: Partial<SubstitutionForm>) => {
    setForm((current) => (current ? { ...current, ...patch } : current));
    setFormErrors({});
  };

  const handleSaveSubstitution = () => {
    if (!form) return;
    const nextErrors: Record<string, string> = {};
    if (form.substituteUserId === '') {
      nextErrors.substitute_user_id = 'Выберите заменяющего пользователя';
    }
    const periodError = validateCommitteePeriod(form.from, form.to);
    if (periodError) nextErrors.ends_at = periodError;
    setFormErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const input = {
      substituteUserId: form.substituteUserId,
      startsAt: fromDateTimeLocalValue(form.from),
      endsAt: fromDateTimeLocalValue(form.to),
    };
    const member = members.find((item) => item.id === form.memberId);
    const substitutionId = form.substitutionId;
    void run(async () => {
      if (substitutionId) {
        await updateCommitteeSubstitution(substitutionId, input);
      } else {
        await createCommitteeSubstitution({
          replacedUserId: member?.userId ?? '',
          ...input,
        });
      }
      setForm(null);
    }, 'Не удалось сохранить замену. Попробуйте ещё раз');
  };

  const handleCancelSubstitution = (id: string) => {
    void run(() => deleteCommitteeSubstitution(id), 'Не удалось отменить замену');
  };

  /** Добавленные участники в выпадающем списке не показываются: после удаления
      пользователь возвращается в список. */
  const availableUsers = users.filter(
    (user) => !members.some((member) => member.userId === user.id),
  );
  const selectedAvailable = availableUsers.some((user) => user.id === selectedUserId)
    ? selectedUserId
    : '';
  /** Заменяющего выбирают из свободных пользователей: кто ещё не в составе.
      Уже сохранённый заменяющий остаётся в списке при правке замены. */
  const substituteCandidates = users.filter(
    (user) =>
      user.id === form?.substituteUserId ||
      !members.some((member) => member.userId === user.id),
  );

  return (
    <div className="committee-members">
      <div className="client-tabs" role="tablist" aria-label="Разделы справочника «Комитет»">
        {(
          [
            { id: 'members', label: 'Участники' },
            { id: 'log', label: 'Журнал' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`committee-members-tab-${item.id}`}
            className={`client-tab${tab === item.id ? ' client-tab--active' : ''}`}
            aria-selected={tab === item.id}
            aria-controls={`committee-members-panel-${item.id}`}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => {
              setTab(item.id);
              if (item.id === 'log') void loadLog();
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'members' ? (
        <div
          className="committee-members__panel"
          role="tabpanel"
          id="committee-members-panel-members"
          aria-labelledby="committee-members-tab-members"
        >
          <div className="committee-members__add">
            <select
              className="dictionaries__input committee-members__select"
              value={selectedAvailable}
              onChange={(event) => setSelectedUserId(event.target.value)}
              aria-label="Пользователь для добавления в комитет"
              disabled={busy || availableUsers.length === 0}
            >
              <option value="">
                {availableUsers.length === 0
                  ? 'Все пользователи добавлены'
                  : 'Выберите пользователя'}
              </option>
              {availableUsers.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.fullName}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="dictionaries__button dictionaries__button--ghost"
              onClick={handleAdd}
              disabled={busy || selectedAvailable === ''}
            >
              Добавить
            </button>
          </div>

          {error ? (
            <p className="dictionaries__error" role="alert">
              {error}
            </p>
          ) : null}

          {status === 'loading' ? <p className="dictionaries__state">Загрузка…</p> : null}
          {status === 'error' ? (
            <p className="dictionaries__state">Не удалось загрузить участников комитета</p>
          ) : null}
          {status === 'ready' && members.length === 0 ? (
            <p className="dictionaries__state">Участники пока не добавлены</p>
          ) : null}

          <ul className="committee-members__list">
            {members.map((member) => {
              const memberSubstitutions = substitutions.filter(
                (item) => item.replacedUserId === member.userId,
              );
              return (
                <li key={member.id} className="committee-members__row">
                  <span className="committee-members__name">{member.fullName}</span>
                  <button
                    type="button"
                    className="dictionaries__button dictionaries__button--ghost"
                    onClick={() => openForm(member, null)}
                    disabled={busy}
                  >
                    Замена
                  </button>
                  <button
                    type="button"
                    className="dictionaries__button dictionaries__button--ghost"
                    onClick={() => handleDelete(member.id)}
                    disabled={busy}
                  >
                    Удалить
                  </button>

                  {memberSubstitutions.length > 0 ? (
                    <ul className="committee-members__substitutions">
                      {memberSubstitutions.map((substitution) => (
                        <li key={substitution.id} className="committee-members__substitution">
                          <span className="committee-members__substitution-text">
                            Замена: {substitution.substituteFullName},{' '}
                            {formatCommitteePeriod(substitution.startsAt, substitution.endsAt)} —{' '}
                            {substitutionState(substitution)}
                          </span>
                          <button
                            type="button"
                            className="dictionaries__button dictionaries__button--ghost"
                            onClick={() => openForm(member, substitution)}
                            disabled={busy}
                          >
                            Изменить
                          </button>
                          <button
                            type="button"
                            className="dictionaries__button dictionaries__button--ghost"
                            onClick={() => handleCancelSubstitution(substitution.id)}
                            disabled={busy}
                          >
                            Отменить
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {form?.memberId === member.id ? (
                    <div className="committee-members__form">
                      <p className="committee-members__form-title">Заменяем: {member.fullName}</p>
                      <span
                        className={`field-error-tip__control field-error-tip__control--select${
                          formErrors.substitute_user_id ? ' field-error-tip__control--invalid' : ''
                        }`}
                      >
                        <select
                          className="dictionaries__input"
                          value={form.substituteUserId}
                          onChange={(event) => changeForm({ substituteUserId: event.target.value })}
                          aria-label={`Заменяющий пользователь: ${member.fullName}`}
                          disabled={busy}
                        >
                          <option value="">Выберите заменяющего</option>
                          {substituteCandidates.map((user) => (
                            <option key={user.id} value={user.id}>
                              {user.fullName}
                            </option>
                          ))}
                        </select>
                        <FieldErrorTip message={formErrors.substitute_user_id ?? null} />
                      </span>
                      <span
                        className={`field-error-tip__control field-error-tip__control--date${
                          formErrors.ends_at ? ' field-error-tip__control--invalid' : ''
                        }`}
                      >
                        <label className="committee-members__field">
                          <span className="committee-members__label">С</span>
                          <input
                            type="datetime-local"
                            className="dictionaries__input"
                            value={form.from}
                            onChange={(event) => changeForm({ from: event.target.value })}
                            aria-label={`Срок замены с: ${member.fullName}`}
                            disabled={busy}
                          />
                        </label>
                        <label className="committee-members__field">
                          <span className="committee-members__label">По</span>
                          <input
                            type="datetime-local"
                            className="dictionaries__input"
                            value={form.to}
                            onChange={(event) => changeForm({ to: event.target.value })}
                            aria-label={`Срок замены по: ${member.fullName}`}
                            disabled={busy}
                          />
                        </label>
                        <FieldErrorTip message={formErrors.ends_at ?? null} />
                      </span>
                      <div className="committee-members__form-actions">
                        <button
                          type="button"
                          className="dictionaries__button"
                          onClick={handleSaveSubstitution}
                          disabled={busy}
                        >
                          Сохранить
                        </button>
                        <button
                          type="button"
                          className="dictionaries__button dictionaries__button--ghost"
                          onClick={() => setForm(null)}
                          disabled={busy}
                        >
                          Отмена
                        </button>
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div
          className="committee-members__panel"
          role="tabpanel"
          id="committee-members-panel-log"
          aria-labelledby="committee-members-tab-log"
        >
          {logStatus === 'loading' ? <p className="dictionaries__state">Загрузка…</p> : null}
          {logStatus === 'error' ? (
            <p className="dictionaries__state">Не удалось загрузить журнал</p>
          ) : null}
          {logStatus === 'ready' && log.length === 0 ? (
            <p className="dictionaries__state">Записей пока нет</p>
          ) : null}
          <ul className="committee-members__log">
            {log.map((entry) => (
              <li className="committee-members__log-row" key={entry.id}>
                <span className="committee-members__log-text">{entry.description}</span>
                <span className="committee-members__log-meta">
                  {entry.userFullName} · {formatCommitteeMoment(entry.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

