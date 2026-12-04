/**
 * Страница проекта: заявки этого проекта. Открывается по адресу
 * /service-desk/projects/{id}; состав заявок определяет сервер по правилам
 * видимости. Клик по заявке открывает её карточку, как из списка «Заявки».
 */

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import { fetchServiceDeskProjectPage } from '../../api/serviceDeskApi';
import type { ServiceDeskProject, ServiceDeskRequest } from '../../types';
import { TicketCardModal } from '../TicketCardModal/TicketCardModal';
import './ProjectPage.css';

type Status = 'loading' | 'ready' | 'error';

export function ProjectPage({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const [project, setProject] = useState<ServiceDeskProject | null>(null);
  const [requests, setRequests] = useState<ServiceDeskRequest[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [cardId, setCardId] = useState<string | null>(null);
  /** Перезапрос списка после правок в карточке заявки. */
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    void fetchServiceDeskProjectPage(projectId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setProject(data.project);
        setRequests(data.requests);
        setStatus('ready');
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setProject(null);
        setRequests([]);
        setStatus('error');
      });
    return () => controller.abort();
  }, [projectId, reloadToken]);

  return (
    <div className="sd-project">
      <button
        type="button"
        className="sd-project__back"
        onClick={() => navigate('/service-desk/projects')}
      >
        ‹ Проекты
      </button>
      <h2 className="sd-project__title">{project ? project.title : 'Проект'}</h2>

      {status === 'loading' ? <p className="sd-project__state">Загрузка…</p> : null}
      {status === 'error' ? (
        <p className="sd-project__state">Не удалось загрузить проект</p>
      ) : null}
      {status === 'ready' && requests.length === 0 ? (
        <p className="sd-project__state">В проекте пока нет заявок</p>
      ) : null}

      {status === 'ready' && requests.length > 0 ? (
        <div className="client-table-wrap interactions-board__wrap sd-project__wrap">
          <table className="client-table interactions-table sd-tickets__table">
            <thead>
              <tr>
                <th scope="col">Номер</th>
                <th scope="col">Наименование</th>
                <th scope="col">Статус</th>
                <th scope="col">Направление</th>
                <th scope="col">Дата создания</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((request) => (
                <tr key={request.id} onClick={() => setCardId(request.id)}>
                  <td>
                    <button
                      type="button"
                      className="client-row-open"
                      onClick={() => setCardId(request.id)}
                    >
                      {request.numberLabel}
                    </button>
                  </td>
                  <td>
                    <span className="interaction-title">{request.title}</span>
                  </td>
                  <td>{request.statusTitle}</td>
                  <td>{request.directionTitle}</td>
                  <td>{formatDateTime(request.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <TicketCardModal
        requestId={cardId}
        onClose={() => setCardId(null)}
        onChanged={() => setReloadToken((token) => token + 1)}
      />
    </div>
  );
}
