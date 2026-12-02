/**
 * Настройки Service Desk: цели SLA.
 * Цель реакции общая, цели решения задаются по типу заявки; порог риска
 * нарушения — доля оставшегося времени.
 */

import { useCallback, useEffect, useState } from 'react';

import {
  ServiceDeskApiError,
  fetchServiceDeskCatalogs,
  updateServiceDeskSettings,
  updateServiceDeskSlaGoal,
} from '../../api/serviceDeskApi';
import type { ServiceDeskCatalogs } from '../../types';

type Status = 'loading' | 'ready' | 'error';

export function SlaSettings() {
  const [catalogs, setCatalogs] = useState<ServiceDeskCatalogs | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Правящиеся значения: идентификатор цели или «threshold». */
  const [drafts, setDrafts] = useState<Record<string, string>>({});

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

  const run = (action: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    setError(null);
    void action()
      .then(() => reload())
      .catch((caught) => {
        const message = caught instanceof ServiceDeskApiError ? caught.fieldErrors?.hours : null;
        setError(message ?? fallback);
      })
      .finally(() => setBusy(false));
  };

  const typeTitle = (code: string | null) =>
    catalogs?.ticketTypes.find((type) => type.code === code)?.title ?? 'Тип заявки';

  const saveGoal = (id: string, hours: number, fallback: string) => {
    run(() => updateServiceDeskSlaGoal(id, hours), fallback);
  };

  const saveThreshold = () => {
    const raw = drafts.threshold ?? String(catalogs?.settings.riskThreshold ?? 0.2);
    const value = Number.parseFloat(raw.replace(',', '.'));
    if (!Number.isFinite(value)) {
      setError('Порог риска указывается долей от 0 до 1');
      return;
    }
    run(() => updateServiceDeskSettings(value), 'Не удалось сохранить порог риска');
  };

  if (status === 'error') {
    return <p className="dictionaries__state">Не удалось загрузить цели SLA</p>;
  }
  if (status === 'loading' || !catalogs) {
    return <p className="dictionaries__state">Загрузка…</p>;
  }

  const reaction = catalogs.slaGoals.find((goal) => goal.scope === 'reaction');
  const solutions = catalogs.slaGoals.filter((goal) => goal.scope === 'solution');

  return (
    <div className="sd-settings">
      {error ? (
        <p className="dictionaries__error" role="alert">
          {error}
        </p>
      ) : null}

      <h3 className="sd-settings__title">Цель реакции</h3>
      {reaction ? (
        <div className="sd-settings__row">
          <span className="sd-settings__name">Взять в работу, рабочих часов</span>
          <input
            className="dictionaries__input sd-settings__number"
            type="number"
            min="0.5"
            step="0.5"
            value={drafts[reaction.id] ?? String(reaction.hours)}
            onChange={(event) =>
              setDrafts((previous) => ({ ...previous, [reaction.id]: event.target.value }))
            }
            aria-label="Цель реакции в рабочих часах"
            disabled={busy}
          />
          <button
            type="button"
            className="dictionaries__button"
            onClick={() => saveGoal(reaction.id, Number(drafts[reaction.id] ?? reaction.hours), 'Не удалось сохранить цель реакции')}
            disabled={busy}
          >
            Сохранить
          </button>
        </div>
      ) : null}

      <h3 className="sd-settings__title">Цель решения по типу заявки</h3>
      <ul className="sd-settings__list">
        {solutions.map((goal) => (
          <li className="sd-settings__row" key={goal.id}>
            <span className="sd-settings__name">{typeTitle(goal.ticketTypeCode)}</span>
            <input
              className="dictionaries__input sd-settings__number"
              type="number"
              min="0.5"
              step="0.5"
              value={drafts[goal.id] ?? String(goal.hours)}
              onChange={(event) =>
                setDrafts((previous) => ({ ...previous, [goal.id]: event.target.value }))
              }
              aria-label={`Цель решения: ${typeTitle(goal.ticketTypeCode)}`}
              disabled={busy}
            />
            <button
              type="button"
              className="dictionaries__button"
              onClick={() => saveGoal(goal.id, Number(drafts[goal.id] ?? goal.hours), 'Не удалось сохранить цель решения')}
              disabled={busy}
            >
              Сохранить
            </button>
          </li>
        ))}
      </ul>

      <h3 className="sd-settings__title">Порог риска нарушения</h3>
      <div className="sd-settings__row">
        <span className="sd-settings__name">
          Доля оставшегося времени (0,2 — это 20%)
        </span>
        <input
          className="dictionaries__input sd-settings__number"
          type="number"
          min="0"
          max="1"
          step="0.05"
          value={drafts.threshold ?? String(catalogs.settings.riskThreshold)}
          onChange={(event) =>
            setDrafts((previous) => ({ ...previous, threshold: event.target.value }))
          }
          aria-label="Порог риска нарушения SLA"
          disabled={busy}
        />
        <button
          type="button"
          className="dictionaries__button"
          onClick={saveThreshold}
          disabled={busy}
        >
          Сохранить
        </button>
      </div>
    </div>
  );
}
