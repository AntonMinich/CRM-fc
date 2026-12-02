/**
 * Настройки Service Desk: вкладка «Направления» с шаблонами.
 * Доступна только администратору раздела (проверка на сервере).
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import {
  ServiceDeskApiError,
  createServiceDeskDirection,
  createServiceDeskTemplate,
  deleteServiceDeskDirection,
  deleteServiceDeskTemplate,
  fetchServiceDeskDirections,
  reorderServiceDeskDirections,
  reorderServiceDeskTemplates,
  updateServiceDeskDirection,
  updateServiceDeskTemplate,
} from '../../api/serviceDeskApi';
import { DIRECTION_ICONS, DirectionIcon } from '../../config/directionIcons';
import type { ServiceDeskDirection } from '../../types';
import './SettingsPanel.css';

type Status = 'loading' | 'ready' | 'error';

/** Открытая форма направления: null — форма закрыта. */
interface DirectionForm {
  id: string | null;
  title: string;
  description: string;
  icon: string;
}

export function SettingsPanel() {
  const [directions, setDirections] = useState<ServiceDeskDirection[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [selectedId, setSelectedId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState<DirectionForm | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  /** Подтверждение удаления: направление или шаблон. */
  const [confirmDelete, setConfirmDelete] = useState<
    { kind: 'direction' | 'template'; id: string; title: string } | null
  >(null);
  const confirmRef = useRef<HTMLDialogElement | null>(null);
  /** Поле переименования шаблона: текст выделяется при входе в правку. */
  const renameRef = useRef<HTMLInputElement | null>(null);
  const [newTemplate, setNewTemplate] = useState('');
  const [templateErrors, setTemplateErrors] = useState<Record<string, string>>({});
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editingTemplateTitle, setEditingTemplateTitle] = useState('');

  /** Перетаскивание: направление и шаблон. */
  const [dragDirectionId, setDragDirectionId] = useState<string | null>(null);
  const [dragTemplateId, setDragTemplateId] = useState<string | null>(null);

  const reload = useCallback(async (signal?: AbortSignal) => {
    setStatus('loading');
    try {
      const list = await fetchServiceDeskDirections({ settings: true }, signal);
      if (signal?.aborted) return;
      setDirections(list);
      setSelectedId((previous) => previous || (list[0]?.id ?? ''));
      setStatus('ready');
    } catch {
      if (signal?.aborted) return;
      setDirections([]);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void reload(controller.signal);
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

  const selected = directions.find((item) => item.id === selectedId) ?? null;
  /** Шаблоны выбранного направления вместе с системным «Иное». */
  const templates = selected?.templates ?? [];

  /** Сохранение направления: создание или правка. */
  const saveDirection = () => {
    if (!form) return;
    const nextErrors: Record<string, string> = {};
    if (form.title.trim() === '') nextErrors.title = 'Введите название';
    setFormErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      icon: form.icon,
    };
    void run(async () => {
      if (form.id) await updateServiceDeskDirection(form.id, payload);
      else await createServiceDeskDirection(payload);
      setForm(null);
    }, 'Не удалось сохранить направление');
  };

  /** Деактивация направления: сервер проверяет наличие заявок. */
  const toggleDirection = (direction: ServiceDeskDirection) => {
    void run(
      () => updateServiceDeskDirection(direction.id, { is_active: !direction.isActive }),
      'Не удалось изменить активность направления',
      'is_active',
    );
  };

  /** Удаление направления вместе с шаблонами: заявки направления запрещают удаление. */
  const confirmRemove = () => {
    const target = confirmDelete;
    if (!target) return;
    void run(async () => {
      if (target.kind === 'direction') {
        await deleteServiceDeskDirection(target.id);
        if (selectedId === target.id) setSelectedId('');
      } else {
        await deleteServiceDeskTemplate(target.id);
      }
      setConfirmDelete(null);
    }, target.kind === 'direction' ? 'Не удалось удалить направление' : 'Не удалось удалить шаблон');
  };

  // Окно подтверждения удаления: открывается и закрывается вместе с выбором.
  useEffect(() => {
    const dialog = confirmRef.current;
    if (!dialog) return;
    if (confirmDelete && !dialog.open) dialog.showModal();
    if (!confirmDelete && dialog.open) dialog.close();
  }, [confirmDelete]);

  // Переименование шаблона: фокус в поле с курсором в конце текста. Выделение
  // не навязывается — сколько символов заменить, пользователь выбирает сам
  // (мышью или Shift+стрелками), полностью выделить можно сочетанием Ctrl+A.
  useEffect(() => {
    if (!editingTemplateId) return;
    const input = renameRef.current;
    if (!input) return;
    input.focus();
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }, [editingTemplateId]);

  /** Перестановка направлений перетаскиванием. */
  const dropDirection = (targetId: string) => {
    const sourceId = dragDirectionId;
    setDragDirectionId(null);
    if (!sourceId || sourceId === targetId) return;
    const ids = directions.map((item) => item.id);
    const from = ids.indexOf(sourceId);
    const to = ids.indexOf(targetId);
    if (from === -1 || to === -1) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    void run(() => reorderServiceDeskDirections(ids), 'Не удалось сохранить порядок');
  };

  /** Добавление шаблона в выбранное направление. */
  const addTemplate = () => {
    if (!selected) return;
    const title = newTemplate.trim();
    if (title === '') {
      setTemplateErrors({ title: 'Введите название' });
      return;
    }
    setTemplateErrors({});
    void run(async () => {
      await createServiceDeskTemplate(selected.id, title);
      setNewTemplate('');
    }, 'Не удалось добавить шаблон');
  };

  /** Переименование шаблона. */
  const saveTemplateTitle = (id: string) => {
    const title = editingTemplateTitle.trim();
    if (title === '') {
      setTemplateErrors({ title: 'Введите название' });
      return;
    }
    setTemplateErrors({});
    void run(async () => {
      await updateServiceDeskTemplate(id, { title });
      setEditingTemplateId(null);
    }, 'Не удалось переименовать шаблон');
  };

  /** Активация и деактивация шаблона: строки не удаляются. */
  const toggleTemplate = (id: string, isActive: boolean) => {
    void run(
      () => updateServiceDeskTemplate(id, { is_active: !isActive }),
      'Не удалось изменить активность шаблона',
    );
  };

  /** Перестановка шаблонов: системный «Иное» в перестановке не участвует. */
  const dropTemplate = (targetId: string) => {
    const sourceId = dragTemplateId;
    setDragTemplateId(null);
    if (!selected || !sourceId || sourceId === targetId) return;
    const ids = templates.filter((item) => !item.system).map((item) => item.id ?? '');
    const from = ids.indexOf(sourceId);
    const to = ids.indexOf(targetId);
    if (from === -1 || to === -1) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    void run(() => reorderServiceDeskTemplates(selected.id, ids), 'Не удалось сохранить порядок');
  };

  return (
    <div className="sd-settings">
      {error ? (
        <p className="dictionaries__error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="sd-settings__top">
        <button
          type="button"
          className="dictionaries__button dictionaries__button--ghost"
          onClick={() => {
            setFormErrors({});
            setForm({ id: null, title: '', description: '', icon: 'info' });
          }}
          disabled={busy}
        >
          Создать направление
        </button>
      </div>

      {form ? (
        <div className="sd-settings__form">
          <span
            className={`field-error-tip__control sd-settings__half${
              formErrors.title ? ' field-error-tip__control--invalid' : ''
            }`}
          >
            <input
              className="dictionaries__input sd-settings__title-input"
              value={form.title}
              onChange={(event) => {
                setForm({ ...form, title: event.target.value });
                setFormErrors({});
              }}
              placeholder="Название направления"
              aria-label="Название направления"
              maxLength={100}
              disabled={busy}
            />
            <FieldErrorTip message={formErrors.title ?? null} />
          </span>
          <input
            className="dictionaries__input sd-settings__half"
            value={form.description}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
            placeholder="Описание"
            aria-label="Описание направления"
            maxLength={300}
            disabled={busy}
          />
          <div className="sd-settings__icons" role="group" aria-label="Иконка направления">
            {DIRECTION_ICONS.map((item) => (
              <button
                key={item.key}
                type="button"
                className={`sd-settings__icon-button${
                  form.icon === item.key ? ' sd-settings__icon-button--active' : ''
                }`}
                title={item.label}
                aria-label={item.label}
                aria-pressed={form.icon === item.key}
                onClick={() => setForm({ ...form, icon: item.key })}
                disabled={busy}
              >
                {item.render()}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="dictionaries__button"
            onClick={saveDirection}
            disabled={busy}
          >
            Сохранить
          </button>
          <button
            type="button"
            className="dictionaries__button dictionaries__button--ghost"
            onClick={() => setForm(null)}
            disabled={busy}
          >
            Отмена
          </button>
        </div>
      ) : null}
      {status === 'loading' ? <p className="dictionaries__state">Загрузка…</p> : null}
      {status === 'error' ? (
        <p className="dictionaries__state">Не удалось загрузить справочники</p>
      ) : null}

      <div className="sd-settings__lists">
        <section className="sd-settings__column" aria-label="Направления">
          <h3 className="sd-settings__heading">Направления</h3>
          <ul className="sd-settings__list">
            {directions.map((direction) => (
              <li
                key={direction.id}
                className={`sd-settings__row${
                  direction.isActive ? '' : ' sd-settings__row--inactive'
                }${direction.id === selectedId ? ' sd-settings__row--active' : ''}`}
                onDragOver={(event) => event.preventDefault()}
                onDrop={() => dropDirection(direction.id)}
                onClick={() => setSelectedId(direction.id)}
              >
                {/* Перетаскивание только за значок: текст и поля строки не «утаскиваются». */}
                <span
                  className="sd-settings__drag"
                  draggable={!busy}
                  onDragStart={() => setDragDirectionId(direction.id)}
                  onDragEnd={() => setDragDirectionId(null)}
                  title="Перетащите для порядка"
                  aria-hidden="true"
                >
                  ⠿
                </span>
                <span className="sd-settings__icon">
                  <DirectionIcon icon={direction.icon} />
                </span>
                <span className="sd-settings__name">{direction.title}</span>
                <span className="sd-settings__note">Шаблонов: {direction.templateCount}</span>
                <span
                  className={`sd-settings__badge sd-settings__badge--${
                    direction.isActive ? 'active' : 'inactive'
                  }`}
                >
                  {direction.isActive ? 'активный' : 'деактивировано'}
                </span>
                <span className="sd-settings__actions">
                  <button
                    type="button"
                    className="dictionaries__button dictionaries__button--ghost"
                    onClick={(event) => {
                      event.stopPropagation();
                      setFormErrors({});
                      setForm({
                        id: direction.id,
                        title: direction.title,
                        description: direction.description,
                        icon: direction.icon,
                      });
                    }}
                    disabled={busy}
                  >
                    Изменить
                  </button>
                  <button
                    type="button"
                    className="dictionaries__button dictionaries__button--ghost"
                    onClick={(event) => {
                      event.stopPropagation();
                      toggleDirection(direction);
                    }}
                    disabled={busy}
                  >
                    {direction.isActive ? 'Деактивировать' : 'Активировать'}
                  </button>
                  <button
                    type="button"
                    className="sd-settings__remove"
                    title="Удалить направление"
                    aria-label={`Удалить направление: ${direction.title}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      setConfirmDelete({
                        kind: 'direction',
                        id: direction.id,
                        title: direction.title,
                      });
                    }}
                    disabled={busy}
                  >
                    ×
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="sd-settings__column" aria-label="Шаблоны направления">
          <h3 className="sd-settings__heading">
            Шаблоны{selected ? `: ${selected.title}` : ''}
          </h3>

          {selected ? (
            <>
              <div className="sd-settings__add">
                <span
                  className={`field-error-tip__control${
                    templateErrors.title ? ' field-error-tip__control--invalid' : ''
                  }`}
                >
                  <input
                    className="dictionaries__input sd-settings__title-input"
                    value={newTemplate}
                    onChange={(event) => {
                      setNewTemplate(event.target.value);
                      setTemplateErrors({});
                    }}
                    placeholder="Новый шаблон"
                    aria-label="Новый шаблон"
                    maxLength={100}
                    disabled={busy}
                  />
                  <FieldErrorTip message={templateErrors.title ?? null} />
                </span>
                <button
                  type="button"
                  className="dictionaries__button dictionaries__button--ghost"
                  onClick={addTemplate}
                  disabled={busy || newTemplate.trim() === ''}
                >
                  Добавить
                </button>
              </div>

              <ul className="sd-settings__list">
                {templates.map((template) => (
                  <li
                    key={template.id ?? 'other'}
                    className={`sd-settings__row${template.isActive ? '' : ' sd-settings__row--inactive'}`}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={() => {
                      if (template.id) dropTemplate(template.id);
                    }}
                  >
                    {template.system ? (
                      <>
                        <span className="sd-settings__name sd-settings__name--muted">Иное</span>
                        <span className="sd-settings__note">системный пункт</span>
                      </>
                    ) : editingTemplateId === template.id ? (
                      <>
                        <input
                          ref={renameRef}
                          className="dictionaries__input sd-settings__title-input sd-settings__rename"
                          value={editingTemplateTitle}
                          onChange={(event) => {
                            setEditingTemplateTitle(event.target.value);
                            setTemplateErrors({});
                          }}
                          aria-label="Название шаблона"
                          maxLength={100}
                          disabled={busy}
                        />
                        {/* Кнопки той же ширины, что «Переименовать»: строка не «прыгает». */}
                        <span className="sd-settings__actions">
                          <button
                            type="button"
                            className="dictionaries__button"
                            onClick={() => saveTemplateTitle(template.id ?? '')}
                            disabled={busy}
                          >
                            Сохранить
                          </button>
                          <button
                            type="button"
                            className="dictionaries__button dictionaries__button--ghost"
                            onClick={() => setEditingTemplateId(null)}
                            disabled={busy}
                          >
                            Отмена
                          </button>
                          <button
                            type="button"
                            className="sd-settings__remove"
                            title="Удалить шаблон"
                            aria-label={`Удалить шаблон: ${template.title}`}
                            onClick={() =>
                              setConfirmDelete({
                                kind: 'template',
                                id: template.id ?? '',
                                title: template.title,
                              })
                            }
                            disabled={busy}
                          >
                            ×
                          </button>
                        </span>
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
                        <span
                          className={`sd-settings__badge sd-settings__badge--${
                            template.isActive ? 'active' : 'inactive'
                          }`}
                        >
                          {template.isActive ? 'активный' : 'деактивировано'}
                        </span>
                        <span className="sd-settings__actions">
                          <button
                            type="button"
                            className="dictionaries__button dictionaries__button--ghost"
                            onClick={() => {
                              setTemplateErrors({});
                              setEditingTemplateId(template.id);
                              setEditingTemplateTitle(template.title);
                            }}
                            disabled={busy}
                          >
                            Переименовать
                          </button>
                          <button
                            type="button"
                            className="dictionaries__button dictionaries__button--ghost"
                            onClick={() => toggleTemplate(template.id ?? '', template.isActive)}
                            disabled={busy}
                          >
                            {template.isActive ? 'Деактивировать' : 'Активировать'}
                          </button>
                          <button
                            type="button"
                            className="sd-settings__remove"
                            title="Удалить шаблон"
                            aria-label={`Удалить шаблон: ${template.title}`}
                            onClick={() =>
                              setConfirmDelete({
                                kind: 'template',
                                id: template.id ?? '',
                                title: template.title,
                              })
                            }
                            disabled={busy}
                          >
                            ×
                          </button>
                        </span>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="dictionaries__state">Выберите направление</p>
          )}
        </section>
      </div>

      {/* Подтверждение удаления — окно по центру экрана. */}
      <dialog
        ref={confirmRef}
        className="client-modal sd-confirm"
        aria-labelledby="sd-confirm-title"
        onCancel={(event) => {
          event.preventDefault();
          setConfirmDelete(null);
        }}
      >
        <h2 className="client-modal__title" id="sd-confirm-title">
          Удаление
        </h2>
        <p className="sd-confirm__text">
          {confirmDelete?.kind === 'direction'
            ? `Удалить направление «${confirmDelete.title}»?`
            : `Удалить шаблон «${confirmDelete?.title ?? ''}»?`}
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
    </div>
  );

}
