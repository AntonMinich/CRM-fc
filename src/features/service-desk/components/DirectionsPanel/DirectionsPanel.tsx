/**
 * Подвкладка «Направления»: список направлений и создание.
 * Карандаш строки открывает страницу направления, а не окно правки.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import {
  ServiceDeskApiError,
  createServiceDeskDirection,
  deleteServiceDeskDirection,
  fetchServiceDeskDirections,
  reorderServiceDeskDirections,
  updateServiceDeskDirection,
} from '../../api/serviceDeskApi';
import { DirectionIcon } from '../../config/directionIcons';
import type { ServiceDeskDirection } from '../../types';
import { DirectionFields } from '../DirectionFields/DirectionFields';
import { PlusIcon } from '../SettingsPanel/panelIcons';
import { RowActions } from '../SettingsPanel/RowActions';

type Status = 'loading' | 'ready' | 'error';

/** Открытая форма направления: null — форма закрыта. */
interface DirectionForm {
  id: string | null;
  title: string;
  description: string;
  icon: string;
}

export function DirectionsPanel() {
  const navigate = useNavigate();
  const [directions, setDirections] = useState<ServiceDeskDirection[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState<DirectionForm | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const formRef = useRef<HTMLDialogElement | null>(null);
  /** Подтверждение удаления направления. */
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; title: string } | null>(null);
  const confirmRef = useRef<HTMLDialogElement | null>(null);
  const [dragDirectionId, setDragDirectionId] = useState<string | null>(null);

  const reload = useCallback(async (signal?: AbortSignal) => {
    setStatus('loading');
    try {
      const list = await fetchServiceDeskDirections({ settings: true }, signal);
      if (signal?.aborted) return;
      setDirections(list);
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

  /** Создание направления. */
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
      await createServiceDeskDirection(payload);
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
      await deleteServiceDeskDirection(target.id);
      setConfirmDelete(null);
    }, 'Не удалось удалить направление');
  };

  // Окно направления: открывается и закрывается вместе с формой.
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

      <section className="sd-settings__column" aria-label="Направления">
        <h3 className="sd-settings__heading">
          Направления
          <button
            type="button"
            className="sd-icon-button sd-icon-button--add"
            title="Добавить направление"
            aria-label="Добавить направление"
            onClick={() => {
              setFormErrors({});
              setForm({ id: null, title: '', description: '', icon: 'info' });
            }}
            disabled={busy}
          >
            <PlusIcon />
          </button>
        </h3>
        <ul className="sd-settings__list">
          {directions.map((direction) => (
            <li
              key={direction.id}
              className={`sd-settings__row${
                direction.isActive ? '' : ' sd-settings__row--inactive'
              }`}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => dropDirection(direction.id)}
            >
              {/* Перетаскивание только за значок: текст строки не «утаскивается». */}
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
              <span className="sd-row-actions-wrap">
                <RowActions
                  isActive={direction.isActive}
                  editLabel="Изменить"
                  deleteLabel={`направление «${direction.title}»`}
                  onToggle={() => toggleDirection(direction)}
                  onEdit={() =>
                    navigate(`/service-desk/directions/${encodeURIComponent(direction.id)}`)
                  }
                  onDelete={() =>
                    setConfirmDelete({ id: direction.id, title: direction.title })
                  }
                  disabled={busy}
                />
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* Создание направления — окно по центру экрана. */}
      <dialog
        ref={formRef}
        className="client-modal sd-confirm sd-direction-dialog"
        aria-labelledby="sd-direction-form-title"
        onCancel={(event) => {
          event.preventDefault();
          setForm(null);
        }}
      >
        <h2 className="client-modal__title" id="sd-direction-form-title">
          Новое направление
        </h2>
        {form ? (
          <>
            <DirectionFields
              title={form.title}
              description={form.description}
              icon={form.icon}
              titleError={formErrors.title ?? null}
              disabled={busy}
              onTitleChange={(value) => {
                setForm({ ...form, title: value });
                setFormErrors({});
              }}
              onDescriptionChange={(value) => setForm({ ...form, description: value })}
              onIconChange={(icon) => setForm({ ...form, icon })}
            />
            {error ? (
              <p className="dictionaries__error" role="alert">
                {error}
              </p>
            ) : null}
            <div className="client-form__actions">
              <button
                type="button"
                className="client-button client-button--primary"
                onClick={saveDirection}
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
          </>
        ) : null}
      </dialog>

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
        <p className="sd-confirm__text">Удалить направление «{confirmDelete?.title ?? ''}»?</p>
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

