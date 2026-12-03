/**
 * Блок «SLA» на странице типа запроса.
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

export function SlaBlock({ sla, errors, busy, onChange, onClearErrors, onSave }: SlaBlockProps) {
  const field = (
    key: 'reaction_value' | 'resolution_value' | 'auto_close_days',
    label: string,
    value: string,
    min: number,
    placeholder: string,
    onValue: (next: string) => void,
  ) => (
    <label className="sd-fields__field">
      <span className="sd-fields__label">{label}</span>
      <span
        className={`field-error-tip__control${
          errors[key] ? ' field-error-tip__control--invalid' : ''
        }`}
      >
        <input
          type="number"
          min={min}
          className="dictionaries__input"
          value={value}
          onChange={(event) => {
            onValue(event.target.value);
            onClearErrors();
          }}
          placeholder={placeholder}
          disabled={busy}
        />
        <FieldErrorTip message={errors[key] ?? null} />
      </span>
    </label>
  );

  return (
    <section className="sd-calendar__block" aria-label="SLA">
      <h3 className="sd-settings__heading">SLA</h3>
      <div className="sd-settings__form">
        <div className="sd-fields">
          <div className="sd-fields__inputs">
            {field('reaction_value', 'Время реакции', sla.reactionValue, 1, 'Не задано', (next) =>
              onChange({ ...sla, reactionValue: next }),
            )}
            <label className="sd-fields__field">
              <span className="sd-fields__label">Единица реакции</span>
              <select
                className="dictionaries__input"
                value={sla.reactionUnit}
                onChange={(event) =>
                  onChange({ ...sla, reactionUnit: event.target.value as 'hours' | 'days' })
                }
                disabled={busy}
              >
                <option value="hours">рабочие часы</option>
                <option value="days">рабочие дни</option>
              </select>
            </label>
            {field('resolution_value', 'Время решения', sla.resolutionValue, 1, 'Не задано', (next) =>
              onChange({ ...sla, resolutionValue: next }),
            )}
            <label className="sd-fields__field">
              <span className="sd-fields__label">Единица решения</span>
              <select
                className="dictionaries__input"
                value={sla.resolutionUnit}
                onChange={(event) =>
                  onChange({ ...sla, resolutionUnit: event.target.value as 'hours' | 'days' })
                }
                disabled={busy}
              >
                <option value="hours">рабочие часы</option>
                <option value="days">рабочие дни</option>
              </select>
            </label>
            {field(
              'auto_close_days',
              'Автозакрытие после приёмки, рабочих дней',
              sla.autoCloseDays,
              0,
              'Отключено',
              (next) => onChange({ ...sla, autoCloseDays: next }),
            )}
          </div>
        </div>
        <div className="sd-settings__form-actions">
          <button type="button" className="dictionaries__button" onClick={onSave} disabled={busy}>
            Сохранить
          </button>
        </div>
      </div>
    </section>
  );
}