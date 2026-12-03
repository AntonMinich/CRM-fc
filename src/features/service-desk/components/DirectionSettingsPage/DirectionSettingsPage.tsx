/**
 * Страница направления внутри «Настройки Service Desk»: параметры направления
 * и блок шаблонов. Открывается по прямому адресу /service-desk/directions/{id}.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import {
  ServiceDeskApiError,
  createServiceDeskTemplate,
  deleteServiceDeskTemplate,
  fetchServiceDeskDirections,
  fetchServiceDeskRequestTypes,
  reorderServiceDeskTemplates,
  updateServiceDeskDirection,
  updateServiceDeskTemplate,
} from '../../api/serviceDeskApi';
import type { ServiceDeskDirection, ServiceDeskRequestType } from '../../types';
import { DirectionFields } from '../DirectionFields/DirectionFields';
import { PencilIcon, PlusIcon } from '../SettingsPanel/panelIcons';
import { RowActions } from '../SettingsPanel/RowActions';

type Status = 'loading' | 'ready' | 'error';

/** Параметры направления: название, описание и иконка. */
interface DirectionParams {
  title: string;
  description: string;
  icon: string;
}

/** Открытая форма шаблона: null — окно закрыто. */
interface TemplateForm {
  id: string;
  title: string;
  requestTypeId: string;
}

export function DirectionSettingsPage({ directionId }: { directionId: string }) {
  const navigate = useNavigate();
  const [direction, setDirection] = useState<ServiceDeskDirection | null>(null);
  const [requestTypes, setRequestTypes] = useState<ServiceDeskRequestType[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [params, setParams] = useState<DirectionParams>({ title: '', description: '', icon: 'info' });
  const [paramsErrors, setParamsErrors] = useState<Record<string, string>>({});
  const [paramsOpen, setParamsOpen] = useState(false);
  const paramsRef = useRef<HTMLDialogElement | null>(null);

  const [templateForm, setTemplateForm] = useState<TemplateForm | null>(null);
  const [templateErrors, setTemplateErrors] = useState<Record<string, string>>({});
  const templateRef = useRef<HTMLDialogElement | null>(null);

  const [confirmDelete, setConfirmDelete] = useState<{ id: string; title: string } | null>(null);
  const confirmRef = useRef<HTMLDialogElement | null>(null);

  /** Окно добавления шаблона: кнопка «+» в заголовке блока «Шаблоны». */
  const [addOpen, setAddOpen] = useState(false);
  const addRef = useRef<HTMLDialogElement | null>(null);
  const addInputRef = useRef<HTMLInputElement | null>(null);
  const [newTemplate, setNewTemplate] = useState('');
  const [newTemplateType, setNewTemplateType] = useState('');
  const [addErrors, setAddErrors] = useState<Record<string, string>>({});

  const [dragTemplateId, setDragTemplateId] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setStatus('loading');
      try {
        const list = await fetchServiceDeskDirections({ settings: true }, signal);
        if (signal?.aborted) return;
        const found = list.find((item) => item.id === directionId) ?? null;
        setDirection(found);
        if (found) setParams({ title: found.title, description: found.description, icon: found.icon });
        setStatus('ready');
      } catch {
        if (signal?.aborted) return;
        setDirection(null);
        setStatus('error');
        return;
      }
      // Справочник типов запросов грузится отдельно: его сбой не скрывает шаблоны.
      try {
        const types = await fetchServiceDeskRequestTypes({ settings: true }, signal);
        if (!signal?.aborted) setRequestTypes(types);
      } catch {
        if (!signal?.aborted) setRequestTypes([]);
      }
    },
    [directionId],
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

  /** Открытие окна параметров: значения берутся из текущего направления. */
  const openParams = () => {
    if (!direction) return;
    setParams({ title: direction.title, description: direction.description, icon: direction.icon });
    setParamsErrors({});
    setParamsOpen(true);
  };

  /** Сохранение параметров направления: окно закрывается при успехе. */
  const saveParams = () => {
    if (!direction) return;
    const nextErrors: Record<string, string> = {};
    if (params.title.trim() === '') nextErrors.title = 'Введите название';
    setParamsErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    void run(async () => {
      await updateServiceDeskDirection(direction.id, {
        title: params.title.trim(),
        description: params.description.trim(),
        icon: params.icon,
      });
      setParamsOpen(false);
    }, 'Не удалось сохранить направление');
  };

  /** Сохранение шаблона: название и тип запроса. */
  const saveTemplate = () => {
    if (!templateForm) return;
    const title = templateForm.title.trim();
    const nextErrors: Record<string, string> = {};
    if (title === '') nextErrors.title = 'Укажите название';
    setTemplateErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    void run(async () => {
      await updateServiceDeskTemplate(templateForm.id, {
        title,
        requestTypeId: templateForm.requestTypeId === '' ? null : templateForm.requestTypeId,
      });
      setTemplateForm(null);
    }, 'Не удалось сохранить шаблон');
  };

  /** Добавление шаблона в направление. */
  const addTemplate = () => {
    if (!direction) return;
    const title = newTemplate.trim();
    if (title === '') {
      setAddErrors({ title: 'Введите название' });
      return;
    }
    setAddErrors({});
    void run(async () => {
      await createServiceDeskTemplate(
        direction.id,
        title,
        newTemplateType === '' ? null : newTemplateType,
      );
      setNewTemplate('');
      setNewTemplateType('');
      setAddOpen(false);
    }, 'Не удалось добавить шаблон');
  };

  /** Активация и деактивация шаблона: строки не удаляются. */
  const toggleTemplate = (id: string, isActive: boolean) => {
    void run(
      () => updateServiceDeskTemplate(id, { is_active: !isActive }),
      'Не удалось изменить активность шаблона',
    );
  };

  /** Удаление шаблона направления. */
  const confirmRemove = () => {
    const target = confirmDelete;
    if (!target) return;
    void run(async () => {
      await deleteServiceDeskTemplate(target.id);
      setConfirmDelete(null);
    }, 'Не удалось удалить шаблон');
  };

  /** Перестановка шаблонов: системный «Иное» в перестановке не участвует. */
  const dropTemplate = (targetId: string) => {
    const sourceId = dragTemplateId;
    setDragTemplateId(null);
    if (!direction || !sourceId || sourceId === targetId) return;
    const ids = direction.templates.filter((item) => !item.system).map((item) => item.id ?? '');
    const from = ids.indexOf(sourceId);
    const to = ids.indexOf(targetId);
    if (from === -1 || to === -1) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    void run(() => reorderServiceDeskTemplates(direction.id, ids), 'Не удалось сохранить порядок');
  };

  // Окно параметров направления: открывается и закрывается вместе с формой.
  useEffect(() => {
    const dialog = paramsRef.current;
    if (!dialog) return;
    if (paramsOpen && !dialog.open) dialog.showModal();
    if (!paramsOpen && dialog.open) dialog.close();
  }, [paramsOpen]);

  // Окно шаблона: открывается и закрывается вместе с выбором строки.
  useEffect(() => {
    const dialog = templateRef.current;
    if (!dialog) return;
    if (templateForm && !dialog.open) dialog.showModal();
    if (!templateForm && dialog.open) dialog.close();
  }, [templateForm]);

  // Окно подтверждения удаления: открывается и закрывается вместе с выбором.
  useEffect(() => {
    const dialog = confirmRef.current;
    if (!dialog) return;
    if (confirmDelete && !dialog.open) dialog.showModal();
    if (!confirmDelete && dialog.open) dialog.close();
  }, [confirmDelete]);

  // Окно добавления шаблона: открытие, закрытие и фокус в поле названия.
  useEffect(() => {
    const dialog = addRef.current;
    if (!dialog) return;
    if (addOpen && !dialog.open) dialog.showModal();
    if (!addOpen && dialog.open) dialog.close();
  }, [addOpen]);

  useEffect(() => {
    if (addOpen) addInputRef.current?.focus();
  }, [addOpen]);

  /** Открытие окна шаблона для строки списка. */
  const openTemplate = (id: string, title: string, requestTypeId: string | null) => {
    setTemplateErrors({});
    setTemplateForm({ id, title, requestTypeId: requestTypeId ?? '' });
  };

  /** Варианты типа запроса: активные плюс назначенный неактивный. */
  const templateTypeOptions = (currentId: string): ServiceDeskRequestType[] => {
    const active = requestTypes.filter((item) => item.isActive);
    if (currentId && !active.some((item) => item.id === currentId)) {
      const current = requestTypes.find((item) => item.id === currentId);
      if (current) return [...active, current];
    }
    return active;
  };


  return (
    <div className="sd-direction">
      <button type="button" className="sd-direction__back" onClick={() => navigate('/service-desk')}>
        ‹ Направления
      </button>
      <div className="sd-direction__header">
        <h2 className="sd-direction__title">{direction ? direction.title : 'Направление'}</h2>
        {direction ? (
          <button
            type="button"
            className="sd-icon-button"
            title="Изменить"
            aria-label="Изменить"
            onClick={openParams}
            disabled={busy}
          >
            <PencilIcon />
          </button>
        ) : null}
      </div>

      {error ? (
        <p className="dictionaries__error" role="alert">
          {error}
        </p>
      ) : null}
      {status === 'loading' ? <p className="dictionaries__state">Загрузка…</p> : null}
      {status === 'error' ? (
        <p className="dictionaries__state">Не удалось загрузить направление</p>
      ) : null}

      {direction ? (
        <>
          <section className="sd-direction__templates" aria-label={`Шаблоны: ${direction.title}`}>
            <h3 className="sd-settings__heading">
              Шаблоны: {direction.title}
              <button
                type="button"
                className="sd-icon-button sd-icon-button--add"
                title="Добавить шаблон"
                aria-label="Добавить шаблон"
                onClick={() => {
                  setAddErrors({});
                  setNewTemplate('');
                  setNewTemplateType('');
                  setAddOpen(true);
                }}
                disabled={busy}
              >
                <PlusIcon />
              </button>
            </h3>

            <ul className="sd-settings__list">
              {direction.templates.map((template) => (
                <li
                  key={template.id ?? 'other'}
                  className={`sd-settings__row${
                    template.isActive ? '' : ' sd-settings__row--inactive'
                  }`}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => {
                    if (template.id) dropTemplate(template.id);
                  }}
                  onClick={
                    template.system
                      ? undefined
                      : () =>
                          openTemplate(
                            template.id ?? '',
                            template.title,
                            template.requestTypeId,
                          )
                  }
                >
                  {template.system ? (
                    <>
                      <span className="sd-settings__name sd-settings__name--muted">Иное</span>
                      <span className="sd-settings__note">системный пункт</span>
                    </>
                  ) : (
                    <>
                      <span
                        className="sd-settings__drag"
                        draggable={!busy}
                        onDragStart={() => setDragTemplateId(template.id)}
                        onDragEnd={() => setDragTemplateId(null)}
                        title="Перетащите для порядка"
                        aria-hidden="true"
                      >
                        ⠿
                      </span>
                      <span className="sd-settings__name">{template.title}</span>
                      {/* Клик по кнопкам не открывает окно шаблона. */}
                      <span
                        className="sd-row-actions-wrap"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <RowActions
                          isActive={template.isActive}
                          editLabel="Изменить"
                          deleteLabel={`шаблон «${template.title}»`}
                          onToggle={() => toggleTemplate(template.id ?? '', template.isActive)}
                          onEdit={() =>
                            openTemplate(
                              template.id ?? '',
                              template.title,
                              template.requestTypeId,
                            )
                          }
                          onDelete={() =>
                            setConfirmDelete({
                              id: template.id ?? '',
                              title: template.title,
                            })
                          }
                          disabled={busy}
                        />
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : null}


      {/* Параметры направления — окно по центру экрана. */}
      <dialog
        ref={paramsRef}
        className="client-modal sd-confirm sd-direction-dialog"
        aria-labelledby="sd-direction-params-title"
        onCancel={(event) => {
          event.preventDefault();
          setParamsOpen(false);
        }}
      >
        <h2 className="client-modal__title" id="sd-direction-params-title">
          Направление
        </h2>
        <DirectionFields
          title={params.title}
          description={params.description}
          icon={params.icon}
          titleError={paramsErrors.title ?? null}
          disabled={busy}
          onTitleChange={(value) => {
            setParams({ ...params, title: value });
            setParamsErrors({});
          }}
          onDescriptionChange={(value) => setParams({ ...params, description: value })}
          onIconChange={(icon) => setParams({ ...params, icon })}
        />
        <div className="client-form__actions">
          <button
            type="button"
            className="client-button client-button--primary"
            onClick={saveParams}
            disabled={busy}
          >
            Сохранить
          </button>
          <button
            type="button"
            className="client-button client-button--secondary"
            onClick={() => setParamsOpen(false)}
            disabled={busy}
          >
            Отмена
          </button>
        </div>
      </dialog>

      {/* Окно шаблона: название и тип запроса. */}
      <dialog
        ref={templateRef}
        className="client-modal sd-confirm"
        aria-labelledby="sd-template-title"
        onCancel={(event) => {
          event.preventDefault();
          setTemplateForm(null);
        }}
      >
        <h2 className="client-modal__title" id="sd-template-title">
          Шаблон
        </h2>
        <span
          className={`field-error-tip__control${
            templateErrors.title ? ' field-error-tip__control--invalid' : ''
          }`}
        >
          <input
            className="dictionaries__input"
            value={templateForm?.title ?? ''}
            onChange={(event) => {
              if (!templateForm) return;
              setTemplateForm({ ...templateForm, title: event.target.value });
              setTemplateErrors({});
            }}
            placeholder="Название шаблона"
            aria-label="Название шаблона"
            maxLength={100}
            disabled={busy}
          />
          <FieldErrorTip message={templateErrors.title ?? null} />
        </span>
        <label className="sd-template__field">
          <span className="sd-template__label">Тип запроса</span>
          <select
            className="dictionaries__input sd-template__select"
            value={templateForm?.requestTypeId ?? ''}
            onChange={(event) => {
              if (!templateForm) return;
              setTemplateForm({ ...templateForm, requestTypeId: event.target.value });
            }}
            aria-label="Тип запроса"
            disabled={busy}
          >
            <option value="">Не выбран</option>
            {templateForm
              ? templateTypeOptions(templateForm.requestTypeId).map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.title}
                  </option>
                ))
              : null}
          </select>
        </label>
        <div className="client-form__actions">
          <button
            type="button"
            className="client-button client-button--primary"
            onClick={saveTemplate}
            disabled={busy}
          >
            Сохранить
          </button>
          <button
            type="button"
            className="client-button client-button--secondary"
            onClick={() => setTemplateForm(null)}
            disabled={busy}
          >
            Отмена
          </button>
        </div>
      </dialog>

      {/* Добавление шаблона — окно по центру экрана. */}
      <dialog
        ref={addRef}
        className="client-modal sd-confirm"
        aria-labelledby="sd-add-template-title"
        onCancel={(event) => {
          event.preventDefault();
          setAddOpen(false);
        }}
      >
        <h2 className="client-modal__title" id="sd-add-template-title">
          Новый шаблон
        </h2>
        <p className="sd-confirm__text">Направление: {direction?.title ?? ''}</p>
        <span
          className={`field-error-tip__control${
            addErrors.title ? ' field-error-tip__control--invalid' : ''
          }`}
        >
          <input
            ref={addInputRef}
            className="dictionaries__input"
            value={newTemplate}
            onChange={(event) => {
              setNewTemplate(event.target.value);
              setAddErrors({});
            }}
            placeholder="Название шаблона"
            aria-label="Название нового шаблона"
            maxLength={100}
            disabled={busy}
          />
          <FieldErrorTip message={addErrors.title ?? null} />
        </span>
        <label className="sd-template__field">
          <span className="sd-template__label">Тип запроса</span>
          <select
            className="dictionaries__input sd-template__select"
            value={newTemplateType}
            onChange={(event) => setNewTemplateType(event.target.value)}
            aria-label="Тип запроса"
            disabled={busy}
          >
            <option value="">Не выбран</option>
            {templateTypeOptions(newTemplateType).map((type) => (
              <option key={type.id} value={type.id}>
                {type.title}
              </option>
            ))}
          </select>
        </label>
        <div className="client-form__actions">
          <button
            type="button"
            className="client-button client-button--primary"
            onClick={addTemplate}
            disabled={busy || newTemplate.trim() === ''}
          >
            Добавить
          </button>
          <button
            type="button"
            className="client-button client-button--secondary"
            onClick={() => setAddOpen(false)}
            disabled={busy}
          >
            Отмена
          </button>
        </div>
      </dialog>

      {/* Подтверждение удаления — окно по центру экрана. */}
      <dialog
        ref={confirmRef}
        className="client-modal sd-confirm"
        aria-labelledby="sd-template-confirm-title"
        onCancel={(event) => {
          event.preventDefault();
          setConfirmDelete(null);
        }}
      >
        <h2 className="client-modal__title" id="sd-template-confirm-title">
          Удаление
        </h2>
        <p className="sd-confirm__text">Удалить шаблон «{confirmDelete?.title ?? ''}»?</p>
        <div className="client-form__actions">
          <button
            type="button"
            className="client-button client-button--primary"
            onClick={confirmRemove}
            disabled={busy}
          >
            Удалить
          </button>
          <button
            type="button"
            className="client-button client-button--secondary"
            onClick={() => setConfirmDelete(null)}
            disabled={busy}
          >
            Отмена
          </button>
        </div>
      </dialog>
    </div>
  );
}

