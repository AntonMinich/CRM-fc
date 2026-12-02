/**
 * Блок подзадач заявки: список, создание и смена статуса.
 * Создают и меняют подзадачи ответственный заявки и полный доступ; статус
 * своей подзадачи меняет её ответственный.
 */

import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '../../../auth/AuthContext';
import {
  fromDateTimeLocalValue,
  formatDateTime,
} from '../../../interactions/utils/interactionDisplay';
import {
  ServiceDeskApiError,
  createServiceDeskSubtask,
  fetchServiceDeskStaff,
  fetchServiceDeskSubtasks,
  updateServiceDeskSubtask,
} from '../../api/serviceDeskApi';
import type {
  ServiceDeskSubtask,
  ServiceDeskSubtaskStatus,
  ServiceDeskTicket,
  ServiceDeskUser,
} from '../../types';

interface TicketSubtasksBlockProps {
  ticket: ServiceDeskTicket;
  onChanged: () => void;
}

/** Подписи статусов подзадачи: выбор статуса своей подзадачи. */
const STATUS_OPTIONS: { value: ServiceDeskSubtaskStatus; label: string }[] = [
  { value: 'new', label: 'Новая' },
  { value: 'in_progress', label: 'В работе' },
  { value: 'done', label: 'Выполнена' },
  { value: 'cancelled', label: 'Отменена' },
];

export function TicketSubtasksBlock({ ticket, onChanged }: TicketSubtasksBlockProps) {
  const { user } = useAuth();
  const [items, setItems] = useState<ServiceDeskSubtask[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [staff, setStaff] = useState<ServiceDeskUser[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [responsibleUserId, setResponsibleUserId] = useState('');
  const [plannedDue, setPlannedDue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchServiceDeskSubtasks(ticket.id, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setItems(data.items);
        setCanManage(data.canManage);
      })
      .catch(() => undefined);
    void fetchServiceDeskStaff(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setStaff(list);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [ticket.id, reloadToken]);

  const create = () => {
    if (title.trim() === '' || responsibleUserId === '') {
      setError('Укажите тему и ответственного');
      return;
    }
    setBusy(true);
    setError(null);
    void createServiceDeskSubtask(ticket.id, {
      title: title.trim(),
      description: description.trim(),
      responsible_user_id: responsibleUserId,
      planned_due_at: fromDateTimeLocalValue(plannedDue),
    })
      .then(() => {
        setTitle('');
        setDescription('');
        setResponsibleUserId('');
        setPlannedDue('');
        reload();
        onChanged();
      })
      .catch((caught) => {
        setError(
          caught instanceof ServiceDeskApiError
            ? (caught.fieldErrors?.planned_due_at ??
              caught.fieldErrors?.responsible_user_id ??
              caught.fieldErrors?.title ??
              caught.message)
            : 'Не удалось создать подзадачу',
        );
      })
      .finally(() => setBusy(false));
  };

  const changeStatus = (subtask: ServiceDeskSubtask, status: ServiceDeskSubtaskStatus) => {
    setBusy(true);
    setError(null);
    void updateServiceDeskSubtask(subtask.id, { status })
      .then(() => {
        reload();
        onChanged();
      })
      .catch(() => setError('Не удалось изменить статус подзадачи'))
      .finally(() => setBusy(false));
  };

  return (
    <section className="sd-ticket__block">
      <h3 className="sd-ticket__block-title">Подзадачи</h3>

      {error ? (
        <p className="dictionaries__error" role="alert">
          {error}
        </p>
      ) : null}

      {items.length === 0 ? (
        <p className="sd-ticket__empty">Подзадач пока нет</p>
      ) : (
        <ul className="sd-subtasks__list">
          {items.map((subtask) => {
            const isOwn = subtask.responsibleUserId === user?.id;
            const canChangeStatus = isOwn || user?.sdRole === 'full';
            return (
              <li className="sd-subtasks__row" key={subtask.id}>
                <span className="sd-subtasks__title">{subtask.title}</span>
                <span className="sd-subtasks__note">{subtask.responsibleFullName}</span>
                <span className="sd-subtasks__note">
                  {subtask.plannedDueAt ? formatDateTime(subtask.plannedDueAt) : 'Без срока'}
                </span>
                <span className="sd-settings__badge">{subtask.statusTitle}</span>
                {canChangeStatus ? (
                  <select
                    className="dictionaries__input sd-settings__select"
                    value={subtask.status}
                    onChange={(event) =>
                      changeStatus(subtask, event.target.value as ServiceDeskSubtaskStatus)
                    }
                    aria-label={`Статус подзадачи: ${subtask.title}`}
                    disabled={busy}
                  >
                    {STATUS_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {canManage ? (
        <div className="sd-subtasks__form">
          <input
            className="dictionaries__input sd-subtasks__input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Тема подзадачи"
            aria-label="Тема подзадачи"
            maxLength={200}
            disabled={busy}
          />
          <input
            className="dictionaries__input sd-subtasks__input"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Описание"
            aria-label="Описание подзадачи"
            maxLength={2000}
            disabled={busy}
          />
          <select
            className="dictionaries__input sd-settings__select"
            value={responsibleUserId}
            onChange={(event) => setResponsibleUserId(event.target.value)}
            aria-label="Ответственный подзадачи"
            disabled={busy}
          >
            <option value="">Ответственный</option>
            {staff.map((item) => (
              <option key={item.id} value={item.id}>
                {item.fullName}
              </option>
            ))}
          </select>
          <input
            className="dictionaries__input sd-settings__date"
            type="datetime-local"
            value={plannedDue}
            onChange={(event) => setPlannedDue(event.target.value)}
            aria-label="Плановый срок подзадачи"
            disabled={busy}
          />
          <button
            type="button"
            className="dictionaries__button dictionaries__button--ghost"
            onClick={create}
            disabled={busy || title.trim() === '' || responsibleUserId === ''}
          >
            Добавить подзадачу
          </button>
        </div>
      ) : null}
    </section>
  );
}
