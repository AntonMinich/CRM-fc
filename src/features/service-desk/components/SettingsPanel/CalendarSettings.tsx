/**
 * Настройки Service Desk: рабочий календарь.
 * Исключения добавляются, правятся и отменяются вручную; любое изменение
 * пересчитывает сроки открытых заявок и попадает в журнал.
 */

import { useCallback, useEffect, useState } from 'react';

import {
  ServiceDeskApiError,
  createServiceDeskCalendarException,
  deleteServiceDeskCalendarException,
  fetchServiceDeskCalendar,
  fetchServiceDeskCatalogs,
  updateServiceDeskCalendarException,
} from '../../api/serviceDeskApi';
import type { ServiceDeskCalendarException } from '../../types';

type Status = 'loading' | 'ready' | 'error';

/** Подпись дня недели по номеру (0 — воскресенье). */
const WEEKDAYS: Record<number, string> = {
  1: 'пн',
  2: 'вт',
  3: 'ср',
  4: 'чт',
  5: 'пт',
  6: 'сб',
  0: 'вс',
};

/** Пустая форма нового исключения. */
const EMPTY_FORM = { date: '', kind: 'off' as 'off' | 'work', start: '', end: '', title: '' };

export function CalendarSettings() {
  const [items, setItems] = useState<ServiceDeskCalendarException[]>([]);
  const [workday, setWorkday] = useState<{ start: string; end: string } | null>(null);
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [timezone, setTimezone] = useState('');
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [editingId, setEditingId] = useState<string | null>(null);

  const reload = useCallback(async (signal?: AbortSignal) => {
    setStatus('loading');
    try {
      const data = await fetchServiceDeskCalendar(signal);
      if (signal?.aborted) return;
      setItems(data);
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

  /** Настройки рабочего дня показываются только для справки. */
  useEffect(() => {
    const controller = new AbortController();
    void fetchServiceDeskCatalogs(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setWorkday(data.settings.workday);
        setWeekdays(data.settings.weekdays ?? []);
        setTimezone(data.settings.timezone ?? '');
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const run = (action: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    setError(null);
    void action()
      .then(() => reload())
      .catch((caught) => {
        const message =
          caught instanceof ServiceDeskApiError
            ? (caught.fieldErrors?.date ?? caught.fieldErrors?.end_time ?? caught.message)
            : null;
        setError(message ?? fallback);
      })
      .finally(() => setBusy(false));
  };

  const submit = () => {
    const payload = {
      date: form.date,
      kind: form.kind,
      start_time: form.kind === 'work' ? form.start || null : null,
      end_time: form.kind === 'work' ? form.end || null : null,
      title: form.title,
    };
    if (editingId) {
      run(
        () => updateServiceDeskCalendarException(editingId, payload),
        'Не удалось сохранить исключение',
      );
    } else {
      run(() => createServiceDeskCalendarException(payload), 'Не удалось добавить исключение');
    }
    setForm({ ...EMPTY_FORM });
    setEditingId(null);
  };

  const startEdit = (item: ServiceDeskCalendarException) => {
    setEditingId(item.id);
    setError(null);
    setForm({
      date: item.date,
      kind: item.kind,
      start: item.startTime ?? '',
      end: item.endTime ?? '',
      title: item.title,
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
  };

  return (
    <div className="sd-settings">
      <p className="sd-settings__hint">
        Рабочие дни: {weekdays.map((day) => WEEKDAYS[day]).join(', ') || '—'} · рабочее время{' '}
        {workday ? `${workday.start}–${workday.end}` : '—'} · часовой пояс {timezone || 'Минск'}.
        Изменение календаря пересчитывает сроки открытых заявок.
      </p>

      {error ? (
        <p className="dictionaries__error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="sd-settings__add">
        <input
          className="dictionaries__input sd-settings__date"
          type="date"
          value={form.date}
          onChange={(event) => setForm((previous) => ({ ...previous, date: event.target.value }))}
          aria-label="Дата исключения"
          disabled={busy}
        />
        <select
          className="dictionaries__input sd-settings__select"
          value={form.kind}
          onChange={(event) =>
            setForm((previous) => ({ ...previous, kind: event.target.value as 'off' | 'work' }))
          }
          aria-label="Тип дня"
          disabled={busy}
        >
          <option value="off">Нерабочий день</option>
          <option value="work">Рабочий день</option>
        </select>
        {form.kind === 'work' ? (
          <>
            <input
              className="dictionaries__input sd-settings__time"
              type="time"
              value={form.start}
              onChange={(event) =>
                setForm((previous) => ({ ...previous, start: event.target.value }))
              }
              aria-label="Начало рабочего дня"
              disabled={busy}
            />
            <input
              className="dictionaries__input sd-settings__time"
              type="time"
              value={form.end}
              onChange={(event) => setForm((previous) => ({ ...previous, end: event.target.value }))}
              aria-label="Конец рабочего дня"
              disabled={busy}
            />
          </>
        ) : null}
        <input
          className="dictionaries__input"
          value={form.title}
          onChange={(event) => setForm((previous) => ({ ...previous, title: event.target.value }))}
          placeholder="Название"
          aria-label="Название исключения"
          maxLength={100}
          disabled={busy}
        />
        <button
          type="button"
          className="dictionaries__button dictionaries__button--ghost"
          onClick={submit}
          disabled={busy || form.date === ''}
        >
          {editingId ? 'Сохранить' : 'Добавить'}
        </button>
        {editingId ? (
          <button
            type="button"
            className="dictionaries__button dictionaries__button--ghost"
            onClick={cancelEdit}
            disabled={busy}
          >
            Отмена
          </button>
        ) : null}
      </div>

      {status === 'loading' ? <p className="dictionaries__state">Загрузка…</p> : null}
      {status === 'error' ? (
        <p className="dictionaries__state">Не удалось загрузить календарь</p>
      ) : null}
      {status === 'ready' && items.length === 0 ? (
        <p className="dictionaries__state">Исключений пока нет</p>
      ) : null}

      <ul className="sd-settings__list">
        {items.map((item) => (
          <li className="sd-settings__row" key={item.id}>
            <span className="sd-settings__name">{item.date}</span>
            <span className="sd-settings__badge">
              {item.kind === 'off' ? 'нерабочий' : 'рабочий'}
            </span>
            {item.kind === 'work' && item.startTime && item.endTime ? (
              <span className="sd-settings__badge">
                {item.startTime}–{item.endTime}
              </span>
            ) : null}
            <span className="sd-settings__note">{item.title || '—'}</span>
            <span className="sd-settings__note">{item.source}</span>
            <button
              type="button"
              className="dictionaries__button dictionaries__button--ghost"
              onClick={() => startEdit(item)}
              disabled={busy}
            >
              Изменить
            </button>
            <button
              type="button"
              className="dictionaries__button dictionaries__button--ghost"
              onClick={() =>
                run(
                  () => deleteServiceDeskCalendarException(item.id),
                  'Не удалось отменить исключение',
                )
              }
              disabled={busy}
            >
              Отменить
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
