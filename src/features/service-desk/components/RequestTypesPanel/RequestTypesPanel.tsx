/**
 * Подвкладка «Типы запросов»: справочник типов запросов Service Desk.
 * Строка оформлена как строка направления: перетаскивание, название,
 * счётчик шаблонов и три иконки — переключатель, карандаш, корзина.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import {
  ServiceDeskApiError,
  createServiceDeskRequestType,
  deleteServiceDeskRequestType,
  fetchServiceDeskRequestTypes,
  reorderServiceDeskRequestTypes,
  updateServiceDeskRequestType,
} from '../../api/serviceDeskApi';
import type { ServiceDeskRequestType } from '../../types';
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
  const [types, setTypes] = useState<ServiceDeskRequestType[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState<TypeForm | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; title: string } | null>(null);
  const confirmRef = useRef<HTMLDialogElement | null>(null);
  const [dragTypeId, setDragTypeId] = useState<string | null>(null);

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

  /** Удаление типа: сервер повторно проверяет использование в шаблонах. */
  const confirmRemove = () => {
    const target = confirmDelete;
    if (!target) return;
    void run(async () => {
      await deleteServiceDeskRequestType(target.id);
      setConfirmDelete(null);
    }, 'Не удалось удалить тип запроса');
  };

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

  return (
    <>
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
            setForm({ id: null, title: '' });
          }}
          disabled={busy}
        >
          Создать тип запроса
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
              placeholder="Название типа запроса"
              aria-label="Название типа запроса"
              maxLength={100}
              disabled={busy}
            />
            <FieldErrorTip message={formErrors.title ?? null} />
          </span>
          <button type="button" className="dictionaries__button" onClick={saveType} disabled={busy}>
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

      <section className="sd-settings__column" aria-label="Типы запросов">
        <h3 className="sd-settings__heading">Типы запросов</h3>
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
                    setForm({ id: type.id, title: type.title });
                  }}
                  onDelete={() => setConfirmDelete({ id: type.id, title: type.title })}
                  deleteDisabled={type.templateCount > 0}
                  deleteTitle={IN_USE_HINT}
                  disabled={busy}
                />
              </span>
            </li>
          ))}
        </ul>
      </section>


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
        <p className="sd-confirm__text">Удалить тип запроса? Это действие нельзя отменить</p>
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

