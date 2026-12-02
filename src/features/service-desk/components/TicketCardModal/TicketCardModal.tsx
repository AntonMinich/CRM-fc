/**
 * Карточка заявки Service Desk: только просмотр.
 * Чужая заявка по прямой ссылке не открывается — показывается «Нет доступа».
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import {
  ServiceDeskApiError,
  fetchServiceDeskRequest,
  serviceDeskFileUrl,
} from '../../api/serviceDeskApi';
import { DirectionIcon } from '../../config/directionIcons';
import type { ServiceDeskRequest } from '../../types';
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

export function TicketCardModal({ requestId, onClose }: TicketCardModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [ticket, setTicket] = useState<ServiceDeskRequest | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [reloadToken, setReloadToken] = useState(0);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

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
              <dd>
                <span className="sd-card__direction">
                  <DirectionIcon icon={ticket.directionIcon} />
                  {ticket.directionTitle}
                </span>
              </dd>
            </div>
            <div className="sd-card__fact">
              <dt>Инициатор</dt>
              <dd>{ticket.initiatorFullName}</dd>
            </div>
            <div className="sd-card__fact">
              <dt>Дата создания</dt>
              <dd>{formatDateTime(ticket.createdAt)}</dd>
            </div>
          </dl>

          <section className="sd-card__block">
            <h3 className="sd-card__block-title">Описание</h3>
            <p className="sd-card__text">{ticket.description}</p>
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
