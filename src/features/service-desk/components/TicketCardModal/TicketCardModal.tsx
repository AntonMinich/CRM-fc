/**
 * Карточка заявки Service Desk. Руководителям (Минич, Никитин) доступно поле
 * «Тип запроса»; остальным — только просмотр.
 * Чужая заявка по прямой ссылке не открывается — показывается «Нет доступа».
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '../../../auth/AuthContext';
import { fetchResponsibleUsers } from '../../../clients/api/clientsApi';
import type { ResponsibleUser } from '../../../clients/types';
import { SearchSelect } from '../../../crm/components/SearchSelect/SearchSelect';
import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import {
  ServiceDeskApiError,
  addServiceDeskObservers,
  addServiceDeskRequestFiles,
  fetchServiceDeskRequest,
  fetchServiceDeskRequestTypes,
  removeServiceDeskObserver,
  serviceDeskFileUrl,
  updateServiceDeskTicketAssignee,
  updateServiceDeskTicketStatus,
  updateServiceDeskTicketType,
} from '../../api/serviceDeskApi';
import { isServiceDeskManager } from '../../config/access';
import type {
  ServiceDeskRequest,
  ServiceDeskRequestType,
  ServiceDeskUploadFile,
} from '../../types';
import { formatFileSize } from '../AttachmentsField/AttachmentsField';
import { ObserversField } from '../ObserversField/ObserversField';
import '../../../clients/components/ClientForm/ClientForm.css';
import './TicketCardModal.css';

interface TicketCardModalProps {
  /** Идентификатор открытой заявки; null — окно закрыто. */
  requestId: string | null;
  onClose: () => void;
}

type Status = 'loading' | 'ready' | 'error' | 'denied';

/** Файл картинки: открывается на просмотр, остальные скачиваются. */
function isImage(mimeType: string): boolean {
  return mimeType.startsWith('image/');
}

/** Длительность «23 ч 23 мин» из миллисекунд. */
function formatDuration(ms: number): string {
  const totalMinutes = Math.max(0, Math.round(ms / 60000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} д`);
  if (hours > 0) parts.push(`${hours} ч`);
  if (minutes > 0 || parts.length === 0) parts.push(`${minutes} мин`);
  return parts.join(' ');
}

/** Плановый срок «04.12 15:24». */
function formatDeadline(value: string): string {
  const date = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Значение ячейки SLA: остаток/просрочка/пауза и плановый срок справа. */
function slaCell(due: string | null, created: string, slaRunning: boolean) {
  if (!due) return <span className="sd-card__fact-muted">не задан</span>;
  const dueMs = new Date(due).getTime();
  const remaining = dueMs - Date.now();
  const total = dueMs - new Date(created).getTime();
  const overdue = remaining <= 0;
  const soon = !overdue && total > 0 && remaining < total * 0.2;
  // Пауза — когда SLA текущего статуса остановлен («SLA идёт» выключено).
  const paused = !slaRunning;
  const tone = overdue ? 'overdue' : paused ? 'paused' : soon ? 'soon' : 'ok';
  const value = paused
    ? 'пауза'
    : overdue
      ? `просрочено на ${formatDuration(-remaining)}`
      : formatDuration(remaining);
  return (
    <>
      <span className={`sd-card__sla-value sd-card__sla-value--${tone}`}>{value}</span>
      <span className="sd-card__sla-due">до {formatDeadline(due)}</span>
    </>
  );
}

/** Файлы для отправки на сервер: содержимое в base64. */
function readFiles(list: File[]): Promise<ServiceDeskUploadFile[]> {
  return Promise.all(
    list.map(
      (file) =>
        new Promise<ServiceDeskUploadFile>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const result = String(reader.result ?? '');
            const base64 = result.includes(',') ? result.slice(result.indexOf(',') + 1) : result;
            resolve({
              fileName: file.name || 'файл',
              mimeType: file.type || 'application/octet-stream',
              dataBase64: base64,
            });
          };
          reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
          reader.readAsDataURL(file);
        }),
    ),
  );
}

export function TicketCardModal({ requestId, onClose }: TicketCardModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [ticket, setTicket] = useState<ServiceDeskRequest | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [reloadToken, setReloadToken] = useState(0);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  const { user } = useAuth();
  /** Руководитель Service Desk: может задать тип запроса. */
  const isManager = isServiceDeskManager(user?.id);
  const [requestTypes, setRequestTypes] = useState<ServiceDeskRequestType[]>([]);
  const [savingType, setSavingType] = useState(false);
  const [typeError, setTypeError] = useState<string | null>(null);
  /** Активная вкладка карточки: «Общая» или «История». */
  const [activeTab, setActiveTab] = useState<'main' | 'history'>('main');

  /** Правка заявки: инициатор, исполнитель и руководители Service Desk. */
  const canEdit =
    isManager ||
    (user !== null &&
      ticket !== null &&
      (ticket.initiatorUserId === user.id || ticket.assigneeUserId === user.id));

  const [savingAssignee, setSavingAssignee] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const [savingObservers, setSavingObservers] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [statusTarget, setStatusTarget] = useState('');
  const [statusComment, setStatusComment] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  /** Черновик поля «Исполнитель»: применяется по кнопке «Сохранить». */
  const [assigneeDraft, setAssigneeDraft] = useState<ResponsibleUser | null>(null);
  /** Заявка, для которой черновик исполнителя уже заполнен. */
  const assigneeInitRef = useRef<string | null>(null);

  // Типы запроса для поля руководителя: только активные.
  useEffect(() => {
    if (!requestId || !isManager) return;
    const controller = new AbortController();
    void fetchServiceDeskRequestTypes({}, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setRequestTypes(list);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [requestId, isManager]);

  useEffect(() => {
    if (!requestId) return;
    const controller = new AbortController();
    setStatus('loading');
    void fetchServiceDeskRequest(requestId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setTicket(data);
        setStatus('ready');
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setTicket(null);
        setStatus(error instanceof ServiceDeskApiError && error.status === 403 ? 'denied' : 'error');
      });
    return () => controller.abort();
  }, [requestId, reloadToken]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (requestId && !dialog.open) dialog.showModal();
    if (!requestId && dialog.open) dialog.close();
  }, [requestId]);

  // Открытие другой заявки: активная вкладка сбрасывается на «Общая».
  useEffect(() => {
    setActiveTab('main');
  }, [requestId]);

  // Исполнитель: черновик поля. Руководителю для заявки без исполнителя
  // подставляется он сам; значение сохраняется по кнопке «Сохранить».
  useEffect(() => {
    if (!requestId || status !== 'ready' || !ticket) return;
    if (assigneeInitRef.current === requestId) return;
    assigneeInitRef.current = requestId;
    if (ticket.assigneeUserId) {
      setAssigneeDraft({ id: ticket.assigneeUserId, fullName: ticket.assigneeFullName });
    } else if (isManager && user) {
      setAssigneeDraft({ id: user.id, fullName: user.fullName });
    } else {
      setAssigneeDraft(null);
    }
  }, [requestId, status, ticket, isManager, user]);

  /** Варианты поля «Тип запроса»: активные типы и, при необходимости, текущий. */
  const typeOptions = useMemo(() => {
    const active = requestTypes.filter((item) => item.isActive);
    const currentId = ticket?.requestTypeId ?? '';
    if (currentId && !active.some((item) => item.id === currentId)) {
      const current = requestTypes.find((item) => item.id === currentId);
      if (current) return [...active, current];
    }
    return active;
  }, [requestTypes, ticket]);

  /** Смена типа запроса: сохраняется сразу после выбора. */
  const changeType = async (value: string) => {
    if (!requestId) return;
    setSavingType(true);
    setTypeError(null);
    try {
      const updated = await updateServiceDeskTicketType(requestId, value === '' ? null : value);
      setTicket(updated);
    } catch {
      setTypeError('Не удалось сохранить тип запроса');
    } finally {
      setSavingType(false);
    }
  };

  /** Варианты поля «Исполнитель»: поиск по ФИО среди пользователей системы. */
  const loadUserOptions = useCallback(async (search: string, signal?: AbortSignal) => {
    const list = await fetchResponsibleUsers(signal);
    const query = search.trim().toLocaleLowerCase('ru');
    return query === ''
      ? list
      : list.filter((item) => item.fullName.toLocaleLowerCase('ru').includes(query));
  }, []);

  /** Смена исполнителя: сохраняется сразу после выбора. */
  const changeAssignee = async (value: ResponsibleUser | null) => {
    if (!requestId) return;
    setSavingAssignee(true);
    setActionError(null);
    try {
      setTicket(await updateServiceDeskTicketAssignee(requestId, value ? value.id : null));
    } catch {
      setActionError('Не удалось изменить исполнителя');
    } finally {
      setSavingAssignee(false);
    }
  };

  /** Смена статуса: переход разрешён только по «Следующим» статусам. */
  const applyStatus = async (statusId: string, comment: string) => {
    if (!requestId) return;
    setSavingStatus(true);
    setActionError(null);
    try {
      setTicket(await updateServiceDeskTicketStatus(requestId, statusId, comment.trim() || null));
      setStatusTarget('');
      setStatusComment('');
    } catch (caught) {
      setActionError(
        caught instanceof ServiceDeskApiError && caught.status === 422
          ? 'Укажите комментарий'
          : 'Не удалось изменить статус',
      );
    } finally {
      setSavingStatus(false);
    }
  };

  /** Добавление наблюдателя: сохраняется сразу. */
  const addObserver = async (person: ResponsibleUser) => {
    if (!requestId) return;
    setSavingObservers(true);
    setActionError(null);
    try {
      setTicket(await addServiceDeskObservers(requestId, [person.id]));
    } catch {
      setActionError('Не удалось добавить наблюдателя');
    } finally {
      setSavingObservers(false);
    }
  };

  /** Удаление наблюдателя по крестику. */
  const removeObserver = async (observerId: string) => {
    if (!requestId) return;
    setSavingObservers(true);
    setActionError(null);
    try {
      setTicket(await removeServiceDeskObserver(requestId, observerId));
    } catch {
      setActionError('Не удалось убрать наблюдателя');
    } finally {
      setSavingObservers(false);
    }
  };

  /** Добавление вложений к заявке. */
  const uploadFiles = async (list: File[]) => {
    if (!requestId || list.length === 0) return;
    setUploading(true);
    setActionError(null);
    try {
      setTicket(await addServiceDeskRequestFiles(requestId, await readFiles(list)));
    } catch {
      setActionError('Не удалось добавить вложение');
    } finally {
      setUploading(false);
    }
  };

  const statusTargetOption =
    ticket?.nextStatuses.find((item) => item.id === statusTarget) ?? null;

  /** Черновик исполнителя отличается от сохранённого значения. */
  const assigneeDirty = (assigneeDraft?.id ?? null) !== (ticket?.assigneeUserId ?? null);

  return (
    <dialog
      ref={dialogRef}
      className="client-modal sd-card"
      aria-labelledby="sd-card-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <button type="button" className="client-modal__close" aria-label="Закрыть" onClick={onClose}>
        ×
      </button>

      {status === 'loading' ? <p className="client-table-state">Загрузка…</p> : null}
      {status === 'denied' ? <p className="client-table-state">Нет доступа</p> : null}

      {status === 'error' ? (
        <div className="client-table-state client-table-state--error">
          <p className="client-table-state__text">Не удалось загрузить заявку</p>
          <button type="button" className="client-retry" onClick={reload}>
            Повторить
          </button>
        </div>
      ) : null}

      {status === 'ready' && ticket ? (
        <>
          <header className="sd-card__head">
            <span className="sd-card__number">{ticket.numberLabel}</span>
            <h2 className="sd-card__title" id="sd-card-title">
              {ticket.title}
            </h2>
            <span className="sd-card__status">{ticket.statusTitle}</span>
          </header>

          <div className="crm-tabs sd-card__tabs" role="tablist" aria-label="Карточка заявки">
            <button
              type="button"
              role="tab"
              className={`crm-tab${activeTab === 'main' ? ' crm-tab--active' : ''}`}
              aria-selected={activeTab === 'main'}
              onClick={() => setActiveTab('main')}
            >
              Общая
            </button>
            <button
              type="button"
              role="tab"
              className={`crm-tab${activeTab === 'history' ? ' crm-tab--active' : ''}`}
              aria-selected={activeTab === 'history'}
              onClick={() => setActiveTab('history')}
            >
              История
            </button>
          </div>

          {activeTab === 'main' ? (
            <div className="sd-card__body">
              <div className="sd-card__main">
              <dl className="sd-card__facts">
                <div className="sd-card__fact">
                  <dt>Направление</dt>
                  <dd>{ticket.directionTitle}</dd>
                </div>
                <div className="sd-card__fact">
                  <dt>Инициатор</dt>
                  <dd>{ticket.initiatorFullName}</dd>
                </div>
                <div className="sd-card__fact">
                  <dt>Дата создания</dt>
                  <dd>{formatDateTime(ticket.createdAt)}</dd>
                </div>
                <div className="sd-card__fact sd-card__fact--half">
                  <dt>Реакция</dt>
                  <dd>
                    {slaCell(ticket.reactionDueAt, ticket.createdAt, ticket.statusSlaRunning)}
                  </dd>
                </div>
                <div className="sd-card__fact sd-card__fact--last">
                  <dt>Решение</dt>
                  <dd>
                    {slaCell(ticket.resolutionDueAt, ticket.createdAt, ticket.statusSlaRunning)}
                  </dd>
                </div>
              </dl>

              <div className="sd-card__row">
                <label className="client-field sd-card__type" htmlFor="sd-card-type">
                  <span className="client-field__label">Тип запроса</span>
                  {isManager ? (
                    <select
                      id="sd-card-type"
                      className="client-field__input"
                      value={ticket.requestTypeId ?? ''}
                      onChange={(event) => void changeType(event.target.value)}
                      disabled={savingType}
                    >
                      <option value="">Не выбран</option>
                      {typeOptions.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.title}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="sd-card__type-value">{ticket.requestTypeTitle || 'не задан'}</span>
                  )}
                </label>

                <div className="client-field sd-card__assignee">
                  <span className="client-field__label">Исполнитель</span>
                  {isManager ? (
                    <>
                      <span className="sd-card__assignee-field">
                        <SearchSelect<ResponsibleUser>
                          id="sd-card-assignee"
                          value={assigneeDraft}
                          placeholder="Не назначен"
                          ariaLabel="Исполнитель"
                          getKey={(item) => item.id}
                          getLabel={(item) => item.fullName}
                          loadOptions={loadUserOptions}
                          disabled={savingAssignee}
                          onSelect={setAssigneeDraft}
                        />
                        {assigneeDraft ? (
                          <button
                            type="button"
                            className="sd-card__assignee-clear"
                            aria-label="Снять исполнителя"
                            title="Снять исполнителя"
                            onClick={() => setAssigneeDraft(null)}
                            disabled={savingAssignee}
                          >
                            ×
                          </button>
                        ) : null}
                      </span>
                      <button
                        type="button"
                        className="client-button client-button--primary sd-card__assignee-save"
                        onClick={() => void changeAssignee(assigneeDraft)}
                        disabled={savingAssignee || !assigneeDirty}
                      >
                        {savingAssignee ? 'Сохранение…' : 'Сохранить'}
                      </button>
                    </>
                  ) : (
                    <span className="sd-card__type-value">
                      {ticket.assigneeFullName || 'не назначен'}
                    </span>
                  )}
                </div>
              </div>

              {typeError ? (
                <p className="client-form__error" role="alert">
                  {typeError}
                </p>
              ) : null}

              <div className="client-field sd-card__observers">
                <span className="client-field__label">Наблюдатели</span>
                {canEdit ? (
                  <ObserversField
                    observers={ticket.observers}
                    disabled={savingObservers}
                    onAdd={(item) => void addObserver(item)}
                    onRemove={(userId) => void removeObserver(userId)}
                  />
                ) : (
                  <span className="sd-card__type-value">
                    {ticket.observers.length > 0
                      ? ticket.observers.map((item) => item.fullName).join(', ')
                      : 'нет'}
                  </span>
                )}
              </div>

              {actionError ? (
                <p className="client-form__error" role="alert">
                  {actionError}
                </p>
              ) : null}

          <section className="sd-card__description">
            <h3 className="sd-card__description-title">Описание</h3>
            <p
              className={`sd-card__description-text${
                ticket.description.trim() === '' ? ' sd-card__description-text--empty' : ''
              }`}
            >
              {ticket.description.trim() === '' ? 'Описание не указано' : ticket.description}
            </p>
          </section>

          <section className="sd-card__block">
            <h3 className="sd-card__block-title">Вложения</h3>
            {ticket.files.length === 0 ? (
              <p className="sd-card__empty">Вложений нет</p>
            ) : (
              <ul className="sd-card__files">
                {ticket.files.map((file) => (
                  <li className="sd-card__file" key={file.id}>
                    <a
                      href={serviceDeskFileUrl(file.id, !isImage(file.mimeType))}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {file.fileName}
                    </a>
                    <span className="sd-card__file-size">{formatFileSize(file.size)}</span>
                  </li>
                ))}
              </ul>
            )}
            {canEdit ? (
              <div className="sd-card__file-add">
                <button
                  type="button"
                  className="client-button client-button--secondary"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                >
                  {uploading ? 'Загрузка…' : 'Добавить файл'}
                </button>
                <input
                  ref={fileInputRef}
                  className="sd-files__input"
                  type="file"
                  multiple
                  aria-label="Добавить файл"
                  onChange={(event) => {
                    const list = Array.from(event.target.files ?? []);
                    event.target.value = '';
                    if (list.length > 0) void uploadFiles(list);
                  }}
                />
              </div>
            ) : null}
          </section>
              </div>

              <aside className="sd-card__side">
                <div className="sd-card__side-block">
                  <h3 className="sd-card__side-title">Статус</h3>
                  <span className="sd-card__side-status">{ticket.statusTitle}</span>
                </div>

                {canEdit && ticket.nextStatuses.length > 0 ? (
                  <div className="sd-card__side-block">
                    <h3 className="sd-card__side-title">Перевести в</h3>
                    <div className="sd-card__status-buttons">
                      {ticket.nextStatuses.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className={`client-button client-button--secondary sd-card__status-button${
                            statusTarget === item.id ? ' sd-card__status-button--active' : ''
                          }`}
                          onClick={() => {
                            setStatusTarget(item.id);
                            setStatusComment('');
                          }}
                          disabled={savingStatus}
                        >
                          {item.title}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {statusTarget ? (
                  <div className="sd-card__side-block sd-card__status-apply">
                    {statusTargetOption?.requiresComment ? (
                      <label className="client-field" htmlFor="sd-card-status-comment">
                        <span className="client-field__label">
                          Комментарий <span className="client-field__required">*</span>
                        </span>
                        <textarea
                          id="sd-card-status-comment"
                          className="client-field__input client-field__textarea"
                          rows={2}
                          value={statusComment}
                          onChange={(event) => setStatusComment(event.target.value)}
                          disabled={savingStatus}
                        />
                      </label>
                    ) : null}
                    <div className="client-form__actions">
                      <button
                        type="button"
                        className="client-button client-button--primary"
                        onClick={() => void applyStatus(statusTarget, statusComment)}
                        disabled={
                          savingStatus ||
                          (statusTargetOption?.requiresComment === true &&
                            statusComment.trim() === '')
                        }
                      >
                        {savingStatus ? 'Сохранение…' : 'Применить'}
                      </button>
                      <button
                        type="button"
                        className="client-button client-button--secondary"
                        onClick={() => {
                          setStatusTarget('');
                          setStatusComment('');
                        }}
                        disabled={savingStatus}
                      >
                        Отмена
                      </button>
                    </div>
                  </div>
                ) : null}
              </aside>
            </div>
          ) : null}

          {activeTab === 'history' ? (
            <ul className="sd-card__history">
              {(ticket.history ?? []).length === 0 ? (
                <li className="sd-card__history-empty">Записей нет</li>
              ) : (
                (ticket.history ?? []).map((entry) => (
                  <li className="sd-card__history-item" key={entry.id}>
                    <span className="sd-card__history-date">
                      {formatDateTime(entry.createdAt)}
                    </span>
                    <span className="sd-card__history-text">
                      {entry.userFullName} — {entry.description}
                    </span>
                  </li>
                ))
              )}
            </ul>
          ) : null}
        </>
      ) : null}
    </dialog>
  );
}
