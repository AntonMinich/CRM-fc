/**
 * Вкладка «Описание» карточки заявки: содержание, вложения, классификация
 * (заполняется сотрудником IT) и наблюдатели.
 * Инициатору поля классификации показываются только для чтения; незаполненные
 * значения отображаются как «Не указано».
 */

import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '../../../auth/AuthContext';
import { fetchClients, fetchResponsibleUsers } from '../../../clients/api/clientsApi';
import type { ResponsibleUser } from '../../../clients/types';
import { fetchCommittees } from '../../../committees/api/committeesApi';
import { fetchDealOptions } from '../../../crm/api/dealsApi';
import { SearchSelect } from '../../../crm/components/SearchSelect/SearchSelect';
import { fetchSuppliers } from '../../../suppliers/api/suppliersApi';
import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import {
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
} from '../../../interactions/utils/interactionDisplay';
import {
  ServiceDeskApiError,
  addServiceDeskObserver,
  attachmentUrl,
  changeServiceDeskTicketDue,
  fetchServiceDeskCatalogs,
  fetchServiceDeskObservers,
  fetchServiceDeskProjects,
  removeServiceDeskObserver,
  updateServiceDeskTicket,
} from '../../api/serviceDeskApi';
import type {
  ServiceDeskCatalogs,
  ServiceDeskProject,
  ServiceDeskTicket,
  ServiceDeskTicketObserver,
} from '../../types';
import { formatFileSize } from '../AttachmentsField/AttachmentsField';
import { TicketSubtasksBlock } from './TicketSubtasksBlock';

interface TicketDescriptionTabProps {
  ticket: ServiceDeskTicket;
  onChanged: () => void;
}

/** Вариант поля «Предмет взаимодействия»: сделка, клиент, комитет или поставщик. */
interface SubjectOption {
  id: string;
  title: string;
}

/** Виды предмета взаимодействия: как в остальных разделах системы. */
const SUBJECT_TYPES: { value: string; label: string }[] = [
  { value: 'deal', label: 'Сделка' },
  { value: 'client', label: 'Клиент' },
  { value: 'committee', label: 'Комитет' },
  { value: 'supplier', label: 'Поставщик' },
];

/** ФИО клиента из частей. */
function clientLabel(lastName: string | null, firstName: string, middleName: string | null) {
  return [lastName, firstName, middleName]
    .map((part) => (part ?? '').trim())
    .filter((part) => part !== '')
    .join(' ');
}

export function TicketDescriptionTab({ ticket, onChanged }: TicketDescriptionTabProps) {
  const { user } = useAuth();
  const isFull = user?.sdRole === 'full';
  const isResponsible = user?.id === ticket.responsibleUserId;
  /** Классификацию меняют ответственный и полный доступ. */
  const canEditFields = isFull || isResponsible;
  /** Содержание правит инициатор, пока заявка «Новая». */
  const canEditContent =
    canEditFields || (user?.id === ticket.initiatorUserId && ticket.statusCode === 'new');

  const [catalogs, setCatalogs] = useState<ServiceDeskCatalogs | null>(null);
  const [projects, setProjects] = useState<ServiceDeskProject[]>([]);
  const [users, setUsers] = useState<ResponsibleUser[]>([]);
  const [observers, setObservers] = useState<ServiceDeskTicketObserver[]>([]);
  const [observerToAdd, setObserverToAdd] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Правка планового срока вручную: значение и обязательная причина. */
  const [dueValue, setDueValue] = useState(toDateTimeLocalValue(ticket.plannedDueAt));
  const [dueReason, setDueReason] = useState('');
  const [dueError, setDueError] = useState<string | null>(null);

  const [title, setTitle] = useState(ticket.title);
  const [description, setDescription] = useState(ticket.description);
  const [typeCode, setTypeCode] = useState(ticket.ticketTypeCode ?? '');
  const [platformCode, setPlatformCode] = useState(ticket.platformCode ?? '');
  const [sectionCode, setSectionCode] = useState(ticket.sectionCode ?? '');
  const [projectId, setProjectId] = useState(ticket.projectId ?? '');
  const [equipmentCode, setEquipmentCode] = useState(ticket.equipmentKindCode ?? '');
  const [workCode, setWorkCode] = useState(ticket.workKindCode ?? '');
  const [location, setLocation] = useState(ticket.location ?? '');
  const [inventory, setInventory] = useState(ticket.inventoryNumber ?? '');
  const [subjectType, setSubjectType] = useState(ticket.subjectType ?? '');
  const [subjectOption, setSubjectOption] = useState<SubjectOption | null>(
    ticket.subjectId ? { id: ticket.subjectId, title: ticket.subjectId } : null,
  );

  // Данные карточки: справочники, проекты, пользователи и наблюдатели.
  useEffect(() => {
    const controller = new AbortController();
    void fetchServiceDeskCatalogs(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setCatalogs(data);
      })
      .catch(() => undefined);
    void fetchServiceDeskProjects({ includeArchived: true }, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setProjects(list);
      })
      .catch(() => undefined);
    void fetchResponsibleUsers(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setUsers(list);
      })
      .catch(() => undefined);
    void fetchServiceDeskObservers(ticket.id, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setObservers(list);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [ticket.id]);

  /** Варианты предмета взаимодействия: поиск выполняет соответствующий раздел. */
  const loadSubjectOptions = useCallback(
    async (search: string, signal?: AbortSignal): Promise<SubjectOption[]> => {
      if (subjectType === 'deal') {
        const deals = await fetchDealOptions(search, signal);
        return deals.slice(0, 20).map((deal) => ({ id: deal.id, title: deal.title }));
      }
      if (subjectType === 'client') {
        const page = await fetchClients({ search, pageSize: 20 }, signal);
        return page.items.map((client) => ({
          id: client.id,
          title: clientLabel(client.lastName, client.firstName, client.middleName),
        }));
      }
      if (subjectType === 'supplier') {
        const page = await fetchSuppliers({ search, pageSize: 20 }, signal);
        return page.items.map((supplier) => ({ id: supplier.id, title: supplier.name }));
      }
      if (subjectType === 'committee') {
        const list = await fetchCommittees({ search }, signal);
        return list.slice(0, 20).map((committee) => ({ id: committee.id, title: committee.title }));
      }
      return [];
    },
    [subjectType],
  );

  const save = (payload: Record<string, unknown>, fallback: string) => {
    setBusy(true);
    setError(null);
    void updateServiceDeskTicket(ticket.id, payload)
      .then(() => onChanged())
      .catch((caught) => {
        setError(caught instanceof ServiceDeskApiError ? caught.message : fallback);
      })
      .finally(() => setBusy(false));
  };

  /** Сохранение классификации: пустые значения снимаются. */
  const saveClassification = () => {
    save(
      {
        ticket_type_code: typeCode || null,
        platform_code: platformCode || null,
        section_code: sectionCode || null,
        project_id: projectId || null,
        equipment_kind_code: equipmentCode || null,
        work_kind_code: workCode || null,
        location: location || null,
        inventory_number: inventory || null,
        subject_type: subjectType || '',
        subject_id: subjectType ? (subjectOption?.id ?? null) : null,
      },
      'Не удалось сохранить классификацию',
    );
  };

  const addObserver = () => {
    if (observerToAdd === '') return;
    setBusy(true);
    setError(null);
    void addServiceDeskObserver(ticket.id, observerToAdd)
      .then((list) => {
        setObservers(list);
        setObserverToAdd('');
        onChanged();
      })
      .catch(() => setError('Не удалось добавить наблюдателя'))
      .finally(() => setBusy(false));
  };

  const removeObserver = (userId: string) => {
    setBusy(true);
    setError(null);
    void removeServiceDeskObserver(ticket.id, userId)
      .then((list) => {
        setObservers(list);
        onChanged();
      })
      .catch(() => setError('Не удалось убрать наблюдателя'))
      .finally(() => setBusy(false));
  };

  const sections = (catalogs?.sections ?? []).filter(
    (section) => platformCode === '' || section.platformId === null || section.platformId === platformCode,
  );
  const observersAvailable = users.filter(
    (item) => !observers.some((observer) => observer.userId === item.id),
  );

  /** Правка планового срока: причина обязательна, цель SLA не меняется. */
  const saveDue = () => {
    const iso = fromDateTimeLocalValue(dueValue);
    if (!iso || dueReason.trim() === '') {
      setDueError('Укажите срок и причину изменения');
      return;
    }
    setBusy(true);
    setDueError(null);
    void changeServiceDeskTicketDue(ticket.id, { planned_due_at: iso, reason: dueReason.trim() })
      .then(() => {
        setDueReason('');
        onChanged();
      })
      .catch((caught) => {
        setDueError(
          caught instanceof ServiceDeskApiError
            ? (caught.fieldErrors?.reason ??
              caught.fieldErrors?.planned_due_at ??
              caught.message)
            : 'Не удалось сохранить плановый срок',
        );
      })
      .finally(() => setBusy(false));
  };

  return (
    <div className="sd-ticket__block">
      {error ? (
        <p className="dictionaries__error" role="alert">
          {error}
        </p>
      ) : null}

      <section className="sd-ticket__block">
        <h3 className="sd-ticket__block-title">Содержание</h3>
        {canEditContent ? (
          <>
            <label className="sd-ticket__field" htmlFor="sd-ticket-edit-title">
              <span className="sd-ticket__label">Наименование</span>
              <input
                id="sd-ticket-edit-title"
                className="client-field__input"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={200}
                disabled={busy}
              />
            </label>
            <label className="sd-ticket__field" htmlFor="sd-ticket-edit-description">
              <span className="sd-ticket__label">Описание проблемы</span>
              <textarea
                id="sd-ticket-edit-description"
                className="client-field__input client-field__textarea"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={5}
                maxLength={5000}
                disabled={busy}
              />
            </label>
            <div className="sd-ticket__actions">
              <button
                type="button"
                className="client-button client-button--primary"
                onClick={() =>
                  save(
                    { title: title.trim(), description: description.trim() },
                    'Не удалось сохранить заявку',
                  )
                }
                disabled={busy}
              >
                Сохранить
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="sd-ticket__text">{ticket.title}</p>
            <p className="sd-ticket__text">{ticket.description || 'Описание не заполнено'}</p>
          </>
        )}
      </section>

      <section className="sd-ticket__block">
        <h3 className="sd-ticket__block-title">Вложения</h3>
        {ticket.attachments.length === 0 ? (
          <p className="sd-ticket__empty">Вложений нет</p>
        ) : (
          <ul className="sd-ticket__files">
            {ticket.attachments.map((file) => (
              <li className="sd-ticket__file" key={file.id}>
                <a href={attachmentUrl(file.id)} target="_blank" rel="noreferrer">
                  {file.fileName}
                </a>
                <span>{formatFileSize(file.size)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="sd-ticket__block">
        <h3 className="sd-ticket__block-title">Классификация</h3>
        {canEditFields ? (
          <>
            <div className="sd-ticket__grid">
              <label className="sd-ticket__field" htmlFor="sd-ticket-type">
                <span className="sd-ticket__label">Тип</span>
                <select
                  id="sd-ticket-type"
                  className="dictionaries__input"
                  value={typeCode}
                  onChange={(event) => setTypeCode(event.target.value)}
                  disabled={busy}
                >
                  <option value="">Не указано</option>
                  {(catalogs?.ticketTypes ?? []).map((item) => (
                    <option key={item.id} value={item.code}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="sd-ticket__field" htmlFor="sd-ticket-platform">
                <span className="sd-ticket__label">Платформа</span>
                <select
                  id="sd-ticket-platform"
                  className="dictionaries__input"
                  value={platformCode}
                  onChange={(event) => setPlatformCode(event.target.value)}
                  disabled={busy}
                >
                  <option value="">Не указано</option>
                  {(catalogs?.platforms ?? []).map((item) => (
                    <option key={item.id} value={item.code}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="sd-ticket__field" htmlFor="sd-ticket-section">
                <span className="sd-ticket__label">Раздел или модуль</span>
                <select
                  id="sd-ticket-section"
                  className="dictionaries__input"
                  value={sectionCode}
                  onChange={(event) => setSectionCode(event.target.value)}
                  disabled={busy}
                >
                  <option value="">Не указано</option>
                  {sections.map((item) => (
                    <option key={item.id} value={item.code}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="sd-ticket__field" htmlFor="sd-ticket-project">
                <span className="sd-ticket__label">Проект</span>
                <select
                  id="sd-ticket-project"
                  className="dictionaries__input"
                  value={projectId}
                  onChange={(event) => setProjectId(event.target.value)}
                  disabled={busy}
                >
                  <option value="">Не указано</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.title}
                      {project.state === 'archived' ? ' (архивный)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="sd-ticket__field" htmlFor="sd-ticket-equipment">
                <span className="sd-ticket__label">Вид оборудования</span>
                <select
                  id="sd-ticket-equipment"
                  className="dictionaries__input"
                  value={equipmentCode}
                  onChange={(event) => setEquipmentCode(event.target.value)}
                  disabled={busy}
                >
                  <option value="">Не указано</option>
                  {(catalogs?.equipmentKinds ?? []).map((item) => (
                    <option key={item.id} value={item.code}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="sd-ticket__field" htmlFor="sd-ticket-work">
                <span className="sd-ticket__label">Вид работ</span>
                <select
                  id="sd-ticket-work"
                  className="dictionaries__input"
                  value={workCode}
                  onChange={(event) => setWorkCode(event.target.value)}
                  disabled={busy}
                >
                  <option value="">Не указано</option>
                  {(catalogs?.workKinds ?? []).map((item) => (
                    <option key={item.id} value={item.code}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="sd-ticket__field" htmlFor="sd-ticket-location">
                <span className="sd-ticket__label">Местонахождение</span>
                <input
                  id="sd-ticket-location"
                  className="client-field__input"
                  value={location}
                  onChange={(event) => setLocation(event.target.value)}
                  maxLength={200}
                  disabled={busy}
                />
              </label>

              <label className="sd-ticket__field" htmlFor="sd-ticket-inventory">
                <span className="sd-ticket__label">Инвентарный номер</span>
                <input
                  id="sd-ticket-inventory"
                  className="client-field__input"
                  value={inventory}
                  onChange={(event) => setInventory(event.target.value)}
                  maxLength={60}
                  disabled={busy}
                />
              </label>

              <label className="sd-ticket__field" htmlFor="sd-ticket-subject-type">
                <span className="sd-ticket__label">Предмет взаимодействия</span>
                <select
                  id="sd-ticket-subject-type"
                  className="dictionaries__input"
                  value={subjectType}
                  onChange={(event) => {
                    setSubjectType(event.target.value);
                    setSubjectOption(null);
                  }}
                  disabled={busy}
                >
                  <option value="">Не указано</option>
                  {SUBJECT_TYPES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>

              {subjectType !== '' ? (
                <div className="sd-ticket__field">
                  <span className="sd-ticket__label">Значение предмета</span>
                  <SearchSelect<SubjectOption>
                    id="sd-ticket-subject"
                    value={subjectOption}
                    placeholder="Начните вводить название"
                    ariaLabel="Предмет взаимодействия"
                    getKey={(item) => item.id}
                    getLabel={(item) => item.title}
                    loadOptions={loadSubjectOptions}
                    disabled={busy}
                    onSelect={setSubjectOption}
                  />
                </div>
              ) : null}
            </div>

            <div className="sd-ticket__actions">
              <button
                type="button"
                className="client-button client-button--primary"
                onClick={saveClassification}
                disabled={busy}
              >
                Сохранить классификацию
              </button>
            </div>
          </>
        ) : (
          <dl className="sd-ticket__grid">
            <div className="sd-ticket__field">
              <dt className="sd-ticket__label">Тип</dt>
              <dd className="sd-ticket__value">{ticket.ticketTypeTitle ?? 'Не указано'}</dd>
            </div>
            <div className="sd-ticket__field">
              <dt className="sd-ticket__label">Платформа</dt>
              <dd className="sd-ticket__value">{ticket.platformTitle ?? 'Не указано'}</dd>
            </div>
            <div className="sd-ticket__field">
              <dt className="sd-ticket__label">Раздел или модуль</dt>
              <dd className="sd-ticket__value">{ticket.sectionTitle ?? 'Не указано'}</dd>
            </div>
            <div className="sd-ticket__field">
              <dt className="sd-ticket__label">Проект</dt>
              <dd className="sd-ticket__value">{ticket.projectTitle ?? 'Не указано'}</dd>
            </div>
            <div className="sd-ticket__field">
              <dt className="sd-ticket__label">Вид оборудования</dt>
              <dd className="sd-ticket__value">{ticket.equipmentKindTitle ?? 'Не указано'}</dd>
            </div>
            <div className="sd-ticket__field">
              <dt className="sd-ticket__label">Вид работ</dt>
              <dd className="sd-ticket__value">{ticket.workKindTitle ?? 'Не указано'}</dd>
            </div>
            <div className="sd-ticket__field">
              <dt className="sd-ticket__label">Местонахождение</dt>
              <dd className="sd-ticket__value">{ticket.location ?? 'Не указано'}</dd>
            </div>
            <div className="sd-ticket__field">
              <dt className="sd-ticket__label">Инвентарный номер</dt>
              <dd className="sd-ticket__value">{ticket.inventoryNumber ?? 'Не указано'}</dd>
            </div>
            <div className="sd-ticket__field">
              <dt className="sd-ticket__label">Предмет взаимодействия</dt>
              <dd className="sd-ticket__value">
                {SUBJECT_TYPES.find((item) => item.value === ticket.subjectType)?.label ??
                  'Не указано'}
              </dd>
            </div>
          </dl>
        )}
      </section>

      {canEditFields ? (
        <section className="sd-ticket__block">
          <h3 className="sd-ticket__block-title">Плановый срок закрытия</h3>
          <p className="sd-ticket__empty">
            Текущий срок: {ticket.plannedDueAt ? formatDateTime(ticket.plannedDueAt) : '—'}
            {ticket.plannedDueManual ? ' (изменён вручную)' : ' (по норме SLA)'}
          </p>
          <div className="sd-ticket__grid">
            <label className="sd-ticket__field" htmlFor="sd-ticket-due">
              <span className="sd-ticket__label">Новый срок</span>
              <input
                id="sd-ticket-due"
                className="client-field__input"
                type="datetime-local"
                value={dueValue}
                onChange={(event) => setDueValue(event.target.value)}
                disabled={busy}
              />
            </label>
            <label className="sd-ticket__field" htmlFor="sd-ticket-due-reason">
              <span className="sd-ticket__label">Причина (обязательно)</span>
              <input
                id="sd-ticket-due-reason"
                className="client-field__input"
                value={dueReason}
                onChange={(event) => setDueReason(event.target.value)}
                maxLength={1000}
                disabled={busy}
              />
            </label>
          </div>
          {dueError ? (
            <p className="dictionaries__error" role="alert">
              {dueError}
            </p>
          ) : null}
          <div className="sd-ticket__actions">
            <button
              type="button"
              className="client-button client-button--secondary"
              onClick={saveDue}
              disabled={busy}
            >
              Сохранить срок
            </button>
          </div>
        </section>
      ) : null}

      <TicketSubtasksBlock ticket={ticket} onChanged={onChanged} />

      <section className="sd-ticket__block">
        <h3 className="sd-ticket__block-title">Наблюдатели</h3>
        <div className="sd-ticket__observers">
          {observers.length === 0 ? (
            <span className="sd-ticket__empty">Наблюдателей нет</span>
          ) : (
            observers.map((observer) => (
              <span className="sd-ticket__observer" key={observer.userId}>
                {observer.fullName}
                <button
                  type="button"
                  aria-label={`Убрать наблюдателя: ${observer.fullName}`}
                  onClick={() => removeObserver(observer.userId)}
                  disabled={busy}
                >
                  ×
                </button>
              </span>
            ))
          )}
        </div>
        <div className="sd-ticket__observers">
          <select
            className="dictionaries__input sd-settings__select"
            value={observerToAdd}
            onChange={(event) => setObserverToAdd(event.target.value)}
            aria-label="Добавить наблюдателя"
            disabled={busy}
          >
            <option value="">Выберите пользователя</option>
            {observersAvailable.map((item) => (
              <option key={item.id} value={item.id}>
                {item.fullName}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="client-button client-button--secondary"
            onClick={addObserver}
            disabled={busy || observerToAdd === ''}
          >
            Добавить наблюдателя
          </button>
        </div>
      </section>
    </div>
  );
}

