/**
 * Карточка заявки Service Desk. Руководителям (Минич, Никитин) доступно поле
 * «Тип запроса»; остальным — только просмотр.
 * Чужая заявка по прямой ссылке не открывается — показывается «Нет доступа».
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '../../../auth/AuthContext';
import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import {
  ServiceDeskApiError,
  fetchServiceDeskRequest,
  fetchServiceDeskRequestTypes,
  serviceDeskFileUrl,
  updateServiceDeskTicketType,
} from '../../api/serviceDeskApi';
import { isServiceDeskManager } from '../../config/access';
import type { ServiceDeskRequest, ServiceDeskRequestType } from '../../types';
import { formatFileSize } from '../AttachmentsField/AttachmentsField';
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
            <>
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

              {typeError ? (
                <p className="client-form__error" role="alert">
                  {typeError}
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
          </section>
            </>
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
