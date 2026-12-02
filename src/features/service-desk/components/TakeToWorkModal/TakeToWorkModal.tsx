/**
 * Окно «Взять в работу»: сотрудник IT заполняет классификацию, назначает
 * ответственного и переводит заявку в первый рабочий статус типа.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';

import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import { useAuth } from '../../../auth/AuthContext';
import { fetchClients } from '../../../clients/api/clientsApi';
import { fetchCommittees } from '../../../committees/api/committeesApi';
import { fetchDealOptions } from '../../../crm/api/dealsApi';
import { SearchSelect } from '../../../crm/components/SearchSelect/SearchSelect';
import { fetchSuppliers } from '../../../suppliers/api/suppliersApi';
import {
  ServiceDeskApiError,
  createServiceDeskProject,
  fetchServiceDeskCatalogs,
  fetchServiceDeskProjects,
  fetchServiceDeskStaff,
  takeServiceDeskTicket,
} from '../../api/serviceDeskApi';
import type {
  ServiceDeskCatalogs,
  ServiceDeskProject,
  ServiceDeskTicket,
  ServiceDeskUser,
} from '../../types';
import '../../../clients/components/ClientForm/ClientForm.css';

interface TakeToWorkModalProps {
  /** Заявка, взятая в работу; null — окно закрыто. */
  ticket: ServiceDeskTicket | null;
  onClose: () => void;
  onChanged: () => void;
}

/** Вариант поля «Предмет взаимодействия». */
interface SubjectOption {
  id: string;
  title: string;
}

/** Типы, для которых платформа обязательна. */
const PLATFORM_TYPES = ['new_functionality', 'improvement', 'bug'];

/** Виды предмета взаимодействия. */
const SUBJECT_TYPES: { value: string; label: string }[] = [
  { value: 'deal', label: 'Сделка' },
  { value: 'client', label: 'Клиент' },
  { value: 'committee', label: 'Комитет' },
  { value: 'supplier', label: 'Поставщик' },
];

export function TakeToWorkModal({ ticket, onClose, onChanged }: TakeToWorkModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const { user } = useAuth();

  const [catalogs, setCatalogs] = useState<ServiceDeskCatalogs | null>(null);
  const [projects, setProjects] = useState<ServiceDeskProject[]>([]);
  const [staff, setStaff] = useState<ServiceDeskUser[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newProjectTitle, setNewProjectTitle] = useState('');
  const [newProjectOpen, setNewProjectOpen] = useState(false);

  const [typeCode, setTypeCode] = useState('');
  const [projectId, setProjectId] = useState('');
  const [platformCode, setPlatformCode] = useState('');
  const [sectionCode, setSectionCode] = useState('');
  const [equipmentCode, setEquipmentCode] = useState('');
  const [workCode, setWorkCode] = useState('');
  const [location, setLocation] = useState('');
  const [inventory, setInventory] = useState('');
  const [subjectType, setSubjectType] = useState('');
  const [subjectOption, setSubjectOption] = useState<SubjectOption | null>(null);
  const [responsibleUserId, setResponsibleUserId] = useState('');

  const reloadProjects = useCallback(async (signal?: AbortSignal) => {
    const list = await fetchServiceDeskProjects({ includeArchived: false }, signal);
    setProjects(list);
    return list;
  }, []);

  // Данные окна: справочники, проекты и сотрудники Service Desk.
  useEffect(() => {
    if (!ticket) return;
    const controller = new AbortController();
    setTypeCode(ticket.ticketTypeCode ?? '');
    setPlatformCode(ticket.platformCode ?? '');
    setSectionCode(ticket.sectionCode ?? '');
    setEquipmentCode(ticket.equipmentKindCode ?? '');
    setWorkCode(ticket.workKindCode ?? '');
    setLocation(ticket.location ?? '');
    setInventory(ticket.inventoryNumber ?? '');
    setSubjectType(ticket.subjectType ?? '');
    setSubjectOption(ticket.subjectId ? { id: ticket.subjectId, title: ticket.subjectId } : null);
    setProjectId(ticket.projectId ?? '');
    // Ответственный по умолчанию — текущий пользователь.
    setResponsibleUserId(user?.sdRole === 'it' || user?.sdRole === 'full' ? user.id : '');
    setErrors({});
    setFormError(null);
    setNewProjectOpen(false);
    setNewProjectTitle('');

    void fetchServiceDeskCatalogs(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setCatalogs(data);
      })
      .catch(() => undefined);
    void reloadProjects(controller.signal).catch(() => undefined);
    void fetchServiceDeskStaff(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setStaff(list);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [ticket, user, reloadProjects]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (ticket && !dialog.open) dialog.showModal();
    if (!ticket && dialog.open) dialog.close();
  }, [ticket]);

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
          title: [client.lastName, client.firstName, client.middleName]
            .map((part) => (part ?? '').trim())
            .filter((part) => part !== '')
            .join(' '),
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

  const controlClass = (field: string) =>
    `field-error-tip__control${errors[field] ? ' field-error-tip__control--invalid' : ''}`;

  /** Создание проекта прямо из окна: он сразу выбирается в поле «Проект». */
  const createProject = () => {
    if (newProjectTitle.trim() === '') return;
    setBusy(true);
    void createServiceDeskProject({ title: newProjectTitle.trim(), code: '', description: '' })
      .then(async (project) => {
        await reloadProjects();
        setProjectId(project.id);
        setNewProjectTitle('');
        setNewProjectOpen(false);
      })
      .catch(() => setFormError('Не удалось создать проект'))
      .finally(() => setBusy(false));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ticket) return;
    const nextErrors: Record<string, string> = {};
    if (typeCode === '') nextErrors.ticket_type_code = 'Выберите тип';
    if (projectId === '') nextErrors.project_id = 'Выберите проект';
    if (PLATFORM_TYPES.includes(typeCode) && platformCode === '') {
      nextErrors.platform_code = 'Выберите платформу';
    }
    if (typeCode === 'hardware' && equipmentCode === '') {
      nextErrors.equipment_kind_code = 'Выберите вид оборудования';
    }
    if (typeCode === 'hardware' && workCode === '') {
      nextErrors.work_kind_code = 'Выберите вид работ';
    }
    if (responsibleUserId === '') nextErrors.responsible_user_id = 'Выберите ответственного';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setBusy(true);
    setFormError(null);
    void takeServiceDeskTicket(ticket.id, {
      ticket_type_code: typeCode,
      project_id: projectId,
      platform_code: platformCode || null,
      section_code: sectionCode || null,
      equipment_kind_code: equipmentCode || null,
      work_kind_code: workCode || null,
      location: location || null,
      inventory_number: inventory || null,
      subject_type: subjectType,
      subject_id: subjectType ? (subjectOption?.id ?? null) : null,
      responsible_user_id: responsibleUserId,
    })
      .then(() => {
        onChanged();
        onClose();
      })
      .catch((caught) => {
        if (caught instanceof ServiceDeskApiError && caught.fieldErrors) {
          setErrors(caught.fieldErrors);
        }
        setFormError(caught instanceof Error ? caught.message : 'Не удалось взять заявку в работу');
      })
      .finally(() => setBusy(false));
  };

  const sections = (catalogs?.sections ?? []).filter(
    (section) =>
      platformCode === '' || section.platformId === null || section.platformId === platformCode,
  );

  return (
    <dialog
      ref={dialogRef}
      className="client-modal"
      aria-labelledby="sd-take-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <button
        type="button"
        className="client-modal__close"
        aria-label="Закрыть"
        onClick={onClose}
        disabled={busy}
      >
        ×
      </button>

      <h2 className="client-modal__title" id="sd-take-title">
        Взять в работу {ticket ? ticket.numberLabel : ''}
      </h2>

      <form className="client-form" onSubmit={submit} noValidate>
        <div className="client-form__fields client-form__fields--main">
          <label className="client-field client-field--span-3" htmlFor="sd-take-type">
            <span className="client-field__label">
              Тип <span className="client-field__required">*</span>
            </span>
            <span className={controlClass('ticket_type_code')}>
              <select
                id="sd-take-type"
                className="client-field__input"
                value={typeCode}
                onChange={(event) => {
                  setTypeCode(event.target.value);
                  setErrors({});
                }}
                required
                aria-required="true"
                aria-invalid={Boolean(errors.ticket_type_code)}
                disabled={busy}
              >
                <option value="">Выберите тип</option>
                {(catalogs?.ticketTypes ?? []).map((item) => (
                  <option key={item.id} value={item.code}>
                    {item.title}
                  </option>
                ))}
              </select>
              <FieldErrorTip message={errors.ticket_type_code ?? null} />
            </span>
          </label>

          <label className="client-field client-field--span-3" htmlFor="sd-take-project">
            <span className="client-field__label">
              Проект <span className="client-field__required">*</span>
            </span>
            <span className={controlClass('project_id')}>
              <select
                id="sd-take-project"
                className="client-field__input"
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
                required
                aria-required="true"
                aria-invalid={Boolean(errors.project_id)}
                disabled={busy}
              >
                <option value="">Выберите проект</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.title}
                  </option>
                ))}
              </select>
              <FieldErrorTip message={errors.project_id ?? null} />
            </span>
            <button
              type="button"
              className="client-button client-button--secondary sd-take__link"
              onClick={() => setNewProjectOpen((value) => !value)}
              disabled={busy}
            >
              Создать проект
            </button>
          </label>

          {newProjectOpen ? (
            <div className="client-field client-field--span-6 sd-take__project">
              <input
                className="client-field__input"
                value={newProjectTitle}
                onChange={(event) => setNewProjectTitle(event.target.value)}
                placeholder="Название нового проекта"
                aria-label="Название нового проекта"
                maxLength={200}
                disabled={busy}
              />
              <button
                type="button"
                className="client-button client-button--primary"
                onClick={createProject}
                disabled={busy || newProjectTitle.trim() === ''}
              >
                Создать
              </button>
            </div>
          ) : null}
          {PLATFORM_TYPES.includes(typeCode) ? (
            <label className="client-field client-field--span-3" htmlFor="sd-take-platform">
              <span className="client-field__label">
                Платформа <span className="client-field__required">*</span>
              </span>
              <span className={controlClass('platform_code')}>
                <select
                  id="sd-take-platform"
                  className="client-field__input"
                  value={platformCode}
                  onChange={(event) => {
                    setPlatformCode(event.target.value);
                    setSectionCode('');
                  }}
                  required
                  aria-required="true"
                  aria-invalid={Boolean(errors.platform_code)}
                  disabled={busy}
                >
                  <option value="">Выберите платформу</option>
                  {(catalogs?.platforms ?? []).map((item) => (
                    <option key={item.id} value={item.code}>
                      {item.title}
                    </option>
                  ))}
                </select>
                <FieldErrorTip message={errors.platform_code ?? null} />
              </span>
            </label>
          ) : null}

          <label className="client-field client-field--span-3" htmlFor="sd-take-section">
            <span className="client-field__label">Раздел или модуль</span>
            <select
              id="sd-take-section"
              className="client-field__input"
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

          {typeCode === 'hardware' ? (
            <>
              <label className="client-field client-field--span-3" htmlFor="sd-take-equipment">
                <span className="client-field__label">
                  Вид оборудования <span className="client-field__required">*</span>
                </span>
                <span className={controlClass('equipment_kind_code')}>
                  <select
                    id="sd-take-equipment"
                    className="client-field__input"
                    value={equipmentCode}
                    onChange={(event) => setEquipmentCode(event.target.value)}
                    required
                    aria-required="true"
                    aria-invalid={Boolean(errors.equipment_kind_code)}
                    disabled={busy}
                  >
                    <option value="">Выберите вид</option>
                    {(catalogs?.equipmentKinds ?? []).map((item) => (
                      <option key={item.id} value={item.code}>
                        {item.title}
                      </option>
                    ))}
                  </select>
                  <FieldErrorTip message={errors.equipment_kind_code ?? null} />
                </span>
              </label>

              <label className="client-field client-field--span-3" htmlFor="sd-take-work">
                <span className="client-field__label">
                  Вид работ <span className="client-field__required">*</span>
                </span>
                <span className={controlClass('work_kind_code')}>
                  <select
                    id="sd-take-work"
                    className="client-field__input"
                    value={workCode}
                    onChange={(event) => setWorkCode(event.target.value)}
                    required
                    aria-required="true"
                    aria-invalid={Boolean(errors.work_kind_code)}
                    disabled={busy}
                  >
                    <option value="">Выберите вид</option>
                    {(catalogs?.workKinds ?? []).map((item) => (
                      <option key={item.id} value={item.code}>
                        {item.title}
                      </option>
                    ))}
                  </select>
                  <FieldErrorTip message={errors.work_kind_code ?? null} />
                </span>
              </label>
            </>
          ) : null}

          <label className="client-field client-field--span-3" htmlFor="sd-take-location">
            <span className="client-field__label">Местонахождение</span>
            <input
              id="sd-take-location"
              className="client-field__input"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              maxLength={200}
              disabled={busy}
            />
          </label>

          <label className="client-field client-field--span-3" htmlFor="sd-take-inventory">
            <span className="client-field__label">Инвентарный номер</span>
            <input
              id="sd-take-inventory"
              className="client-field__input"
              value={inventory}
              onChange={(event) => setInventory(event.target.value)}
              maxLength={60}
              disabled={busy}
            />
          </label>
          <label className="client-field client-field--span-3" htmlFor="sd-take-subject">
            <span className="client-field__label">Предмет взаимодействия</span>
            <select
              id="sd-take-subject"
              className="client-field__input"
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
            <div className="client-field client-field--span-3">
              <span className="client-field__label">Значение предмета</span>
              <SearchSelect<SubjectOption>
                id="sd-take-subject-value"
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

          <label className="client-field client-field--span-3" htmlFor="sd-take-responsible">
            <span className="client-field__label">
              Ответственный <span className="client-field__required">*</span>
            </span>
            <span className={controlClass('responsible_user_id')}>
              <select
                id="sd-take-responsible"
                className="client-field__input"
                value={responsibleUserId}
                onChange={(event) => setResponsibleUserId(event.target.value)}
                required
                aria-required="true"
                aria-invalid={Boolean(errors.responsible_user_id)}
                disabled={busy}
              >
                <option value="">Выберите сотрудника</option>
                {staff.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.fullName}
                  </option>
                ))}
              </select>
              <FieldErrorTip message={errors.responsible_user_id ?? null} />
            </span>
          </label>
        </div>

        {formError ? (
          <p className="client-form__error" role="alert">
            {formError}
          </p>
        ) : null}

        <div className="client-form__actions">
          <button
            type="button"
            className="client-button client-button--secondary"
            onClick={onClose}
            disabled={busy}
          >
            Отмена
          </button>
          <button type="submit" className="client-button client-button--primary" disabled={busy}>
            {busy ? 'Сохранение…' : 'Взять в работу'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

