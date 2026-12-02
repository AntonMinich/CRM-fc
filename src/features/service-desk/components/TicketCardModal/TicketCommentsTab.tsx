/**
 * Вкладка «Комментарии» карточки заявки: список, добавление и правка своих
 * комментариев. В заявку с итоговым статусом новые комментарии не добавляются,
 * правка недоступна — комментарии только читаются.
 */

import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '../../../auth/AuthContext';
import { fetchResponsibleUsers } from '../../../clients/api/clientsApi';
import type { ResponsibleUser } from '../../../clients/types';
import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import {
  ServiceDeskApiError,
  attachmentUrl,
  createServiceDeskComment,
  fetchServiceDeskComments,
  updateServiceDeskComment,
} from '../../api/serviceDeskApi';
import type { ServiceDeskTicket, ServiceDeskUploadFile } from '../../types';
import { AttachmentsField, formatFileSize } from '../AttachmentsField/AttachmentsField';

interface TicketCommentsTabProps {
  ticket: ServiceDeskTicket;
  onChanged: () => void;
}

type Status = 'loading' | 'ready' | 'error';

export function TicketCommentsTab({ ticket, onChanged }: TicketCommentsTabProps) {
  const { user } = useAuth();
  const [items, setItems] = useState<Awaited<ReturnType<typeof fetchServiceDeskComments>>>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [users, setUsers] = useState<ResponsibleUser[]>([]);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<ServiceDeskUploadFile[]>([]);
  const [mentions, setMentions] = useState<ResponsibleUser[]>([]);
  const [mentionToAdd, setMentionToAdd] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  /** Заявка в итоговом статусе: комментарии только читаются. */
  const isFinal = ticket.statusGroup === 'final';

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    void fetchServiceDeskComments(ticket.id, controller.signal)
      .then((list) => {
        if (controller.signal.aborted) return;
        setItems(list);
        setStatus('ready');
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setItems([]);
        setStatus('error');
      });
    return () => controller.abort();
  }, [ticket.id, reloadToken]);

  // Список пользователей нужен для упоминаний через «@».
  useEffect(() => {
    const controller = new AbortController();
    void fetchResponsibleUsers(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setUsers(list);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const submit = () => {
    if (text.trim() === '') {
      setError('Введите текст комментария');
      return;
    }
    setBusy(true);
    setError(null);
    void createServiceDeskComment(ticket.id, {
      text: text.trim(),
      attachments: files,
      mentionUserIds: mentions.map((mention) => mention.id),
    })
      .then(() => {
        setText('');
        setFiles([]);
        setMentions([]);
        setMentionToAdd('');
        reload();
        onChanged();
      })
      .catch((caught) => {
        setError(
          caught instanceof ServiceDeskApiError
            ? (caught.fieldErrors?.text ?? caught.message)
            : 'Не удалось добавить комментарий',
        );
      })
      .finally(() => setBusy(false));
  };

  const saveEdit = (commentId: string) => {
    if (editingText.trim() === '') return;
    setBusy(true);
    setError(null);
    void updateServiceDeskComment(commentId, editingText.trim())
      .then(() => {
        setEditingId(null);
        setEditingText('');
        reload();
        onChanged();
      })
      .catch(() => setError('Не удалось изменить комментарий'))
      .finally(() => setBusy(false));
  };

  /** Добавление упоминания: пользователь подставляется в текст как «@ФИО». */
  const addMention = () => {
    const found = users.find((item) => item.id === mentionToAdd);
    if (!found) return;
    setMentions((previous) =>
      previous.some((item) => item.id === found.id) ? previous : [...previous, found],
    );
    setText((previous) => `${previous}${previous === '' ? '' : ' '}@${found.fullName} `);
    setMentionToAdd('');
  };

  return (
    <div className="sd-ticket__block">
      {status === 'loading' ? <p className="client-table-state">Загрузка…</p> : null}
      {status === 'error' ? (
        <p className="client-table-state">Не удалось загрузить комментарии</p>
      ) : null}
      {status === 'ready' && items.length === 0 ? (
        <p className="sd-ticket__empty">Комментариев пока нет</p>
      ) : null}

      {items.map((comment) => (
        <article className="sd-ticket__comment" key={comment.id}>
          <div className="sd-ticket__comment-head">
            <span className="sd-ticket__comment-author">{comment.authorFullName}</span>
            <span>{formatDateTime(comment.createdAt)}</span>
            {comment.edited ? <span>изменено</span> : null}
          </div>

          {editingId === comment.id ? (
            <>
              <textarea
                className="client-field__input client-field__textarea"
                value={editingText}
                onChange={(event) => setEditingText(event.target.value)}
                rows={3}
                aria-label="Текст комментария"
                disabled={busy}
              />
              <div className="sd-ticket__actions">
                <button
                  type="button"
                  className="client-button client-button--primary"
                  onClick={() => saveEdit(comment.id)}
                  disabled={busy}
                >
                  Сохранить
                </button>
                <button
                  type="button"
                  className="client-button client-button--secondary"
                  onClick={() => setEditingId(null)}
                  disabled={busy}
                >
                  Отмена
                </button>
              </div>
            </>
          ) : (
            <p className="sd-ticket__comment-text">{comment.text}</p>
          )}

          {comment.mentions.length > 0 ? (
            <p className="sd-ticket__empty">
              Упоминания:{' '}
              {comment.mentions.map((mention, index) => (
                <span className="sd-ticket__mention" key={mention.userId}>
                  {index > 0 ? ', ' : ''}@{mention.fullName}
                </span>
              ))}
            </p>
          ) : null}

          {comment.attachments.length > 0 ? (
            <ul className="sd-ticket__files">
              {comment.attachments.map((file) => (
                <li className="sd-ticket__file" key={file.id}>
                  <a href={attachmentUrl(file.id)} target="_blank" rel="noreferrer">
                    {file.fileName}
                  </a>
                  <span>{formatFileSize(file.size)}</span>
                </li>
              ))}
            </ul>
          ) : null}

          {!isFinal && comment.authorUserId === user?.id && editingId !== comment.id ? (
            <div className="sd-ticket__actions">
              <button
                type="button"
                className="client-button client-button--secondary"
                onClick={() => {
                  setEditingId(comment.id);
                  setEditingText(comment.text);
                }}
                disabled={busy}
              >
                Изменить
              </button>
            </div>
          ) : null}
        </article>
      ))}

      {isFinal ? (
        <p className="sd-ticket__empty">Заявка в итоговом статусе: комментарии только читаются</p>
      ) : (
        <div className="sd-ticket__block">
          <h3 className="sd-ticket__block-title">Новый комментарий</h3>
          <textarea
            className="client-field__input client-field__textarea"
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={4}
            placeholder="Текст комментария; упоминание — через «@»"
            aria-label="Новый комментарий"
            disabled={busy}
          />

          <div className="sd-ticket__observers">
            <select
              className="dictionaries__input sd-settings__select"
              value={mentionToAdd}
              onChange={(event) => setMentionToAdd(event.target.value)}
              aria-label="Упомянуть пользователя"
              disabled={busy}
            >
              <option value="">Упомянуть пользователя</option>
              {users.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.fullName}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="client-button client-button--secondary"
              onClick={addMention}
              disabled={busy || mentionToAdd === ''}
            >
              Вставить «@»
            </button>
            {mentions.map((mention) => (
              <span className="sd-ticket__observer" key={mention.id}>
                @{mention.fullName}
                <button
                  type="button"
                  aria-label={`Убрать упоминание: ${mention.fullName}`}
                  onClick={() =>
                    setMentions((previous) => previous.filter((item) => item.id !== mention.id))
                  }
                >
                  ×
                </button>
              </span>
            ))}
          </div>

          <AttachmentsField
            files={files}
            onChange={setFiles}
            disabled={busy}
            label="Вложения комментария"
          />

          {error ? (
            <p className="dictionaries__error" role="alert">
              {error}
            </p>
          ) : null}

          <div className="sd-ticket__actions">
            <button
              type="button"
              className="client-button client-button--primary"
              onClick={submit}
              disabled={busy}
            >
              {busy ? 'Отправка…' : 'Добавить комментарий'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
