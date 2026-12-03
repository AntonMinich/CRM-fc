/**
 * Страница «Рабочий календарь» в настройках Service Desk: рабочее время и
 * исключения календаря. Доступна только администратору.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import {
  ServiceDeskApiError,
  createServiceDeskCalendarException,
  deleteServiceDeskCalendarException,
  fetchServiceDeskCalendar,
  updateServiceDeskCalendarException,
  updateServiceDeskCalendarSettings,
} from '../../api/serviceDeskApi';
import type { ServiceDeskCalendarException, ServiceDeskCalendarSettings } from '../../types';
import { PlusIcon, ToggleIcon } from '../SettingsPanel/panelIcons';
import { RowActions } from '../SettingsPanel/RowActions';
import './CalendarPage.css';

type Status = 'loading' | 'ready' | 'error';

/** Дни недели: ISO-номер и короткая подпись. */
const WEEKDAYS: { value: number; label: string }[] = [
  { value: 1, label: 'Пн' },
  { value: 2, label: 'Вт' },
  { value: 3, label: 'Ср' },
  { value: 4, label: 'Чт' },
  { value: 5, label: 'Пт' },
  { value: 6, label: 'Сб' },
  { value: 7, label: 'Вс' },
];

const WEEKDAY_SHORT = ['', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];

/** Окно исключения: id null — создание, иначе правка. */
interface ExceptionForm {
  id: string | null;
  dateFrom: string;
  dateTo: string;
  kind: 'holiday' | 'workday';
  title: string;
}

/** Дата ДД.ММ.ГГГГ из YYYY-MM-DD. */
function formatDate(value: string): string {
  const [y, m, d] = value.split('-');
  return `${d}.${m}.${y}`;
}

/** Короткий день недели даты. */
function weekdayOf(value: string): string {
  const day = new Date(`${value}T00:00:00.000Z`).getUTCDay();
  return WEEKDAY_SHORT[day === 0 ? 7 : day];
}

export function CalendarPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [year, setYear] = useState(new Date().getFullYear());
  const [seeded, setSeeded] = useState(true);
  const [settings, setSettings] = useState<ServiceDeskCalendarSettings>({
    workdays: [1, 2, 3, 4, 5],
    dayStart: '09:00',
    dayEnd: '18:00',
    timezone: 'Europe/Minsk',
  });
  const [settingsErrors, setSettingsErrors] = useState<Record<string, string>>({});
  const [items, setItems] = useState<ServiceDeskCalendarException[]>([]);
  const [form, setForm] = useState<ExceptionForm | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const formRef = useRef<HTMLDialogElement | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ServiceDeskCalendarException | null>(null);
  const confirmRef = useRef<HTMLDialogElement | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setStatus('loading');
      try {
        const data = await fetchServiceDeskCalendar(year, signal);
        if (signal?.aborted) return;
        setSettings(data.settings);
        setSeeded(data.seeded);
        setItems(data.items);
        setStatus('ready');
      } catch {
        if (signal?.aborted) return;
        setStatus('error');
      }
    },
    [year],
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

  /** Сохранение настроек рабочего времени. */
  const saveSettings = () => {
    const nextErrors: Record<string, string> = {};
    if (settings.workdays.length === 0) nextErrors.workdays = 'Выберите хотя бы один рабочий день';
    if (settings.dayEnd <= settings.dayStart) nextErrors.dayEnd = 'Конец должен быть позже начала';
    setSettingsErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    void run(
      () =>
        updateServiceDeskCalendarSettings({
          workdays: settings.workdays,
          dayStart: settings.dayStart,
          dayEnd: settings.dayEnd,
        }),
      'Не удалось сохранить рабочее время',
    );
  };

  /** Сохранение исключения: создание (период) или правка одной записи. */
  const saveException = () => {
    if (!form) return;
    const nextErrors: Record<string, string> = {};
    if (form.title.trim() === '') nextErrors.title = 'Укажите название';
    if (form.dateFrom === '') nextErrors.dateFrom = 'Укажите дату';
    if (form.dateTo === '' || form.dateTo < form.dateFrom) {
      nextErrors.dateTo = 'Конец раньше начала';
    }
    setFormErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    void run(async () => {
      if (form.id) {
        await updateServiceDeskCalendarException(form.id, {
          kind: form.kind,
          title: form.title.trim(),
        });
      } else {
        await createServiceDeskCalendarException({
          dateFrom: form.dateFrom,
          dateTo: form.dateTo,
          kind: form.kind,
          title: form.title.trim(),
        });
      }
      setForm(null);
    }, 'Не удалось сохранить исключение');
  };

  /** Переключение «Учитывать». */
  const toggleActive = (item: ServiceDeskCalendarException) => {
    if (item.generated) return;
    void run(
      () => updateServiceDeskCalendarException(item.id, { is_active: !item.isActive }),
      'Не удалось изменить исключение',
    );
  };

  /** Удаление исключения. */
  const confirmRemove = () => {
    const target = confirmDelete;
    if (!target) return;
    void run(async () => {
      await deleteServiceDeskCalendarException(target.id);
      setConfirmDelete(null);
    }, 'Не удалось удалить исключение');
  };

  // Окно исключения: открывается и закрывается вместе с формой.
  useEffect(() => {
    const dialog = formRef.current;
    if (!dialog) return;
    if (form && !dialog.open) dialog.showModal();
    if (!form && dialog.open) dialog.close();
  }, [form]);

  // Окно подтверждения удаления.
  useEffect(() => {
    const dialog = confirmRef.current;
    if (!dialog) return;
    if (confirmDelete && !dialog.open) dialog.showModal();
    if (!confirmDelete && dialog.open) dialog.close();
  }, [confirmDelete]);

  const currentYear = new Date().getFullYear();
  const years = [currentYear - 1, currentYear, currentYear + 1, currentYear + 2];

  return (
    <div className="sd-direction">
      <button type="button" className="sd-direction__back" onClick={() => navigate('/service-desk')}>
        ‹ Типы запросов
      </button>
      <div className="sd-direction__header">
        <h2 className="sd-direction__title">Рабочий календарь</h2>
      </div>

      {error ? (
        <p className="dictionaries__error" role="alert">
          {error}
        </p>
      ) : null}
      {status === 'loading' ? <p className="dictionaries__state">Загрузка…</p> : null}
      {status === 'error' ? (
        <p className="dictionaries__state">Не удалось загрузить календарь</p>
      ) : null}

      {status === 'ready' ? (
        <>
          <section className="sd-calendar__block" aria-label="Рабочее время">
            <h3 className="sd-settings__heading">Рабочее время</h3>
            <div className="sd-calendar__weekdays" role="group" aria-label="Рабочие дни недели">
              {WEEKDAYS.map((day) => (
                <label key={day.value} className="sd-calendar__weekday">
                  <input
                    type="checkbox"
                    checked={settings.workdays.includes(day.value)}
                    onChange={(event) =>
                      setSettings({
                        ...settings,
                        workdays: event.target.checked
                          ? [...settings.workdays, day.value].sort((a, b) => a - b)
                          : settings.workdays.filter((n) => n !== day.value),
                      })
                    }
                    disabled={busy}
                  />
                  <span>{day.label}</span>
                </label>
              ))}
            </div>
            {settingsErrors.workdays ? (
              <p className="client-form__error" role="alert">
                {settingsErrors.workdays}
              </p>
            ) : null}
            <div className="sd-fields">
              <div className="sd-fields__inputs">
                <label className="sd-fields__field">
                  <span className="sd-fields__label">Начало рабочего дня</span>
                  <span
                    className={`field-error-tip__control${
                      settingsErrors.dayStart ? ' field-error-tip__control--invalid' : ''
                    }`}
                  >
                    <input
                      type="time"
                      className="dictionaries__input"
                      value={settings.dayStart}
                      onChange={(event) => {
                        setSettings({ ...settings, dayStart: event.target.value });
                        setSettingsErrors({});
                      }}
                      disabled={busy}
                    />
                    <FieldErrorTip message={settingsErrors.dayStart ?? null} />
                  </span>
                </label>
                <label className="sd-fields__field">
                  <span className="sd-fields__label">Конец рабочего дня</span>
                  <span
                    className={`field-error-tip__control${
                      settingsErrors.dayEnd ? ' field-error-tip__control--invalid' : ''
                    }`}
                  >
                    <input
                      type="time"
                      className="dictionaries__input"
                      value={settings.dayEnd}
                      onChange={(event) => {
                        setSettings({ ...settings, dayEnd: event.target.value });
                        setSettingsErrors({});
                      }}
                      disabled={busy}
                    />
                    <FieldErrorTip message={settingsErrors.dayEnd ?? null} />
                  </span>
                </label>
                <label className="sd-fields__field">
                  <span className="sd-fields__label">Часовой пояс</span>
                  <input className="dictionaries__input" value={settings.timezone} readOnly disabled />
                </label>
              </div>
            </div>
            <div className="sd-settings__form-actions">
              <button type="button" className="dictionaries__button" onClick={saveSettings} disabled={busy}>
                Сохранить
              </button>
            </div>
          </section>

          <section className="sd-calendar__block" aria-label="Исключения календаря">
            <h3 className="sd-settings__heading">
              Исключения календаря
              <button
                type="button"
                className="sd-icon-button sd-icon-button--add"
                title="Добавить исключение"
                aria-label="Добавить исключение"
                onClick={() => {
                  setFormErrors({});
                  setForm({ id: null, dateFrom: '', dateTo: '', kind: 'holiday', title: '' });
                }}
                disabled={busy}
              >
                <PlusIcon />
              </button>
              <select
                className="dictionaries__input sd-calendar__year"
                value={year}
                onChange={(event) => setYear(Number(event.target.value))}
                aria-label="Год"
              >
                {years.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </h3>

            {!seeded ? (
              <p className="sd-confirm__text">
                Для выбранного года Радуница и переносы рабочих дней не заданы, добавьте их вручную
              </p>
            ) : null}

            <ul className="sd-settings__list">
              {items.map((item) => (
                <li
                  key={item.id}
                  className={`sd-settings__row${item.isActive ? '' : ' sd-settings__row--inactive'}`}
                >
                  <span className="sd-settings__name">
                    {formatDate(item.date)} · {weekdayOf(item.date)}
                  </span>
                  <span className="sd-settings__note">{item.title}</span>
                  <span className={`sd-calendar__tag sd-calendar__tag--${item.kind}`}>
                    {item.kind === 'holiday' ? 'Выходной' : 'Рабочий день'}
                  </span>
                  <span className="sd-settings__note">
                    {item.isSystem ? 'система' : 'добавлено'}
                  </span>
                  <span className="sd-row-actions-wrap">
                    {item.isSystem || item.generated ? (
                      <button
                        type="button"
                        className={`sd-icon-button sd-icon-button--toggle ${
                          item.isActive ? 'sd-icon-button--on' : 'sd-icon-button--off'
                        }`}
                        title="Учитывать"
                        aria-label="Учитывать"
                        aria-pressed={item.isActive}
                        onClick={() => toggleActive(item)}
                        disabled={busy || item.generated}
                      >
                        <ToggleIcon on={item.isActive} />
                      </button>
                    ) : (
                      <RowActions
                        isActive={item.isActive}
                        editLabel="Изменить"
                        deleteLabel={`исключение «${item.title}»`}
                        onToggle={() => toggleActive(item)}
                        onEdit={() => {
                          setFormErrors({});
                          setForm({
                            id: item.id,
                            dateFrom: item.date,
                            dateTo: item.date,
                            kind: item.kind,
                            title: item.title,
                          });
                        }}
                        onDelete={() => setConfirmDelete(item)}
                        disabled={busy}
                      />
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : null}

      {/* Окно исключения. */}
      <dialog
        ref={formRef}
        className="client-modal sd-confirm"
        aria-labelledby="sd-calendar-form-title"
        onCancel={(event) => {
          event.preventDefault();
          setForm(null);
        }}
      >
        <h2 className="client-modal__title" id="sd-calendar-form-title">
          {form?.id ? 'Исключение' : 'Новое исключение'}
        </h2>
        {form ? (
          <>
            <div className="sd-calendar__row">
              <label className="client-field">
                <span className="client-field__label">Дата с</span>
                <span
                  className={`field-error-tip__control${
                    formErrors.dateFrom ? ' field-error-tip__control--invalid' : ''
                  }`}
                >
                  <input
                    type="date"
                    className="dictionaries__input"
                    value={form.dateFrom}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        dateFrom: event.target.value,
                        dateTo: form.id ? form.dateTo : event.target.value,
                      })
                    }
                    disabled={busy || form.id !== null}
                  />
                  <FieldErrorTip message={formErrors.dateFrom ?? null} />
                </span>
              </label>
              <label className="client-field">
                <span className="client-field__label">Дата по</span>
                <span
                  className={`field-error-tip__control${
                    formErrors.dateTo ? ' field-error-tip__control--invalid' : ''
                  }`}
                >
                  <input
                    type="date"
                    className="dictionaries__input"
                    value={form.dateTo}
                    onChange={(event) => setForm({ ...form, dateTo: event.target.value })}
                    disabled={busy || form.id !== null}
                  />
                  <FieldErrorTip message={formErrors.dateTo ?? null} />
                </span>
              </label>
            </div>
            <label className="sd-template__field">
              <span className="sd-template__label">Тип</span>
              <select
                className="dictionaries__input sd-template__select"
                value={form.kind}
                onChange={(event) =>
                  setForm({ ...form, kind: event.target.value as 'holiday' | 'workday' })
                }
                disabled={busy}
              >
                <option value="holiday">Выходной</option>
                <option value="workday">Рабочий день</option>
              </select>
            </label>
            <label className="sd-template__field">
              <span className="sd-template__label">Название</span>
              <span
                className={`field-error-tip__control${
                  formErrors.title ? ' field-error-tip__control--invalid' : ''
                }`}
              >
                <input
                  className="dictionaries__input"
                  value={form.title}
                  onChange={(event) => {
                    setForm({ ...form, title: event.target.value });
                    setFormErrors({});
                  }}
                  placeholder="Название"
                  maxLength={100}
                  disabled={busy}
                />
                <FieldErrorTip message={formErrors.title ?? null} />
              </span>
            </label>
            <div className="client-form__actions">
              <button type="button" className="client-button client-button--primary" onClick={saveException} disabled={busy}>
                Сохранить
              </button>
              <button type="button" className="client-button client-button--secondary" onClick={() => setForm(null)} disabled={busy}>
                Отмена
              </button>
            </div>
          </>
        ) : null}
      </dialog>

      {/* Подтверждение удаления. */}
      <dialog
        ref={confirmRef}
        className="client-modal sd-confirm"
        aria-labelledby="sd-calendar-confirm-title"
        onCancel={(event) => {
          event.preventDefault();
          setConfirmDelete(null);
        }}
      >
        <h2 className="client-modal__title" id="sd-calendar-confirm-title">
          Удаление
        </h2>
        <p className="sd-confirm__text">Удалить исключение «{confirmDelete?.title ?? ''}»?</p>
        <div className="client-form__actions">
          <button type="button" className="client-button client-button--primary" onClick={confirmRemove} disabled={busy}>
            Удалить
          </button>
          <button type="button" className="client-button client-button--secondary" onClick={() => setConfirmDelete(null)} disabled={busy}>
            Отмена
          </button>
        </div>
      </dialog>
    </div>
  );
}


