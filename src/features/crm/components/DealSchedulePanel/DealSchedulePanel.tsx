/**
 * Вкладка «График» карточки сделки: список сформированных графиков и форма
 * параметров лизинга.
 *
 * График хранит снимок параметров: PDF строится сервером по снимку и не
 * меняется при правках сделки. Форма заполняет параметры следующего графика;
 * стоимость предмета лизинга редактируется только на этапе «Коммерческое
 * предложение» и предзаполняется значением «Потенциал».
 */

import { Fragment, useMemo, useState } from 'react';

import { ChevronIcon } from '../../../../components/icons/ChevronIcon';
import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import { dealSchedulePdfUrl, fetchDealScheduleDetails } from '../../api/dealsApi';
import { formatMoney } from '../../utils/formatMoney';
import type {
  DealFormErrors,
  DealSchedule,
  DealScheduleDetails,
  DealScheduleFormValues,
  DealVatMode,
} from '../../types';
import { toDealPotential } from '../../utils/validateDealForm';
import {
  DEAL_SCHEDULE_LIMITS,
  DEAL_VAT_MODE_OPTIONS,
  normalizeDealAdvanceInput,
  normalizeDealLeaseRateInput,
  normalizeDealLeaseTermInput,
  normalizeDealLeaseValueInput,
} from '../../utils/validateDealScheduleForm';
import './DealSchedulePanel.css';

/** Сумма без кода валюты: в таблице валюта указана в заголовке столбца. */
function formatTableAmount(value: number): string {
  return formatMoney(value).replace(/\u00A0BYN$/, '');
}

/** Дата формирования: дд.мм.гггг. */
function formatScheduleDay(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
}

/** Копейки -> сумма формата «14 400,00». */
function formatMinor(minor: number): string {
  const rounded = Math.round(Number(minor) || 0);
  const sign = rounded < 0 ? '-' : '';
  const whole = Math.floor(Math.abs(rounded) / 100);
  const fraction = String(Math.abs(rounded) % 100).padStart(2, '0');
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
  return `${sign}${grouped},${fraction}`;
}

/** Параметры и платежи снимка: те же колонки и итоги, что в PDF. */
export function DealSchedulePreview({ details }: { details: DealScheduleDetails }) {
  const { calculation } = details;
  const withVat = calculation.vatMode === '20';

  return (
    <div className="deal-schedule-view">
      <dl className="deal-schedule-view__params">
        {[
          ['Стоимость предмета лизинга с НДС, BYN', formatMinor(calculation.valueWithVat)],
          ['Ставка НДС, %', calculation.vatModeLabel],
          ['Сумма НДС, BYN', formatMinor(calculation.vatAmount)],
          ['Срок лизинга, мес', String(calculation.termMonths)],
          ['Авансовый платеж, сумма, BYN', formatMinor(calculation.advanceWithVat)],
          ['Дата оплаты аванса', formatScheduleDay(calculation.advanceDate)],
        ].map(([label, value]) => (
          <div className="deal-schedule-view__param" key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      <table className="deal-schedule-view__table">
        <thead>
          <tr>
            <th scope="col">№ п/п</th>
            <th scope="col">Дата платежа</th>
            <th scope="col">Расчетный период</th>
            <th scope="col">Лизинговый платеж</th>
            <th scope="col">Возмещение</th>
            <th scope="col">Вознаграждение</th>
            <th scope="col">Остаток</th>
            {withVat ? <th scope="col">НДС 20%</th> : null}
            {withVat ? <th scope="col">Платёж с НДС</th> : null}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>АВАНС</td>
            <td>{formatScheduleDay(calculation.advance.date)}</td>
            <td className="deal-schedule-view__dash">—</td>
            <td className="deal-schedule-view__dash">—</td>
            <td className="deal-schedule-view__dash">—</td>
            <td className="deal-schedule-view__dash">—</td>
            <td className="deal-schedule-view__num">{formatMinor(calculation.advance.balance)}</td>
            {withVat ? <td className="deal-schedule-view__dash">—</td> : null}
            {withVat ? <td className="deal-schedule-view__dash">—</td> : null}
          </tr>
          {calculation.payments.map((row) => (
            <tr key={row.number}>
              <td>{row.number}</td>
              <td>{formatScheduleDay(row.date)}</td>
              <td>{row.period}</td>
              <td className="deal-schedule-view__num">{formatMinor(row.payment)}</td>
              <td className="deal-schedule-view__num">{formatMinor(row.principal)}</td>
              <td className="deal-schedule-view__num">{formatMinor(row.interest)}</td>
              <td className="deal-schedule-view__num">{formatMinor(row.balance)}</td>
              {withVat ? <td className="deal-schedule-view__num">{formatMinor(row.vat)}</td> : null}
              {withVat ? (
                <td className="deal-schedule-view__num">{formatMinor(row.paymentWithVat)}</td>
              ) : null}
            </tr>
          ))}
          <tr className="deal-schedule-view__totals">
            <td>ИТОГО</td>
            <td className="deal-schedule-view__dash">—</td>
            <td className="deal-schedule-view__dash">—</td>
            <td className="deal-schedule-view__num">{formatMinor(calculation.totals.payment)}</td>
            <td className="deal-schedule-view__num">{formatMinor(calculation.totals.principal)}</td>
            <td className="deal-schedule-view__num">{formatMinor(calculation.totals.interest)}</td>
            <td className="deal-schedule-view__dash">—</td>
            {withVat ? (
              <td className="deal-schedule-view__num">{formatMinor(calculation.totals.vat)}</td>
            ) : null}
            {withVat ? (
              <td className="deal-schedule-view__num">
                {formatMinor(calculation.totals.paymentWithVat)}
              </td>
            ) : null}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** Состояние загрузки списка графиков. */
export type DealSchedulesStatus = 'loading' | 'ready' | 'error';

interface DealSchedulePanelProps {
  /** Сохранённая сделка: без неё графики недоступны. */
  dealId: string | null;
  /** Сформированные графики сделки: от новых к старым. */
  schedules: readonly DealSchedule[];
  schedulesStatus: DealSchedulesStatus;
  /** Стоимость предмета лизинга редактируется только на этапе КП. */
  costEditable: boolean;
  values: DealScheduleFormValues;
  errors: DealFormErrors;
  /** Идёт сохранение параметров. */
  busy: boolean;
  /** Идёт формирование графика или смена действующего. */
  creating: boolean;
  onChange: (field: keyof DealScheduleFormValues, value: string) => void;
  onClearError: (field: keyof DealFormErrors) => void;
  /** Сохранение параметров в сделке. */
  onSave: () => void;
  /** Формирование графика по сохранённым параметрам. */
  onCreate: () => void;
  /** Сделать график действующим. */
  onSetActive: (scheduleId: string) => void;
  /** Повторная загрузка списка графиков. */
  onRetry: () => void;
  /** Сообщение о результате сохранения или формирования. */
  notice: string | null;
  /** Ошибка формирования графика. */
  errorText: string | null;
}

export function DealSchedulePanel({
  dealId,
  schedules,
  schedulesStatus,
  costEditable,
  values,
  errors,
  busy,
  creating,
  onChange,
  onClearError,
  onSave,
  onCreate,
  onSetActive,
  onRetry,
  notice,
  errorText,
}: DealSchedulePanelProps) {
  /** Раскрытый график: одновременно раскрыт только один, по умолчанию все свёрнуты. */
  const [expanded, setExpanded] = useState<{
    id: string;
    status: 'loading' | 'ready' | 'error';
    details: DealScheduleDetails | null;
  } | null>(null);

  /** Раскрытие строки: данные берутся из снимка параметров этого графика. */
  const toggleExpanded = async (scheduleId: string) => {
    if (expanded?.id === scheduleId) {
      setExpanded(null);
      return;
    }
    setExpanded({ id: scheduleId, status: 'loading', details: null });
    if (dealId === null) return;
    try {
      const details = await fetchDealScheduleDetails(dealId, scheduleId);
      setExpanded((current) =>
        current?.id === scheduleId ? { id: scheduleId, status: 'ready', details } : current,
      );
    } catch {
      setExpanded((current) =>
        current?.id === scheduleId ? { id: scheduleId, status: 'error', details: null } : current,
      );
    }
  };

  const change = (field: keyof DealScheduleFormValues, value: string) => {
    onChange(field, value);
    onClearError(field);
  };

  /** Порядок строк — по номеру в рамках сделки: он же порядок формирования. */
  const ordered = useMemo(
    () => [...schedules].sort((first, second) => first.createdAt.localeCompare(second.createdAt)),
    [schedules],
  );

  const disabled = busy || creating;


  return (
    <>
      <div className="deal-schedules client-field--span-6">
        <h3 className="deal-schedules__title">Сформированные графики</h3>

        {schedulesStatus === 'loading' ? (
          <p className="client-table-state">
            <span className="client-spinner" aria-hidden="true" />
            Загрузка…
          </p>
        ) : null}

        {schedulesStatus === 'error' ? (
          <p className="client-table-state client-table-state--error">
            Не удалось загрузить графики
            <button type="button" className="client-retry" onClick={onRetry}>
              Повторить
            </button>
          </p>
        ) : null}

        {schedulesStatus === 'ready' && schedules.length === 0 ? (
          <p className="client-table-state">Графиков пока нет</p>
        ) : null}

        {schedulesStatus === 'ready' && schedules.length > 0 && dealId !== null ? (
          <table className="deal-schedules__table">
            <thead>
              <tr>
                <th scope="col">№</th>
                <th scope="col">Дата</th>
                <th scope="col">Стоимость, BYN</th>
                <th scope="col">Срок, мес</th>
                <th scope="col">Ставка, %</th>
                <th scope="col">Аванс, BYN</th>
                <th scope="col">НДС</th>
                <th scope="col">Автор</th>
                <th scope="col">
                  <abbr className="deal-schedules__abbr" title="Действующий график">
                    Действ.
                  </abbr>
                </th>
                <th scope="col">PDF</th>
                <th scope="col">
                  <span className="deal-schedules__visually-hidden">График</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {ordered.map((schedule, index) => {
                // Нумерация в рамках сделки: 1, 2, 3 по порядку формирования.
                const dealNumber = index + 1;
                const isExpanded = expanded?.id === schedule.id;
                return (
                  <Fragment key={schedule.id}>
                    <tr
                      className={schedule.isActive ? 'deal-schedules__row--active' : undefined}
                    >
                      <td>{dealNumber}</td>
                      <td>{formatScheduleDay(schedule.createdAt)}</td>
                      <td className="deal-schedules__num">
                        {formatTableAmount(schedule.valueWithVat)}
                      </td>
                      <td className="deal-schedules__num">{schedule.leaseTermMonths}</td>
                      <td className="deal-schedules__num">
                        {String(schedule.leaseRatePercent).replace('.', ',')}
                      </td>
                      <td className="deal-schedules__num">
                        {formatTableAmount(schedule.advanceAmount)}
                      </td>
                      <td>
                        {DEAL_VAT_MODE_OPTIONS.find((option) => option.value === schedule.vatMode)
                          ?.label ?? schedule.vatMode}
                      </td>
                      <td className="deal-schedules__author">{schedule.userFullName}</td>
                      <td className="deal-schedules__active">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={schedule.isActive}
                          aria-label={schedule.isActive ? 'Действующий график' : 'Сделать действующим'}
                          title={schedule.isActive ? 'Действующий график' : 'Сделать действующим'}
                          className={
                            schedule.isActive
                              ? 'deal-schedules__radio deal-schedules__radio--on'
                              : 'deal-schedules__radio'
                          }
                          disabled={creating}
                          onClick={() => {
                            // Клик по выбранному ничего не делает: действующий всегда один.
                            if (!schedule.isActive) onSetActive(schedule.id);
                          }}
                        >
                          {schedule.isActive ? (
                            <svg
                              viewBox="0 0 12 12"
                              width="12"
                              height="12"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                              focusable="false"
                            >
                              <path d="M2.5 6.4 4.9 8.8 9.5 3.6" />
                            </svg>
                          ) : null}
                        </button>
                      </td>
                      <td className="deal-schedules__links">
                        <a
                          className="deal-schedules__link"
                          href={dealSchedulePdfUrl(dealId, schedule.id)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Открыть PDF
                        </a>
                        <a
                          className="deal-schedules__link"
                          href={dealSchedulePdfUrl(dealId, schedule.id, true)}
                        >
                          Скачать
                        </a>
                      </td>
                      <td className="deal-schedules__expand">
                        <button
                          type="button"
                          className="deal-schedules__expand-button"
                          aria-expanded={isExpanded}
                          title={isExpanded ? 'Скрыть график' : 'Показать график'}
                          aria-label={isExpanded ? 'Скрыть график' : 'Показать график'}
                          onClick={() => void toggleExpanded(schedule.id)}
                        >
                          <span
                            className={
                              isExpanded
                                ? 'deal-schedules__chevron deal-schedules__chevron--open'
                                : 'deal-schedules__chevron'
                            }
                          >
                            <ChevronIcon />
                          </span>
                        </button>
                      </td>
                    </tr>
                    {isExpanded ? (
                      <tr className="deal-schedules__details">
                        <td colSpan={11}>
                          {expanded?.status === 'loading' ? (
                            <p className="client-table-state">
                              <span className="client-spinner" aria-hidden="true" />
                              Загрузка графика…
                            </p>
                          ) : null}
                          {expanded?.status === 'error' ? (
                            <p className="client-table-state client-table-state--error">
                              Не удалось загрузить график
                            </p>
                          ) : null}
                          {expanded?.details ? <DealSchedulePreview details={expanded.details} /> : null}
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        ) : null}
      </div>


      <label className="client-field client-field--span-3" htmlFor="deal-lease-value">
        <span className="client-field__label">
          Стоимость предмета лизинга, BYN <span className="client-field__required">*</span>
        </span>
        <span
          className={
            errors.leaseValue
              ? 'field-error-tip__control field-error-tip__control--money field-error-tip__control--invalid'
              : 'field-error-tip__control field-error-tip__control--money'
          }
        >
          {costEditable ? (
            <span className="deal-form__potential">
              <input
                id="deal-lease-value"
                className="client-field__input"
                inputMode="decimal"
                placeholder="0"
                value={values.leaseValue}
                onChange={(event) =>
                  change('leaseValue', normalizeDealLeaseValueInput(event.target.value))
                }
                disabled={disabled}
                required
                aria-required="true"
                aria-invalid={Boolean(errors.leaseValue)}
                aria-describedby={errors.leaseValue ? 'deal-lease-value-error' : undefined}
              />
              <span className="deal-form__potential-suffix" aria-hidden="true">
                BYN
              </span>
            </span>
          ) : (
            <input
              id="deal-lease-value"
              className="client-field__input deal-form__readonly"
              value={formatMoney(toDealPotential(values.leaseValue))}
              readOnly
              tabIndex={-1}
              aria-readonly="true"
            />
          )}
          <FieldErrorTip id="deal-lease-value-error" message={errors.leaseValue ?? null} />
        </span>
      </label>

      <label className="client-field client-field--span-3" htmlFor="deal-lease-term">
        <span className="client-field__label">
          Срок лизинга, мес <span className="client-field__required">*</span>
        </span>
        <span
          className={
            errors.leaseTerm
              ? 'field-error-tip__control field-error-tip__control--invalid'
              : 'field-error-tip__control'
          }
        >
          <input
            id="deal-lease-term"
            className="client-field__input"
            inputMode="numeric"
            placeholder="Например, 36"
            value={values.leaseTerm}
            maxLength={String(DEAL_SCHEDULE_LIMITS.termMonths).length}
            onChange={(event) => change('leaseTerm', normalizeDealLeaseTermInput(event.target.value))}
            disabled={disabled}
            required
            aria-required="true"
            aria-invalid={Boolean(errors.leaseTerm)}
            aria-describedby={errors.leaseTerm ? 'deal-lease-term-error' : undefined}
          />
          <FieldErrorTip id="deal-lease-term-error" message={errors.leaseTerm ?? null} />
        </span>
      </label>

      <label className="client-field client-field--span-3" htmlFor="deal-lease-rate">
        <span className="client-field__label">
          Лизинговая ставка, % <span className="client-field__required">*</span>
        </span>
        <span
          className={
            errors.leaseRate
              ? 'field-error-tip__control field-error-tip__control--invalid'
              : 'field-error-tip__control'
          }
        >
          <input
            id="deal-lease-rate"
            className="client-field__input"
            inputMode="decimal"
            placeholder="Например, 34"
            value={values.leaseRate}
            onChange={(event) => change('leaseRate', normalizeDealLeaseRateInput(event.target.value))}
            disabled={disabled}
            required
            aria-required="true"
            aria-invalid={Boolean(errors.leaseRate)}
            aria-describedby={errors.leaseRate ? 'deal-lease-rate-error' : undefined}
          />
          <FieldErrorTip id="deal-lease-rate-error" message={errors.leaseRate ?? null} />
        </span>
      </label>


      <label className="client-field client-field--span-3" htmlFor="deal-advance">
        <span className="client-field__label">
          Аванс, BYN <span className="client-field__required">*</span>
        </span>
        <span
          className={
            errors.advance
              ? 'field-error-tip__control field-error-tip__control--invalid'
              : 'field-error-tip__control'
          }
        >
          <input
            id="deal-advance"
            className="client-field__input"
            inputMode="numeric"
            placeholder="0"
            value={values.advance}
            onChange={(event) => change('advance', normalizeDealAdvanceInput(event.target.value))}
            disabled={disabled}
            required
            aria-required="true"
            aria-invalid={Boolean(errors.advance)}
            aria-describedby={errors.advance ? 'deal-advance-error' : undefined}
          />
          <FieldErrorTip id="deal-advance-error" message={errors.advance ?? null} />
        </span>
      </label>

      <label className="client-field client-field--span-3" htmlFor="deal-advance-date">
        <span className="client-field__label">
          Дата аванса <span className="client-field__required">*</span>
        </span>
        <span
          className={
            errors.advanceDate
              ? 'field-error-tip__control field-error-tip__control--date field-error-tip__control--invalid'
              : 'field-error-tip__control field-error-tip__control--date'
          }
        >
          <input
            id="deal-advance-date"
            type="date"
            className="client-field__input"
            value={values.advanceDate}
            onChange={(event) => change('advanceDate', event.target.value)}
            disabled={disabled}
            required
            aria-required="true"
            aria-invalid={Boolean(errors.advanceDate)}
            aria-describedby={errors.advanceDate ? 'deal-advance-date-error' : undefined}
          />
          <FieldErrorTip id="deal-advance-date-error" message={errors.advanceDate ?? null} />
        </span>
      </label>

      <label className="client-field client-field--span-3" htmlFor="deal-vat-mode">
        <span className="client-field__label">НДС</span>
        <span
          className={
            errors.vatMode
              ? 'field-error-tip__control field-error-tip__control--select field-error-tip__control--invalid'
              : 'field-error-tip__control field-error-tip__control--select'
          }
        >
          <select
            id="deal-vat-mode"
            className="client-field__input"
            value={values.vatMode}
            onChange={(event) => change('vatMode', event.target.value as DealVatMode)}
            disabled={disabled}
            aria-invalid={Boolean(errors.vatMode)}
            aria-describedby={errors.vatMode ? 'deal-vat-mode-error' : undefined}
          >
            {DEAL_VAT_MODE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <FieldErrorTip id="deal-vat-mode-error" message={errors.vatMode ?? null} />
        </span>
      </label>

      <div className="client-form__actions client-field--span-6 deal-schedule__actions">
        <button
          type="button"
          className="client-button client-button--secondary"
          onClick={onSave}
          disabled={disabled}
        >
          {busy ? 'Сохранение…' : 'Сохранить параметры'}
        </button>
        <button
          type="button"
          className="client-button client-button--primary"
          onClick={onCreate}
          disabled={disabled || dealId === null}
          title={dealId === null ? 'Сначала сохраните сделку' : undefined}
        >
          {creating ? 'Формирование…' : 'Сформировать график'}
        </button>
      </div>

      {dealId === null ? (
        <p className="interactions__hint client-field--span-6">
          Сохраните сделку, чтобы сформировать график платежей
        </p>
      ) : null}

      {errorText ? (
        <p className="client-form__error client-field--span-6" role="alert">
          {errorText}
        </p>
      ) : null}

      {notice ? (
        <p className="deal-schedule__notice client-field--span-6" role="status">
          {notice}
        </p>
      ) : null}
    </>
  );
}
