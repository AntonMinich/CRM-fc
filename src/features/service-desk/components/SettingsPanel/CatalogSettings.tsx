/**
 * Настройки Service Desk: справочники.
 * Строки не удаляются, а становятся неактивными; порядок меняется
 * перетаскиванием; название уникально внутри справочника.
 */

import { useCallback, useEffect, useState } from 'react';

import {
  ServiceDeskApiError,
  createServiceDeskCatalogItem,
  fetchServiceDeskCatalogs,
  reorderServiceDeskCatalog,
  updateServiceDeskCatalogItem,
} from '../../api/serviceDeskApi';
import type {
  ServiceDeskCatalogItem,
  ServiceDeskCatalogKind,
  ServiceDeskCatalogs,
} from '../../types';

type Status = 'loading' | 'ready' | 'error';

/** Справочники настроек: код, подпись и поле ответа сервера. */
const CATALOGS: {
  kind: ServiceDeskCatalogKind;
  label: string;
  field: keyof ServiceDeskCatalogs;
}[] = [
  { kind: 'ticket_type', label: 'Типы заявок', field: 'ticketTypes' },
  { kind: 'status', label: 'Статусы', field: 'statuses' },
  { kind: 'platform', label: 'Платформы', field: 'platforms' },
  { kind: 'section', label: 'Разделы и модули', field: 'sections' },
  { kind: 'equipment_kind', label: 'Виды оборудования', field: 'equipmentKinds' },
  { kind: 'work_kind', label: 'Виды работ', field: 'workKinds' },
];

/** Группы статусов для подписи в списке. */
const STATUS_GROUPS: Record<string, string> = {
  start: 'начало',
  work: 'работа',
  pause: 'пауза',
  final: 'итог',
};

export function CatalogSettings() {
  const [catalogs, setCatalogs] = useState<ServiceDeskCatalogs | null>(null);
  const [kind, setKind] = useState<ServiceDeskCatalogKind>('ticket_type');
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Правящиеся названия: значение поля до сохранения. */
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [newTitle, setNewTitle] = useState('');
  const [newPlatform, setNewPlatform] = useState('');
  /** Строка, которую перетаскивают: для смены порядка. */
  const [dragId, setDragId] = useState<string | null>(null);

  const reload = useCallback(async (signal?: AbortSignal) => {
    setStatus('loading');
    try {
      const data = await fetchServiceDeskCatalogs(signal);
      if (signal?.aborted) return;
      setCatalogs(data);
      setStatus('ready');
    } catch {
      if (signal?.aborted) return;
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void reload(controller.signal);
    return () => controller.abort();
  }, [reload]);

  /** Общая обёртка: действие, перечитывание справочников и сообщение об ошибке. */
  const run = (action: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    setError(null);
    void action()
      .then(() => reload())
      .catch((caught) => {
        const fieldMessage =
          caught instanceof ServiceDeskApiError
            ? (caught.fieldErrors?.title ?? caught.fieldErrors?.color ?? null)
            : null;
        setError(fieldMessage ?? fallback);
      })
      .finally(() => setBusy(false));
  };

  const current = CATALOGS.find((item) => item.kind === kind) ?? CATALOGS[0];
  const items = catalogs ? (catalogs[current.field] as ServiceDeskCatalogItem[]) : [];

  const saveTitle = (item: ServiceDeskCatalogItem) => {
    const title = (drafts[item.id] ?? item.title).trim();
    if (title === '' || title === item.title) {
      setDrafts((previous) => ({ ...previous, [item.id]: item.title }));
      return;
    }
    run(
      () => updateServiceDeskCatalogItem(kind, item.id, { title }),
      'Не удалось сохранить название',
    );
  };

  const toggleActive = (item: ServiceDeskCatalogItem) => {
    run(
      () => updateServiceDeskCatalogItem(kind, item.id, { is_active: !item.isActive }),
      'Не удалось изменить активность значения',
    );
  };

  const changeColor = (item: ServiceDeskCatalogItem, color: string) => {
    run(() => updateServiceDeskCatalogItem(kind, item.id, { color }), 'Не удалось сохранить цвет');
  };

  const changePlatform = (item: ServiceDeskCatalogItem, platformId: string) => {
    run(
      () => updateServiceDeskCatalogItem(kind, item.id, { platform_id: platformId || null }),
      'Не удалось сохранить платформу',
    );
  };

  /** Перетаскивание: перестановка строки перед целевой и сохранение порядка. */
  const dropOn = (targetId: string) => {
    if (!dragId || dragId === targetId) return;
    const ids = items.map((item) => item.id);
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(targetId);
    if (from === -1 || to === -1) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    setDragId(null);
    run(() => reorderServiceDeskCatalog(kind, ids), 'Не удалось сохранить порядок');
  };

  const addValue = () => {
    const title = newTitle.trim();
    if (title === '') return;
    run(async () => {
      await createServiceDeskCatalogItem(kind, {
        title,
        platform_id: kind === 'section' ? newPlatform || null : null,
      });
      setNewTitle('');
    }, 'Не удалось добавить значение');
  };

  return (
    <div className="sd-settings">
      <div className="sd-settings__tabs" role="tablist" aria-label="Справочники Service Desk">
        {CATALOGS.map((item) => (
          <button
            key={item.kind}
            type="button"
            role="tab"
            aria-selected={kind === item.kind}
            className={`client-tab${kind === item.kind ? ' client-tab--active' : ''}`}
            onClick={() => {
              setKind(item.kind);
              setDrafts({});
              setError(null);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error ? (
        <p className="dictionaries__error" role="alert">
          {error}
        </p>
      ) : null}
      {status === 'loading' ? <p className="dictionaries__state">Загрузка…</p> : null}
      {status === 'error' ? (
        <p className="dictionaries__state">Не удалось загрузить справочники</p>
      ) : null}

      {kind === 'section' ? (
        <div className="sd-settings__add">
          <input
            className="dictionaries__input"
            value={newTitle}
            onChange={(event) => setNewTitle(event.target.value)}
            placeholder="Новый раздел или модуль"
            aria-label="Новый раздел или модуль"
            maxLength={100}
            disabled={busy}
          />
          <select
            className="dictionaries__input sd-settings__select"
            value={newPlatform}
            onChange={(event) => setNewPlatform(event.target.value)}
            aria-label="Платформа раздела"
            disabled={busy}
          >
            <option value="">Платформа не выбрана</option>
            {(catalogs?.platforms ?? []).map((platform) => (
              <option key={platform.id} value={platform.id}>
                {platform.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="dictionaries__button dictionaries__button--ghost"
            onClick={addValue}
            disabled={busy || newTitle.trim() === ''}
          >
            Добавить
          </button>
        </div>
      ) : (
        <p className="sd-settings__hint">
          Значения этого справочника заданы при внедрении: доступны правка названия, цвета,
          порядка и активности.
        </p>
      )}

      <ul className="sd-settings__list">
        {items.map((item) => (
          <li
            key={item.id}
            className={`sd-settings__row${item.isActive ? '' : ' sd-settings__row--inactive'}`}
            draggable={!busy}
            onDragStart={() => setDragId(item.id)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={() => dropOn(item.id)}
          >
            <span className="sd-settings__drag" aria-hidden="true" title="Перетащите для порядка">
              ⠿
            </span>
            <input
              className="dictionaries__input sd-settings__title"
              value={drafts[item.id] ?? item.title}
              onChange={(event) =>
                setDrafts((previous) => ({ ...previous, [item.id]: event.target.value }))
              }
              onBlur={() => saveTitle(item)}
              aria-label={`Название: ${item.title}`}
              maxLength={100}
              disabled={busy}
            />

            {kind === 'status' ? (
              <>
                <span className="sd-settings__badge" title="Группа статуса">
                  {STATUS_GROUPS[item.group ?? 'work'] ?? item.group}
                </span>
                <input
                  type="color"
                  className="sd-settings__color"
                  value={item.color ?? '#81899C'}
                  onChange={(event) => changeColor(item, event.target.value)}
                  aria-label={`Цвет статуса: ${item.title}`}
                  disabled={busy}
                />
              </>
            ) : null}

            {kind === 'section' ? (
              <select
                className="dictionaries__input sd-settings__select"
                value={item.platformId ?? ''}
                onChange={(event) => changePlatform(item, event.target.value)}
                aria-label={`Платформа: ${item.title}`}
                disabled={busy}
              >
                <option value="">Платформа не выбрана</option>
                {(catalogs?.platforms ?? []).map((platform) => (
                  <option key={platform.id} value={platform.id}>
                    {platform.title}
                  </option>
                ))}
              </select>
            ) : null}

            <button
              type="button"
              className="dictionaries__button dictionaries__button--ghost"
              onClick={() => toggleActive(item)}
              disabled={busy}
            >
              {item.isActive ? 'Деактивировать' : 'Активировать'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
