/**
 * Вкладка «Проекты»: список проектов и создание нового.
 * Доступна тем, кто видит все заявки (проверка на сервере).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import {
  ServiceDeskApiError,
  createServiceDeskProject,
  fetchServiceDeskProjects,
} from '../../api/serviceDeskApi';
import type { ServiceDeskProject } from '../../types';
import './ProjectsPanel.css';

type Status = 'loading' | 'ready' | 'error';

export function ProjectsPanel() {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<ServiceDeskProject[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [titleError, setTitleError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const reload = useCallback(async (signal?: AbortSignal) => {
    setStatus('loading');
    try {
      const list = await fetchServiceDeskProjects(signal);
      if (signal?.aborted) return;
      setProjects(list);
      setStatus('ready');
    } catch {
      if (signal?.aborted) return;
      setProjects([]);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void reload(controller.signal);
    return () => controller.abort();
  }, [reload]);

  // Окно создания проекта: открывается и закрывается вместе с флагом.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (createOpen && !dialog.open) dialog.showModal();
    if (!createOpen && dialog.open) dialog.close();
  }, [createOpen]);

  useEffect(() => {
    if (createOpen) inputRef.current?.focus();
  }, [createOpen]);

  /** Открытие окна создания: поле пустое, ошибок нет. */
  const openCreate = () => {
    setTitle('');
    setTitleError(null);
    setCreateOpen(true);
  };

  /** Создание проекта: наименование обязательно, дубликат вернёт сервер. */
  const saveProject = () => {
    const value = title.trim();
    if (value === '') {
      setTitleError('Укажите наименование');
      return;
    }
    setBusy(true);
    setTitleError(null);
    void createServiceDeskProject({ title: value })
      .then(() => {
        setCreateOpen(false);
        setTitle('');
        void reload();
      })
      .catch((caught) => {
        const fieldMessage =
          caught instanceof ServiceDeskApiError ? caught.fieldErrors?.title : null;
        setTitleError(fieldMessage ?? 'Не удалось создать проект');
      })
      .finally(() => setBusy(false));
  };

  return (
    <div className="sd-projects">
      <div className="sd-projects__toolbar">
        <button type="button" className="create-button" onClick={openCreate} disabled={busy}>
          Создать проект
        </button>
      </div>

      {status === 'loading' ? <p className="sd-projects__state">Загрузка…</p> : null}
      {status === 'error' ? (
        <p className="sd-projects__state">Не удалось загрузить проекты</p>
      ) : null}
      {status === 'ready' && projects.length === 0 ? (
        <p className="sd-projects__state">Проектов пока нет</p>
      ) : null}

      {status === 'ready' && projects.length > 0 ? (
        <ul className="sd-projects__list">
          {projects.map((project) => (
            <li key={project.id}>
              <button
                type="button"
                className="sd-projects__row"
                onClick={() => navigate(`/service-desk/projects/${encodeURIComponent(project.id)}`)}
              >
                <span className="sd-projects__name">{project.title}</span>
                <span className="sd-projects__count">Заявок: {project.requestCount}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {/* Создание проекта — окно по центру экрана. */}
      <dialog
        ref={dialogRef}
        className="client-modal sd-confirm"
        aria-labelledby="sd-project-form-title"
        onCancel={(event) => {
          event.preventDefault();
          setCreateOpen(false);
        }}
      >
        <h2 className="client-modal__title" id="sd-project-form-title">
          Новый проект
        </h2>
        <span
          className={`field-error-tip__control${
            titleError ? ' field-error-tip__control--invalid' : ''
          }`}
        >
          <input
            ref={inputRef}
            className="dictionaries__input"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              setTitleError(null);
            }}
            placeholder="Наименование проекта"
            aria-label="Наименование проекта"
            maxLength={200}
            disabled={busy}
          />
          <FieldErrorTip message={titleError} />
        </span>
        <div className="client-form__actions">
          <button
            type="button"
            className="client-button client-button--primary"
            onClick={saveProject}
            disabled={busy}
          >
            Создать
          </button>
          <button
            type="button"
            className="client-button client-button--secondary"
            onClick={() => setCreateOpen(false)}
            disabled={busy}
          >
            Отмена
          </button>
        </div>
      </dialog>
    </div>
  );
}
