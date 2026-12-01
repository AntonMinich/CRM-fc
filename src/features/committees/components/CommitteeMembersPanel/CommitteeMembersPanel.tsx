/**
 * Блок «Комитет» раздела «Справочники»: список участников голосования.
 *
 * Для каждого участника задаётся необязательный период участия: пустые границы
 * не ограничивают. Участник входит в голосование, только если время создания
 * комитета попадает в его период; состав фиксируется в записи комитета.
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
  deleteCommitteeMember,
  fetchCommitteeMembers,
  updateCommitteeMember,
} from '../../api/committeesApi';
import type { CommitteeMember } from '../../types';
import { validateCommitteePeriod } from '../../utils/committeeDisplay';
import './CommitteeMembersPanel.css';

type Status = 'loading' | 'ready' | 'error';

/** Черновик периода участника: значения полей `datetime-local`. */
interface PeriodDraft {
  from: string;
  to: string;
}

function draftOf(member: CommitteeMember): PeriodDraft {
  return {
    from: toDateTimeLocalValue(member.startsAt),
    to: toDateTimeLocalValue(member.endsAt),
  };
}

export function CommitteeMembersPanel() {
  const [members, setMembers] = useState<CommitteeMember[]>([]);
  const [users, setUsers] = useState<ResponsibleUser[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [selectedUserId, setSelectedUserId] = useState('');
  /** Периоды в полях: правки не сохраняются до нажатия кнопки. */
  const [drafts, setDrafts] = useState<Record<string, PeriodDraft>>({});
  /** Ошибка периода по идентификатору участника. */
  const [periodErrors, setPeriodErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    setStatus('loading');
    try {
      const list = await fetchCommitteeMembers(signal);
      if (signal?.aborted) return;
      setMembers(list);
      setDrafts(Object.fromEntries(list.map((member) => [member.id, draftOf(member)])));
      setPeriodErrors({});
      setStatus('ready');
    } catch {
      if (signal?.aborted) return;
      setMembers([]);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    // Список пользователей системы: участником может быть любой пользователь.
    void fetchResponsibleUsers(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setUsers(list);
      })
      .catch(() => {
        if (!controller.signal.aborted) setUsers([]);
      });
    return () => controller.abort();
  }, [load]);

  /** Общая обёртка: выполнить действие, перечитать список и показать ошибку. */
  const run = async (action: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await load();
    } catch (caught) {
      const fieldMessage =
        caught instanceof CommitteeApiError
          ? (caught.fieldErrors?.user_id ?? caught.fieldErrors?.ends_at ?? null)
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

  const handleSavePeriod = (member: CommitteeMember) => {
    const draft = drafts[member.id] ?? draftOf(member);
    const message = validateCommitteePeriod(draft.from, draft.to);
    setPeriodErrors((previous) => ({ ...previous, [member.id]: message ?? '' }));
    if (message) return;
    void run(
      () =>
        updateCommitteeMember(member.id, {
          startsAt: fromDateTimeLocalValue(draft.from),
          endsAt: fromDateTimeLocalValue(draft.to),
        }),
      'Не удалось сохранить период участия',
    );
  };

  const changeDraft = (member: CommitteeMember, field: keyof PeriodDraft, value: string) => {
    setDrafts((previous) => ({
      ...previous,
      [member.id]: { ...(previous[member.id] ?? draftOf(member)), [field]: value },
    }));
    setPeriodErrors((previous) => ({ ...previous, [member.id]: '' }));
  };

  const isDirty = (member: CommitteeMember) => {
    const draft = drafts[member.id];
    if (!draft) return false;
    const saved = draftOf(member);
    return draft.from !== saved.from || draft.to !== saved.to;
  };

  /** Добавленные участники в выпадающем списке не показываются: после удаления
      пользователь возвращается в список. */
  const availableUsers = users.filter(
    (user) => !members.some((member) => member.userId === user.id),
  );
  const selectedAvailable = availableUsers.some((user) => user.id === selectedUserId)
    ? selectedUserId
    : '';

  return (
    <div className="committee-members">
      <div className="committee-members__add">
        <select
          className="dictionaries__input committee-members__select"
          value={selectedAvailable}
          onChange={(event) => setSelectedUserId(event.target.value)}
          aria-label="Пользователь для добавления в комитет"
          disabled={busy || availableUsers.length === 0}
        >
          <option value="">
            {availableUsers.length === 0 ? 'Все пользователи добавлены' : 'Выберите пользователя'}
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
          const draft = drafts[member.id] ?? draftOf(member);
          const periodError = periodErrors[member.id];
          return (
            <li key={member.id} className="committee-members__row">
              <span className="committee-members__name">{member.fullName}</span>
              <span className="committee-members__period">
                <span
                  className={`field-error-tip__control field-error-tip__control--date${
                    periodError ? ' field-error-tip__control--invalid' : ''
                  }`}
                >
                  <label className="committee-members__field">
                    <span className="committee-members__label">С</span>
                    <input
                      type="datetime-local"
                      className="dictionaries__input"
                      value={draft.from}
                      onChange={(event) => changeDraft(member, 'from', event.target.value)}
                      aria-label={`Период участия с: ${member.fullName}`}
                      aria-invalid={Boolean(periodError)}
                      disabled={busy}
                    />
                  </label>
                  <label className="committee-members__field">
                    <span className="committee-members__label">По</span>
                    <input
                      type="datetime-local"
                      className="dictionaries__input"
                      value={draft.to}
                      onChange={(event) => changeDraft(member, 'to', event.target.value)}
                      aria-label={`Период участия по: ${member.fullName}`}
                      aria-invalid={Boolean(periodError)}
                      disabled={busy}
                    />
                  </label>
                  <FieldErrorTip message={periodError || null} />
                </span>
              </span>
              <button
                type="button"
                className="dictionaries__button"
                onClick={() => handleSavePeriod(member)}
                disabled={busy || !isDirty(member)}
              >
                Сохранить
              </button>
              <button
                type="button"
                className="dictionaries__button dictionaries__button--ghost"
                onClick={() => handleDelete(member.id)}
                disabled={busy}
              >
                Удалить
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

