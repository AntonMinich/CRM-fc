/**
 * Подвкладка «Типы запросов»: справочник типов запросов Service Desk.
 * Строка оформлена как строка направления: перетаскивание, название,
 * счётчик шаблонов и три иконки — переключатель, карандаш, корзина.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import {
  ServiceDeskApiError,
  createServiceDeskRequestType,
  deleteServiceDeskRequestType,
  deleteServiceDeskTemplate,
  fetchServiceDeskDirections,
  fetchServiceDeskRequestTypes,
  reorderServiceDeskRequestTypes,
  updateServiceDeskRequestType,
  updateServiceDeskTemplate,
} from '../../api/serviceDeskApi';
import type { ServiceDeskDirection, ServiceDeskRequestType } from '../../types';
import { PlusIcon, TrashIcon } from '../SettingsPanel/panelIcons';
import { RowActions } from '../SettingsPanel/RowActions';

type Status = 'loading' | 'ready' | 'error';

/** Открытая форма типа запроса: null — форма закрыта. */
interface TypeForm {
  id: string | null;
  title: string;
}

/** Подсказка недоступной корзины: тип используется в шаблонах. */
const IN_USE_HINT = 'Нельзя удалить: используется в шаблонах. Можно деактивировать';

export function RequestTypesPanel() {
  const navigate = useNavigate();
  const [types, setTypes] = useState<ServiceDeskRequestType[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState<TypeForm | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const formRef = useRef<HTMLDialogElement | null>(null);
  /** Подтверждение удаления: тип запроса или шаблон. */
  const [confirmDelete, setConfirmDelete] = useState<
    { kind: 'type' | 'template'; id: string; title: string } | null
  >(null);
  const confirmRef = useRef<HTMLDialogElement | null>(null);
  const [dragTypeId, setDragTypeId] = useState<string | null>(null);

  /** Направления и добавление шаблона из формы типа. */
  const [directions, setDirections] = useState<ServiceDeskDirection[]>([]);
  const [addTemplateOpen, setAddTemplateOpen] = useState(false);
  const [newTemplateDirection, setNewTemplateDirection] = useState('');
  const [newTemplateId, setNewTemplateId] = useState('');
  const [addTemplateError, setAddTemplateError] = useState<string | null>(null);

  const reload = useCallback(async (signal?: AbortSignal) => {
    setStatus('loading');
    try {
      const list = await fetchServiceDeskRequestTypes({ settings: true }, signal);
      if (signal?.aborted) return;
      setTypes(list);
      setStatus('ready');
    } catch {
      if (signal?.aborted) return;
      setTypes([]);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void reload(controller.signal);
    // Направления нужны для добавления шаблона из формы типа.
    void fetchServiceDeskDirections({ settings: true }, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setDirections(list);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [reload]);

  const run = (action: () => Promise<unknown>, fallback: string, fieldKey = 'title') => {
    setBusy(true);
    setError(null);
    void action()
      .then(() => reload())
      .catch((caught) => {
        const fieldMessage =
          caught instanceof ServiceDeskApiError ? caught.fieldErrors?.[fieldKey] : null;
        setError(fieldMessage ?? (caught instanceof Error ? caught.message : fallback));
      })
      .finally(() => setBusy(false));
  };

  /** Сохранение типа: создание или правка. */
  const saveType = () => {
    if (!form) return;
    const title = form.title.trim();
    const nextErrors: Record<string, string> = {};
    if (title === '') nextErrors.title = 'Укажите название';
    setFormErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    void run(async () => {
      if (form.id) await updateServiceDeskRequestType(form.id, { title });
      else await createServiceDeskRequestType({ title });
      setForm(null);
    }, 'Не удалось сохранить тип запроса');
  };

  /** Активация и деактивация типа: строки не удаляются. */
  const toggleType = (type: ServiceDeskRequestType) => {
    void run(
      () => updateServiceDeskRequestType(type.id, { is_active: !type.isActive }),
      'Не удалось изменить активность типа',
      'is_active',
    );
  };

  /** Удаление типа или шаблона: сервер повторно проверяет использование. */
  const confirmRemove = () => {
    const target = confirmDelete;
    if (!target) return;
    void run(async () => {
      if (target.kind === 'type') await deleteServiceDeskRequestType(target.id);
      else await deleteServiceDeskTemplate(target.id);
      setConfirmDelete(null);
    }, target.kind === 'type' ? 'Не удалось удалить тип запроса' : 'Не удалось удалить шаблон');
  };

  /** Назначение текущего типа выбранному шаблону направления. */
  const addTemplate = () => {
    const templateId = newTemplateId;
    const typeId = form?.id;
    if (newTemplateDirection === '' || templateId === '' || !typeId) {
      setAddTemplateError('Выберите направление и шаблон');
      return;
    }
    setAddTemplateError(null);
    void run(async () => {
      await updateServiceDeskTemplate(templateId, { requestTypeId: typeId });
      setNewTemplateId('');
      setAddTemplateOpen(false);
    }, 'Не удалось добавить шаблон');
  };

  // Окно типа запроса: открывается и закрывается вместе с формой.
  useEffect(() => {
    const dialog = formRef.current;
    if (!dialog) return;
    if (form && !dialog.open) dialog.showModal();
    if (!form && dialog.open) dialog.close();
  }, [form]);

  // Окно подтверждения удаления: открывается и закрывается вместе с выбором.
  useEffect(() => {
    const dialog = confirmRef.current;
    if (!dialog) return;
    if (confirmDelete && !dialog.open) dialog.showModal();
    if (!confirmDelete && dialog.open) dialog.close();
  }, [confirmDelete]);

  /** Перестановка типов перетаскиванием. */
  const dropType = (targetId: string) => {
    const sourceId = dragTypeId;
    setDragTypeId(null);
    if (!sourceId || sourceId === targetId) return;
    const ids = types.map((item) => item.id);
    const from = ids.indexOf(sourceId);
    const to = ids.indexOf(targetId);
    if (from === -1 || to === -1) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    void run(() => reorderServiceDeskRequestTypes(ids), 'Не удалось сохранить порядок');
  };

  /** Шаблоны типа, открытого в форме: для справки с переходом. */
  const editingTemplates = form?.id
    ? types.find((item) => item.id === form.id)?.templates ?? []
    : [];

  /** Шаблоны выбранного направления: для поля «Название шаблона». */
  const directionTemplates = newTemplateDirection
    ? (directions.find((item) => item.id === newTemplateDirection)?.templates ?? []).filter(
        (template) => !template.system,
      )
    : [];

  return (
    <>
      {error ? (
        <p className="dictionaries__error" role="alert">
          {error}
        </p>
      ) : null}

      {status === 'loading' ? <p className="dictionaries__state">Загрузка…</p> : null}
      {status === 'error' ? (
        <p className="dictionaries__state">Не удалось загрузить справочники</p>
      ) : null}

      <section className="sd-settings__column" aria-label="Типы запросов">
        <h3 className="sd-settings__heading">
          Типы запросов
          <button
            type="button"
            className="sd-icon-button sd-icon-button--add"
            title="Добавить тип запроса"
            aria-label="Добавить тип запроса"
            onClick={() => {
              setFormErrors({});
              setAddTemplateOpen(false);
              setForm({ id: null, title: '' });
            }}
            disabled={busy}
          >
            <PlusIcon />
          </button>
        </h3>
        <ul className="sd-settings__list">
          {types.map((type) => (
            <li
              key={type.id}
              className={`sd-settings__row${type.isActive ? '' : ' sd-settings__row--inactive'}`}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => dropType(type.id)}
            >
              {/* Перетаскивание только за значок: текст строки не «утаскивается». */}
              <span
                className="sd-settings__drag"
                draggable={!busy}
                onDragStart={() => setDragTypeId(type.id)}
                onDragEnd={() => setDragTypeId(null)}
                title="Перетащите для порядка"
                aria-hidden="true"
              >
                ⠿
              </span>
              <span className="sd-settings__name">{type.title}</span>
              {type.isActive ? null : (
                <span className="sd-settings__note sd-settings__note--inactive">неактивно</span>
              )}
              <span className="sd-settings__note">Шаблонов: {type.templateCount}</span>
              <span className="sd-row-actions-wrap">
                <RowActions
                  isActive={type.isActive}
                  editLabel="Изменить"
                  deleteLabel={`тип запроса «${type.title}»`}
                  onToggle={() => toggleType(type)}
                  onEdit={() => {
                    setFormErrors({});
                    setAddTemplateOpen(false);
                    setForm({ id: type.id, title: type.title });
                  }}
                  onDelete={() => setConfirmDelete({ kind: 'type', id: type.id, title: type.title })}
                  deleteDisabled={type.templateCount > 0}
                  deleteTitle={IN_USE_HINT}
                  disabled={busy}
                />
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* Окно типа запроса: создание и правка со списком шаблонов. */}
      <dialog
        ref={formRef}
        className="client-modal sd-confirm"
        aria-labelledby="sd-type-form-title"
        onCancel={(event) => {
          event.preventDefault();
          setForm(null);
        }}
      >
        <h2 className="client-modal__title" id="sd-type-form-title">
          {form?.id ? 'Тип запроса' : 'Новый тип запроса'}
        </h2>
        <span
          className={`field-error-tip__control${
            formErrors.title ? ' field-error-tip__control--invalid' : ''
          }`}
        >
          <input
            className="dictionaries__input"
            value={form?.title ?? ''}
            onChange={(event) => {
              if (!form) return;
              setForm({ ...form, title: event.target.value });
              setFormErrors({});
            }}
            placeholder="Название типа запроса"
            aria-label="Название типа запроса"
            maxLength={100}
            disabled={busy}
          />
          <FieldErrorTip message={formErrors.title ?? null} />
        </span>

        {form?.id ? (
          <div className="sd-type-templates">
            <div className="sd-type-templates__heading">
              <span className="sd-type-templates__label">Шаблоны</span>
              <button
                type="button"
                className="sd-icon-button sd-icon-button--add"
                title="Добавить шаблон"
                aria-label="Добавить шаблон"
                onClick={() => {
                  setNewTemplateDirection('');
                  setNewTemplateId('');
                  setAddTemplateError(null);
                  setAddTemplateOpen(true);
                }}
                disabled={busy}
              >
                <PlusIcon />
              </button>
            </div>
            {editingTemplates.length > 0 ? (
              <ul className="sd-type-templates__list">
                {editingTemplates.map((template) => (
                  <li key={template.id} className="sd-type-templates__row">
                    <button
                      type="button"
                      className="sd-type-templates__link"
                      onClick={() =>
                        navigate(`/service-desk/directions/${encodeURIComponent(template.directionId)}`)
                      }
                    >
                      {template.title}
                      <span className="sd-type-templates__direction">
                        {' '}
                        — {template.directionTitle}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="sd-icon-button sd-icon-button--danger"
                      title="Удалить"
                      aria-label={`Удалить шаблон «${template.title}»`}
                      onClick={() =>
                        setConfirmDelete({
                          kind: 'template',
                          id: template.id,
                          title: template.title,
                        })
                      }
                      disabled={busy}
                    >
                      <TrashIcon />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="sd-confirm__text">Тип пока не используется в шаблонах</p>
            )}

            {addTemplateOpen ? (
              <div className="sd-type-templates__add">
                <label className="sd-template__field">
                  <span className="sd-template__label">Направление</span>
                  <select
                    className="dictionaries__input sd-template__select"
                    value={newTemplateDirection}
                    onChange={(event) => {
                      setNewTemplateDirection(event.target.value);
                      setNewTemplateId('');
                      setAddTemplateError(null);
                    }}
                    aria-label="Направление"
                    disabled={busy}
                  >
                    <option value="">Выберите направление</option>
                    {directions
                      .filter((direction) => direction.isActive)
                      .map((direction) => (
                        <option key={direction.id} value={direction.id}>
                          {direction.title}
                        </option>
                      ))}
                  </select>
                </label>
                {newTemplateDirection !== '' ? (
                  <label className="sd-template__field">
                    <span className="sd-template__label">Название шаблона</span>
                    <select
                      className="dictionaries__input sd-template__select"
                      value={newTemplateId}
                      onChange={(event) => {
                        setNewTemplateId(event.target.value);
                        setAddTemplateError(null);
                      }}
                      aria-label="Название шаблона"
                      disabled={busy}
                    >
                      <option value="">Выберите шаблон</option>
                      {directionTemplates.map((template) => (
                        <option key={template.id ?? template.title} value={template.id ?? ''}>
                          {template.title}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                {addTemplateError ? (
                  <p className="dictionaries__error" role="alert">
                    {addTemplateError}
                  </p>
                ) : null}
                <div className="sd-type-templates__add-actions">
                  <button
                    type="button"
                    className="client-button client-button--primary"
                    onClick={addTemplate}
                    disabled={busy}
                  >
                    Добавить
                  </button>
                  <button
                    type="button"
                    className="client-button client-button--secondary"
                    onClick={() => setAddTemplateOpen(false)}
                    disabled={busy}
                  >
                    Отмена
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="client-form__actions">
          <button
            type="button"
            className="client-button client-button--primary"
            onClick={saveType}
            disabled={busy}
          >
            Сохранить
          </button>
          <button
            type="button"
            className="client-button client-button--secondary"
            onClick={() => setForm(null)}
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
        aria-labelledby="sd-request-type-confirm-title"
        onCancel={(event) => {
          event.preventDefault();
          setConfirmDelete(null);
        }}
      >
        <h2 className="client-modal__title" id="sd-request-type-confirm-title">
          Удаление
        </h2>
        <p className="sd-confirm__text">
          {confirmDelete?.kind === 'template'
            ? `Удалить шаблон «${confirmDelete.title}»?`
            : 'Удалить тип запроса? Это действие нельзя отменить'}
        </p>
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
    </>
  );
}

