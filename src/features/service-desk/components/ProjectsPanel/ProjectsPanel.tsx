/**
 * Страница «Проекты» Service Desk: список, создание и перевод в архив.
 * Создавать проект может любой пользователь; архив — только полный доступ.
 */

import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '../../../auth/AuthContext';
import {
  ServiceDeskApiError,
  createServiceDeskProject,
  fetchServiceDeskProjects,
  updateServiceDeskProject,
} from '../../api/serviceDeskApi';
import type { ServiceDeskProject } from '../../types';
import './ProjectsPanel.css';

type Status = 'loading' | 'ready' | 'error';

export function ProjectsPanel() {
  const { user } = useAuth();
  const isFull = user?.sdRole === 'full';

  const [projects, setProjects] = useState<ServiceDeskProject[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    void fetchServiceDeskProjects({ includeArchived: true }, controller.signal)
      .then((list) => {
        if (controller.signal.aborted) return;
        setProjects(list);
        setStatus('ready');
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setProjects([]);
        setStatus('error');
      });
    return () => controller.abort();
  }, [reloadToken]);

  const create = () => {
    if (title.trim() === '') {
      setError('Введите название проекта');
      return;
    }
    setBusy(true);
    setError(null);
    void createServiceDeskProject({
      title: title.trim(),
      code: code.trim(),
      description: description.trim(),
    })
      .then(() => {
        setTitle('');
        setCode('');
        setDescription('');
        reload();
      })
      .catch((caught) => {
        setError(
          caught instanceof ServiceDeskApiError
            ? (caught.fieldErrors?.title ?? caught.message)
            : 'Не удалось создать проект',
        );
      })
      .finally(() => setBusy(false));
  };

  const changeState = (project: ServiceDeskProject) => {
    setBusy(true);
    setError(null);
    void updateServiceDeskProject(project.id, {
      state: project.state === 'archived' ? 'active' : 'archived',
    })
      .then(() => reload())
      .catch(() => setError('Не удалось изменить состояние проекта'))
      .finally(() => setBusy(false));
  };

  return (
    <div className="crm-view sd-projects">
      <div className="sd-projects__create">
        <input
          className="dictionaries__input sd-projects__title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Название проекта"
          aria-label="Название проекта"
          maxLength={200}
          disabled={busy}
        />
        <input
          className="dictionaries__input sd-projects__code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="Код"
          aria-label="Код проекта"
          maxLength={50}
          disabled={busy}
        />
        <input
          className="dictionaries__input sd-projects__description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Описание"
          aria-label="Описание проекта"
          maxLength={2000}
          disabled={busy}
        />
        <button
          type="button"
          className="dictionaries__button dictionaries__button--ghost"
          onClick={create}
          disabled={busy || title.trim() === ''}
        >
          Создать проект
        </button>
      </div>

      {error ? (
        <p className="dictionaries__error" role="alert">
          {error}
        </p>
      ) : null}

      {status === 'loading' ? <p className="dictionaries__state">Загрузка…</p> : null}
      {status === 'error' ? (
        <p className="dictionaries__state">Не удалось загрузить проекты</p>
      ) : null}
      {status === 'ready' && projects.length === 0 ? (
        <p className="dictionaries__state">Проектов пока нет</p>
      ) : null}

      <ul className="sd-projects__list">
        {projects.map((project) => (
          <li
            className={`sd-projects__row${
              project.state === 'archived' ? ' sd-projects__row--archived' : ''
            }`}
            key={project.id}
          >
            <span className="sd-projects__name">
              {project.title}
              {project.code ? ` (${project.code})` : ''}
            </span>
            <span className="sd-projects__note">{project.description || 'Без описания'}</span>
            <span className="sd-settings__badge">
              {project.state === 'archived' ? 'архивный' : 'активный'}
            </span>
            {isFull ? (
              <button
                type="button"
                className="dictionaries__button dictionaries__button--ghost"
                onClick={() => changeState(project)}
                disabled={busy}
              >
                {project.state === 'archived' ? 'Вернуть из архива' : 'В архив'}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
