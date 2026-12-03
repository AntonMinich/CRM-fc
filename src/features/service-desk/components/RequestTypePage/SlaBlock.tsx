/**
 * Блок «SLA» на странице типа запроса: время реакции и решения (число + единица
 * измерения рядом) и автозакрытие — всё в один ряд.
 */

import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';

/** Значения формы SLA (строки для полей ввода). */
export interface SlaForm {
  reactionValue: string;
  reactionUnit: 'hours' | 'days';
  resolutionValue: string;
  resolutionUnit: 'hours' | 'days';
  autoCloseDays: string;
}

interface SlaBlockProps {
  sla: SlaForm;
  errors: Record<string, string>;
  busy: boolean;
  onChange: (value: SlaForm) => void;
  onClearErrors: () => void;
  onSave: () => void;
}

/** Поле «число + единица измерения» в одном ряду. */
function SlaNumber({
  label,
  value,
  unit,
  error,
  placeholder,
  min,
  busy,
  onValue,
  onUnit,
  onClear,
}: {
  label: string;
  value: string;
  unit?: 'hours' | 'days';
  error: string | null;
  placeholder: string;
  min: number;
  busy: boolean;
  onValue: (next: string) => void;
  onUnit?: (next: 'hours' | 'days') => void;
  onClear: () => void;
}) {
  return (
    <label className="sd-fields__field">
      <span className="sd-fields__label">{label}</span>
      <span className="sd-sla__value">
        <span
          className={`field-error-tip__control${error ? ' field-error-tip__control--invalid' : ''}`}
        >
          <input
            type="number"
            min={min}
            className="dictionaries__input"
            value={value}
            onChange={(event) => {
              onValue(event.target.value);
              onClear();
            }}
            placeholder={placeholder}
            disabled={busy}
          />
          <FieldErrorTip message={error} />
        </span>
        {unit && onUnit ? (
          <select
            className="dictionaries__input sd-sla__unit"
            value={unit}
            onChange={(event) => onUnit(event.target.value as 'hours' | 'days')}
            aria-label={`Единица: ${label}`}
            disabled={busy}
          >
            <option value="hours">ч</option>
            <option value="days">д</option>
          </select>
        ) : null}
      </span>
    </label>
  );
}

export function SlaBlock({ sla, errors, busy, onChange, onClearErrors, onSave }: SlaBlockProps) {
  return (
    <section className="sd-calendar__block" aria-label="SLA">
      <h3 className="sd-settings__heading">SLA</h3>
      <div className="sd-settings__form">
        <div className="sd-sla__row">
          <SlaNumber
            label="Время реакции"
            value={sla.reactionValue}
            unit={sla.reactionUnit}
            error={errors.reaction_value ?? null}
            placeholder="Не задано"
            min={1}
            busy={busy}
            onValue={(next) => onChange({ ...sla, reactionValue: next })}
            onUnit={(next) => onChange({ ...sla, reactionUnit: next })}
            onClear={onClearErrors}
          />
          <SlaNumber
            label="Время решения"
            value={sla.resolutionValue}
            unit={sla.resolutionUnit}
            error={errors.resolution_value ?? null}
            placeholder="Не задано"
            min={1}
            busy={busy}
            onValue={(next) => onChange({ ...sla, resolutionValue: next })}
            onUnit={(next) => onChange({ ...sla, resolutionUnit: next })}
            onClear={onClearErrors}
          />
          <SlaNumber
            label="Автозакрытие после приёмки, рабочих дней"
            value={sla.autoCloseDays}
            error={errors.auto_close_days ?? null}
            placeholder="Отключено"
            min={0}
            busy={busy}
            onValue={(next) => onChange({ ...sla, autoCloseDays: next })}
            onClear={onClearErrors}
          />
        </div>
        <div className="sd-settings__form-actions sd-sla__actions">
          <button type="button" className="dictionaries__button" onClick={onSave} disabled={busy}>
            Сохранить
          </button>
        </div>
      </div>
    </section>
  );
}