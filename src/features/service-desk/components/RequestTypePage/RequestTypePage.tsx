/**
 * Страница типа запроса: SLA и статусы. Доступна только администратору.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import {
  ServiceDeskApiError,
  createServiceDeskStatus,
  deleteServiceDeskStatus,
  fetchServiceDeskRequestTypePage,
  reorderServiceDeskStatuses,
  updateServiceDeskRequestType,
  updateServiceDeskStatus,
  updateServiceDeskTypeSla,
} from '../../api/serviceDeskApi';
import type {
  ServiceDeskRequestTypeTemplate,
  ServiceDeskStatus,
  ServiceDeskStatusRole,
} from '../../types';
import { PencilIcon, PlusIcon } from '../SettingsPanel/panelIcons';
import { RowActions } from '../SettingsPanel/RowActions';
import { SlaBlock, type SlaForm } from './SlaBlock';
import './RequestTypePage.css';

type Status = 'loading' | 'ready' | 'error';

const ROLES: { value: ServiceDeskStatusRole; label: string }[] = [
  { value: 'initial', label: 'Начальный' },
  { value: 'intermediate', label: 'Промежуточный' },
  { value: 'acceptance', label: 'На приёмке' },
  { value: 'final', label: 'Завершающий' },
];

const ROLE_LABEL: Record<ServiceDeskStatusRole, string> = {
  initial: 'начальный',
  intermediate: 'промежуточный',
  acceptance: 'на приёмке',
  final: 'завершающий',
};

/** Вкладки рабочей страницы типа. */
type TypeTab = 'sla' | 'statuses' | 'templates';

const TABS: { id: TypeTab; label: string }[] = [
  { id: 'sla', label: 'SLA' },
  { id: 'statuses', label: 'Статусы' },
  { id: 'templates', label: 'Шаблоны' },
];

interface StatusForm {
  id: string | null;
  title: string;
  slaRunning: boolean;
  role: ServiceDeskStatusRole;
  requiresComment: boolean;
  nextStatusIds: string[];
}

const EMPTY_SLA: SlaForm = {
  reactionValue: '',
  reactionUnit: 'hours',
  resolutionValue: '',
  resolutionUnit: 'hours',
  autoCloseDays: '',
};

export function RequestTypePage({ typeId }: { typeId: string }) {
  const navigate = useNavigate();
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [sla, setSla] = useState<SlaForm>(EMPTY_SLA);
  const [slaErrors, setSlaErrors] = useState<Record<string, string>>({});
  const [statuses, setStatuses] = useState<ServiceDeskStatus[]>([]);
  const [templates, setTemplates] = useState<ServiceDeskRequestTypeTemplate[]>([]);
  const [tab, setTab] = useState<TypeTab>('sla');
  const [templateDirection, setTemplateDirection] = useState('');
  const [statusForm, setStatusForm] = useState<StatusForm | null>(null);
  const [statusErrors, setStatusErrors] = useState<Record<string, string>>({});
  const statusRef = useRef<HTMLDialogElement | null>(null);
  const [renameOpen, setRenameOpen] = useState(false);
  const renameRef = useRef<HTMLDialogElement | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ServiceDeskStatus | null>(null);
  const confirmRef = useRef<HTMLDialogElement | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setStatus('loading');
      try {
        const data = await fetchServiceDeskRequestTypePage(typeId, signal);
        if (signal?.aborted) return;
        setTitle(data.item.title);
        setSla({
          reactionValue: data.sla.reactionValue == null ? '' : String(data.sla.reactionValue),
          reactionUnit: data.sla.reactionUnit ?? 'hours',
          resolutionValue: data.sla.resolutionValue == null ? '' : String(data.sla.resolutionValue),
          resolutionUnit: data.sla.resolutionUnit ?? 'hours',
          autoCloseDays: data.sla.autoCloseDays == null ? '' : String(data.sla.autoCloseDays),
        });
        setStatuses(data.statuses);
        setTemplates(data.item.templates ?? []);
        setStatus('ready');
      } catch {
        if (signal?.aborted) return;
        setStatus('error');
      }
    },
    [typeId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const run = (action: () => Promise<unknown>, fallback: string, fieldKey = 'title') => {
    setBusy(true);
    setError(null);
    void action()
      .then(() => load())
      .catch((caught) => {
        const fieldMessage =
          caught instanceof ServiceDeskApiError ? caught.fieldErrors?.[fieldKey] : null;
        setError(fieldMessage ?? (caught instanceof Error ? caught.message : fallback));
      })
      .finally(() => setBusy(false));
  };

  /** Сохранение SLA типа. */
  const saveSla = () => {
    const nextErrors: Record<string, string> = {};
    const toInt = (value: string) => (value.trim() === '' ? null : Number.parseInt(value, 10));
    const rv = toInt(sla.reactionValue);
    const sv = toInt(sla.resolutionValue);
    const ac = toInt(sla.autoCloseDays);
    if (rv !== null && (!Number.isInteger(rv) || rv <= 0)) nextErrors.reaction_value = 'Целое положительное число';
    if (sv !== null && (!Number.isInteger(sv) || sv <= 0)) nextErrors.resolution_value = 'Целое положительное число';
    if (ac !== null && (!Number.isInteger(ac) || ac < 0)) nextErrors.auto_close_days = 'Целое положительное число';
    setSlaErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    void run(
      () =>
        updateServiceDeskTypeSla(typeId, {
          reactionValue: rv,
          reactionUnit: rv === null ? null : sla.reactionUnit,
          resolutionValue: sv,
          resolutionUnit: sv === null ? null : sla.resolutionUnit,
          autoCloseDays: ac,
        }),
      'Не удалось сохранить SLA',
      'reaction_value',
    );
  };

  /** Открытие окна статуса: создание или правка. */
  const openStatus = (item?: ServiceDeskStatus) => {
    setStatusErrors({});
    setStatusForm(
      item
        ? {
            id: item.id,
            title: item.title,
            slaRunning: item.slaRunning,
            role: item.role,
            requiresComment: item.requiresComment,
            nextStatusIds: item.nextStatusIds,
          }
        : {
            id: null,
            title: '',
            slaRunning: true,
            role: 'intermediate',
            requiresComment: false,
            nextStatusIds: [],
          },
    );
  };

  /** Сохранение статуса. */
  const saveStatus = () => {
    if (!statusForm) return;
    const nextErrors: Record<string, string> = {};
    if (statusForm.title.trim() === '') nextErrors.title = 'Укажите название';
    setStatusErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    const payload = {
      title: statusForm.title.trim(),
      slaRunning: statusForm.slaRunning,
      role: statusForm.role,
      requiresComment: statusForm.requiresComment,
      nextStatusIds: statusForm.nextStatusIds,
    };
    void run(async () => {
      if (statusForm.id) await updateServiceDeskStatus(statusForm.id, payload);
      else await createServiceDeskStatus(typeId, payload);
      setStatusForm(null);
    }, 'Не удалось сохранить статус');
  };

  const toggleStatus = (item: ServiceDeskStatus) => {
    void run(
      () => updateServiceDeskStatus(item.id, { is_active: !item.isActive }),
      'Не удалось изменить статус',
    );
  };

  const confirmRemove = () => {
    const target = confirmDelete;
    if (!target) return;
    void run(async () => {
      await deleteServiceDeskStatus(target.id);
      setConfirmDelete(null);
    }, 'Не удалось удалить статус');
  };

  const dropStatus = (targetId: string) => {
    const sourceId = dragId;
    setDragId(null);
    if (!sourceId || sourceId === targetId) return;
    const ids = statuses.map((item) => item.id);
    const from = ids.indexOf(sourceId);
    const to = ids.indexOf(targetId);
    if (from === -1 || to === -1) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    void run(() => reorderServiceDeskStatuses(typeId, ids), 'Не удалось сохранить порядок');
  };

  /** Переименование типа. */
  const saveRename = () => {
    const value = renameValue.trim();
    if (value === '') {
      setRenameError('Укажите название');
      return;
    }
    setRenameError(null);
    void run(async () => {
      await updateServiceDeskRequestType(typeId, { title: value });
      setRenameOpen(false);
    }, 'Не удалось переименовать тип');
  };

  // Окна открываются и закрываются вместе с состоянием.
  useEffect(() => {
    const dialog = statusRef.current;
    if (!dialog) return;
    if (statusForm && !dialog.open) dialog.showModal();
    if (!statusForm && dialog.open) dialog.close();
  }, [statusForm]);

  useEffect(() => {
    const dialog = renameRef.current;
    if (!dialog) return;
    if (renameOpen && !dialog.open) dialog.showModal();
    if (!renameOpen && dialog.open) dialog.close();
  }, [renameOpen]);

  useEffect(() => {
    const dialog = confirmRef.current;
    if (!dialog) return;
    if (confirmDelete && !dialog.open) dialog.showModal();
    if (!confirmDelete && dialog.open) dialog.close();
  }, [confirmDelete]);

  /** Направления шаблонов типа — для отбора на вкладке «Шаблоны». */
  const templateDirections = Array.from(
    new Map(templates.map((item) => [item.directionId, item.directionTitle])).entries(),
  );
  const visibleTemplates =
    templateDirection === ''
      ? templates
      : templates.filter((item) => item.directionId === templateDirection);

  return (
    <div className="sd-direction">
      <button type="button" className="sd-direction__back" onClick={() => navigate('/service-desk')}>
        ‹ Типы запросов
      </button>
      <div className="sd-direction__header">
        <h2 className="sd-direction__title">{title || 'Тип запроса'}</h2>
        <button
          type="button"
          className="sd-icon-button"
          title="Изменить"
          aria-label="Изменить"
          onClick={() => {
            setRenameValue(title);
            setRenameError(null);
            setRenameOpen(true);
          }}
          disabled={busy}
        >
          <PencilIcon />
        </button>
      </div>

      {error ? (
        <p className="dictionaries__error" role="alert">
          {error}
        </p>
      ) : null}
      {status === 'loading' ? <p className="dictionaries__state">Загрузка…</p> : null}
      {status === 'error' ? (
        <p className="dictionaries__state">Не удалось загрузить тип</p>
      ) : null}

      {status === 'ready' ? (
        <>
          <div className="crm-tabs sd-type__tabs" role="tablist" aria-label="Тип запроса">
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                className={`crm-tab${tab === item.id ? ' crm-tab--active' : ''}`}
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab === 'sla' ? (
            <SlaBlock
              sla={sla}
              errors={slaErrors}
              busy={busy}
              onChange={setSla}
              onClearErrors={() => setSlaErrors({})}
              onSave={saveSla}
            />
          ) : null}

          {tab === 'statuses' ? (
          <section className="sd-calendar__block" aria-label="Статусы">
            <h3 className="sd-settings__heading">
              Статусы
              <button
                type="button"
                className="sd-icon-button sd-icon-button--add"
                title="Добавить статус"
                aria-label="Добавить статус"
                onClick={() => openStatus()}
                disabled={busy}
              >
                <PlusIcon />
              </button>
            </h3>
            <ul className="sd-settings__list">
              {statuses.map((item) => (
                <li
                  key={item.id}
                  className={`sd-settings__row${item.isActive ? '' : ' sd-settings__row--inactive'}`}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => dropStatus(item.id)}
                >
                  <span
                    className="sd-settings__drag"
                    draggable={!busy}
                    onDragStart={() => setDragId(item.id)}
                    onDragEnd={() => setDragId(null)}
                    title="Перетащите для порядка"
                    aria-hidden="true"
                  >
                    ⠿
                  </span>
                  <span className="sd-settings__name">{item.title}</span>
                  <span className="sd-settings__note">
                    {ROLE_LABEL[item.role]}
                    {item.slaRunning ? '' : ' · пауза'}
                  </span>
                  <span className="sd-row-actions-wrap">
                    <RowActions
                      isActive={item.isActive}
                      editLabel="Изменить"
                      deleteLabel={`статус «${item.title}»`}
                      onToggle={() => toggleStatus(item)}
                      onEdit={() => openStatus(item)}
                      onDelete={() => setConfirmDelete(item)}
                      disabled={busy}
                    />
                  </span>
                </li>
              ))}
            </ul>
          </section>
          ) : null}

          {tab === 'templates' ? (
            <section className="sd-calendar__block" aria-label="Шаблоны">
              <h3 className="sd-settings__heading">Шаблоны</h3>
              <label className="interactions-board__field" htmlFor="sd-type-template-direction">
                <span className="interactions-board__label">Направление</span>
                <select
                  id="sd-type-template-direction"
                  className="interactions-board__control"
                  value={templateDirection}
                  onChange={(event) => setTemplateDirection(event.target.value)}
                >
                  <option value="">Все</option>
                  {templateDirections.map(([id, title]) => (
                    <option key={id ?? ''} value={id ?? ''}>
                      {title}
                    </option>
                  ))}
                </select>
              </label>
              {visibleTemplates.length > 0 ? (
                <ul className="sd-settings__list">
                  {visibleTemplates.map((item) => (
                    <li key={item.id} className="sd-settings__row">
                      <button
                        type="button"
                        className="sd-type-templates__link"
                        onClick={() =>
                          navigate(
                            `/service-desk/directions/${encodeURIComponent(item.directionId ?? '')}`,
                          )
                        }
                      >
                        {item.title}
                        <span className="sd-type-templates__direction">
                          {' '}
                          — {item.directionTitle}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="sd-confirm__text">Тип пока не используется в шаблонах</p>
              )}
            </section>
          ) : null}
        </>
      ) : null}

      {/* Окно статуса. */}
      <dialog
        ref={statusRef}
        className="client-modal sd-confirm sd-direction-dialog"
        aria-labelledby="sd-status-form-title"
        onCancel={(event) => {
          event.preventDefault();
          setStatusForm(null);
        }}
      >
        <h2 className="client-modal__title" id="sd-status-form-title">
          {statusForm?.id ? 'Статус' : 'Новый статус'}
        </h2>
        {statusForm ? (
          <>
            <label className="sd-template__field">
              <span className="sd-template__label">Название</span>
              <span
                className={`field-error-tip__control${
                  statusErrors.title ? ' field-error-tip__control--invalid' : ''
                }`}
              >
                <input
                  className="dictionaries__input"
                  value={statusForm.title}
                  onChange={(event) => {
                    setStatusForm({ ...statusForm, title: event.target.value });
                    setStatusErrors({});
                  }}
                  maxLength={100}
                  disabled={busy}
                />
                <FieldErrorTip message={statusErrors.title ?? null} />
              </span>
            </label>
            <label className="sd-template__field">
              <span className="sd-template__label">Роль статуса</span>
              <select
                className="dictionaries__input sd-template__select"
                value={statusForm.role}
                onChange={(event) =>
                  setStatusForm({ ...statusForm, role: event.target.value as ServiceDeskStatusRole })
                }
                disabled={busy}
              >
                {ROLES.map((role) => (
                  <option key={role.value} value={role.value}>
                    {role.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="sd-status__check">
              <input
                type="checkbox"
                checked={statusForm.slaRunning}
                onChange={(event) => setStatusForm({ ...statusForm, slaRunning: event.target.checked })}
                disabled={busy}
              />
              <span>SLA идёт</span>
            </label>
            <label className="sd-status__check">
              <input
                type="checkbox"
                checked={statusForm.requiresComment}
                onChange={(event) =>
                  setStatusForm({ ...statusForm, requiresComment: event.target.checked })
                }
                disabled={busy}
              />
              <span>Требовать комментарий при переходе в этот статус</span>
            </label>
            {statusForm.role === 'final' ? null : (
              <div className="sd-template__field">
                <span className="sd-template__label">Следующие статусы</span>
                <div className="sd-status__next">
                  {statuses
                    .filter((item) => item.id !== statusForm.id)
                    .map((item) => (
                      <label key={item.id} className="sd-status__check">
                        <input
                          type="checkbox"
                          checked={statusForm.nextStatusIds.includes(item.id)}
                          onChange={(event) =>
                            setStatusForm({
                              ...statusForm,
                              nextStatusIds: event.target.checked
                                ? [...statusForm.nextStatusIds, item.id]
                                : statusForm.nextStatusIds.filter((value) => value !== item.id),
                            })
                          }
                          disabled={busy}
                        />
                        <span>{item.title}</span>
                      </label>
                    ))}
                </div>
              </div>
            )}
            <div className="client-form__actions">
              <button type="button" className="client-button client-button--primary" onClick={saveStatus} disabled={busy}>
                Сохранить
              </button>
              <button type="button" className="client-button client-button--secondary" onClick={() => setStatusForm(null)} disabled={busy}>
                Отмена
              </button>
            </div>
          </>
        ) : null}
      </dialog>

      {/* Переименование типа. */}
      <dialog
        ref={renameRef}
        className="client-modal sd-confirm"
        aria-labelledby="sd-type-rename-title"
        onCancel={(event) => {
          event.preventDefault();
          setRenameOpen(false);
        }}
      >
        <h2 className="client-modal__title" id="sd-type-rename-title">
          Тип запроса
        </h2>
        <span
          className={`field-error-tip__control${renameError ? ' field-error-tip__control--invalid' : ''}`}
        >
          <input
            className="dictionaries__input"
            value={renameValue}
            onChange={(event) => {
              setRenameValue(event.target.value);
              setRenameError(null);
            }}
            maxLength={100}
            disabled={busy}
          />
          <FieldErrorTip message={renameError} />
        </span>
        <div className="client-form__actions">
          <button type="button" className="client-button client-button--primary" onClick={saveRename} disabled={busy}>
            Сохранить
          </button>
          <button type="button" className="client-button client-button--secondary" onClick={() => setRenameOpen(false)} disabled={busy}>
            Отмена
          </button>
        </div>
      </dialog>

      {/* Удаление статуса. */}
      <dialog
        ref={confirmRef}
        className="client-modal sd-confirm"
        aria-labelledby="sd-status-confirm-title"
        onCancel={(event) => {
          event.preventDefault();
          setConfirmDelete(null);
        }}
      >
        <h2 className="client-modal__title" id="sd-status-confirm-title">
          Удаление
        </h2>
        <p className="sd-confirm__text">Удалить статус «{confirmDelete?.title ?? ''}»?</p>
        <div className="client-form__actions">
          <button type="button" className="client-button client-button--primary" onClick={confirmRemove} disabled={busy}>
            Удалить
          </button>
          <button type="button" className="client-button client-button--secondary" onClick={() => setConfirmDelete(null)} disabled={busy}>
            Отмена
          </button>
        </div>
      </dialog>
    </div>
  );
}



