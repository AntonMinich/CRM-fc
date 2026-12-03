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
import { TicketSla } from './TicketSla';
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

          <dl className="sd-card__facts">
            <div className="sd-card__fact">
              <dt>Направление</dt>
              <dd>{ticket.directionTitle}</dd>
            </div>
            {ticket.requestTypeTitle ? (
              <div className="sd-card__fact">
                <dt>Тип запроса</dt>
                <dd>{ticket.requestTypeTitle}</dd>
              </div>
            ) : null}
            <div className="sd-card__fact">
              <dt>Инициатор</dt>
              <dd>{ticket.initiatorFullName}</dd>
            </div>
            <div className="sd-card__fact">
              <dt>Дата создания</dt>
              <dd>{formatDateTime(ticket.createdAt)}</dd>
            </div>
          </dl>

          <TicketSla ticket={ticket} />

          {isManager ? (
            <label className="client-field sd-card__type" htmlFor="sd-card-type">
              <span className="client-field__label">Тип запроса</span>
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
              {typeError ? (
                <span className="client-form__error" role="alert">
                  {typeError}
                </span>
              ) : null}
            </label>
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
    </dialog>
  );
}
