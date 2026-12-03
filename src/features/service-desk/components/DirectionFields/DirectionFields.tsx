/**
 * Поля направления: название и описание друг под другом с подписями сверху
 * (как в карточке сделки), набор иконок — справа. При сужении окна сжимается
 * колонка полей; поля и иконки не переносятся на новую строку.
 */

import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import { DIRECTION_ICONS } from '../../config/directionIcons';

interface DirectionFieldsProps {
  title: string;
  description: string;
  icon: string;
  /** Ошибка названия: подсказка и красная рамка. */
  titleError?: string | null;
  disabled?: boolean;
  onTitleChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onIconChange: (icon: string) => void;
}

export function DirectionFields({
  title,
  description,
  icon,
  titleError = null,
  disabled = false,
  onTitleChange,
  onDescriptionChange,
  onIconChange,
}: DirectionFieldsProps) {
  return (
    <div className="sd-fields">
      <div className="sd-fields__inputs">
        <label className="sd-fields__field">
          <span className="sd-fields__label">Название</span>
          <span
            className={`field-error-tip__control${
              titleError ? ' field-error-tip__control--invalid' : ''
            }`}
          >
            <input
              className="dictionaries__input"
              value={title}
              onChange={(event) => onTitleChange(event.target.value)}
              aria-label="Название направления"
              maxLength={100}
              disabled={disabled}
            />
            <FieldErrorTip message={titleError} />
          </span>
        </label>
        <label className="sd-fields__field">
          <span className="sd-fields__label">Описание</span>
          <input
            className="dictionaries__input"
            value={description}
            onChange={(event) => onDescriptionChange(event.target.value)}
            aria-label="Описание направления"
            maxLength={300}
            disabled={disabled}
          />
        </label>
      </div>
      <div className="sd-fields__icons" role="group" aria-label="Иконка направления">
        {DIRECTION_ICONS.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`sd-settings__icon-button${
              icon === item.key ? ' sd-settings__icon-button--active' : ''
            }`}
            title={item.label}
            aria-label={item.label}
            aria-pressed={icon === item.key}
            onClick={() => onIconChange(item.key)}
            disabled={disabled}
          >
            {item.render()}
          </button>
        ))}
      </div>
    </div>
  );
}
