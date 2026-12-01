/**
 * Чат карточки комитета: переписка и поле отправки.
 *
 * Прочитанными отмечаются только сообщения, попавшие в зону отображения: при
 * открытии чата и при прокрутке список сообщает об этом серверу, поэтому
 * непоказанные сообщения остаются непрочитанными. Отправка сообщения и открытие
 * чата прокручивают переписку к последнему сообщению.
 */

import { useCallback, useEffect, useRef } from 'react';

import { markCommitteeMessagesRead } from '../../api/committeesApi';
import type { CommitteeChat as CommitteeChatName, CommitteeMessage } from '../../types';
import { formatCommitteeMoment } from '../../utils/committeeDisplay';
import './CommitteeCardModal.css';

/** Зазор, при котором прокрутка считается «внизу»: новое сообщение видно. */
const BOTTOM_GAP_PX = 40;

interface CommitteeChatProps {
  committeeId: string;
  chat: CommitteeChatName;
  title: string;
  messages: CommitteeMessage[];
  /** Текущий пользователь: его сообщения показываются справа. */
  currentUserId: string | null;
  canWrite: boolean;
  busy: boolean;
  draft: string;
  onDraftChange: (value: string) => void;
  onSend: () => void;
  /** Показанные сообщения отмечены прочитанными: новое число непрочитанных. */
  onRead: (unread: number) => void;
}

export function CommitteeChat({
  committeeId,
  chat,
  title,
  messages,
  currentUserId,
  canWrite,
  busy,
  draft,
  onDraftChange,
  onSend,
  onRead,
}: CommitteeChatProps) {
  const listRef = useRef<HTMLUListElement | null>(null);
  /** Отправленные отметки: те же сообщения повторно не отправляются. */
  const markedRef = useRef<Set<string>>(new Set());
  /** Прокрутка была внизу до появления нового сообщения. */
  const atBottomRef = useRef(true);

  /** Отмечает прочитанными сообщения, попавшие в зону отображения списка. */
  const markVisible = useCallback(async () => {
    const list = listRef.current;
    if (!list) return;
    const listRect = list.getBoundingClientRect();
    const ids: string[] = [];
    for (const element of list.querySelectorAll<HTMLElement>('[data-message-id]')) {
      const rect = element.getBoundingClientRect();
      // Сообщение видно, если его рамка пересекает рамку списка.
      if (rect.bottom <= listRect.top || rect.top >= listRect.bottom) continue;
      const id = element.dataset.messageId ?? '';
      if (id !== '' && !markedRef.current.has(id)) ids.push(id);
    }
    if (ids.length === 0) return;
    for (const id of ids) markedRef.current.add(id);
    try {
      onRead(await markCommitteeMessagesRead(committeeId, chat, ids));
    } catch {
      // Отметка повторится при следующей прокрутке.
      for (const id of ids) markedRef.current.delete(id);
    }
  }, [chat, committeeId, onRead]);

  // Открытие чата и отправка сообщения показывают последнее сообщение.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const last = messages[messages.length - 1];
    const mine = last !== undefined && last.userId === currentUserId;
    if (mine || atBottomRef.current) list.scrollTop = list.scrollHeight;
    const frame = requestAnimationFrame(() => void markVisible());
    return () => cancelAnimationFrame(frame);
  }, [messages, currentUserId, markVisible]);

  /** Прокрутка: обновляется признак «внизу» и отметки показанных сообщений. */
  const handleScroll = () => {
    const list = listRef.current;
    if (list) {
      atBottomRef.current =
        list.scrollHeight - list.scrollTop - list.clientHeight < BOTTOM_GAP_PX;
    }
    void markVisible();
  };

  return (
    <section className="committee-card__chat">
      <h3 className="committee-card__heading">{title}</h3>
      <ul className="committee-card__messages" ref={listRef} onScroll={handleScroll}>
        {messages.map((message) => (
          <li
            className={`committee-card__message${
              message.userId === currentUserId ? ' committee-card__message--own' : ''
            }`}
            key={message.id}
            data-message-id={message.id}
          >
            <span className="committee-card__message-head">
              {message.authorFullName} · {formatCommitteeMoment(message.createdAt)}
            </span>
            <span className="committee-card__message-text">{message.body}</span>
          </li>
        ))}
      </ul>
      {messages.length === 0 ? <p className="committee-card__note">Сообщений пока нет</p> : null}
      <div className="committee-card__message-form">
        <textarea
          className="client-field__input client-field__textarea client-field__textarea--compact"
          value={draft}
          onChange={(event) => onDraftChange(event.target.value)}
          onKeyDown={(event) => {
            // Enter отправляет сообщение, Shift+Enter переносит строку.
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              onSend();
            }
          }}
          rows={2}
          maxLength={1000}
          placeholder={
            canWrite
              ? 'Сообщение: Enter — отправить, Shift+Enter — новая строка'
              : 'После итога переписка доступна только для чтения'
          }
          aria-label={`Сообщение: ${title}`}
          disabled={!canWrite || busy}
        />
        <button
          type="button"
          className="client-button client-button--secondary"
          onClick={onSend}
          disabled={!canWrite || busy}
        >
          {busy ? 'Отправка…' : 'Отправить'}
        </button>
      </div>
    </section>
  );
}
