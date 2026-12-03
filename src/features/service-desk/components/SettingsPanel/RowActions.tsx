/**
 * Кнопки-иконки строки справочника Service Desk: переключатель активности,
 * правка и удаление. Общий компонент для блоков «Направления» и «Шаблоны».
 */

import { CheckIcon, CrossIcon, PencilIcon, ToggleIcon, TrashIcon } from './panelIcons';

interface RowActionsProps {
  /** Текущее состояние активности: переключатель показывает его подсказкой. */
  isActive: boolean;
  /** Подпись действия правки: «Изменить» или «Переименовать». */
  editLabel: string;
  /** Что удаляется: подпись для aria-label кнопки удаления. */
  deleteLabel: string;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
  /** В режиме правки вместо переключателя и карандаша — «Сохранить» и «Отмена». */
  editing?: boolean;
  onSave?: () => void;
  onCancel?: () => void;
  disabled?: boolean;
  /** Корзина недоступна: строку удалить нельзя (используется в шаблонах). */
  deleteDisabled?: boolean;
  /** Подсказка недоступной корзины. */
  deleteTitle?: string;
}

export function RowActions({
  isActive,
  editLabel,
  deleteLabel,
  onToggle,
  onEdit,
  onDelete,
  editing = false,
  onSave,
  onCancel,
  disabled = false,
  deleteDisabled = false,
  deleteTitle,
}: RowActionsProps) {
  return (
    <span className="sd-row-actions">
      {editing ? (
        <>
          <button
            type="button"
            className="sd-icon-button sd-icon-button--on"
            title="Сохранить"
            aria-label="Сохранить"
            onClick={onSave}
            disabled={disabled}
          >
            <CheckIcon />
          </button>
          <button
            type="button"
            className="sd-icon-button"
            title="Отмена"
            aria-label="Отмена"
            onClick={onCancel}
            disabled={disabled}
          >
            <CrossIcon />
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className={`sd-icon-button sd-icon-button--toggle ${
              isActive ? 'sd-icon-button--on' : 'sd-icon-button--off'
            }`}
            title={isActive ? 'Активно' : 'Неактивно'}
            aria-label={isActive ? 'Активно' : 'Неактивно'}
            aria-pressed={isActive}
            onClick={onToggle}
            disabled={disabled}
          >
            <ToggleIcon on={isActive} />
          </button>
          <button
            type="button"
            className="sd-icon-button"
            title={editLabel}
            aria-label={editLabel}
            onClick={onEdit}
            disabled={disabled}
          >
            <PencilIcon />
          </button>
        </>
      )}

      <button
        type="button"
        className="sd-icon-button sd-icon-button--danger"
        title={deleteDisabled ? (deleteTitle ?? 'Удалить') : 'Удалить'}
        aria-label={`Удалить: ${deleteLabel}`}
        onClick={onDelete}
        disabled={disabled || deleteDisabled}
      >
        <TrashIcon />
      </button>
    </span>
  );
}
