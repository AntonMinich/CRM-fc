/**
 * Поле выбора с поиском: ввод фильтрует список, подходящие варианты показываются
 * в выпадающем списке. Поиск выполняется на сервере переданным загрузчиком.
 *
 * Компонент общий для полей «Клиент» и «Поставщик»: он не знает, что именно
 * выбирается. При выбранном значении внутри поля справа показывается иконка
 * открытия карточки — высота поля при этом не меняется.
 */

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { OpenCardIcon } from '../../../../components/icons/OpenCardIcon';
import { useDebouncedValue } from '../../../clients/hooks/useDebouncedValue';
import './SearchSelect.css';

/** Задержка поиска по мере ввода. */
const SEARCH_DELAY_MS = 250;

interface SearchSelectProps<T> {
  /** Идентификатор поля: на него ссылается подпись. */
  id: string;
  value: T | null;
  placeholder: string;
  ariaLabel: string;
  getKey: (item: T) => string;
  getLabel: (item: T) => string;
  /** Дополнительная строка в варианте (например, телефон клиента). */
  getSecondary?: (item: T) => string;
  /** Загрузка подходящих вариантов по строке поиска. */
  loadOptions: (search: string, signal?: AbortSignal) => Promise<T[]>;
  disabled?: boolean;
  /** Неверное поле: красная рамка и значок ошибки (aria-invalid). */
  invalid?: boolean;
  /** Список вариантов открыт сразу при появлении поля. */
  autoOpen?: boolean;
  onSelect: (item: T | null) => void;
  /** Иконка открытия карточки внутри поля; показывается при выбранном значении. */
  onOpenCard?: (item: T) => void;
  openCardTitle?: string;
}

export function SearchSelect<T>({
  id,
  value,
  placeholder,
  ariaLabel,
  getKey,
  getLabel,
  getSecondary,
  loadOptions,
  disabled = false,
  invalid = false,
  autoOpen = false,
  onSelect,
  onOpenCard,
  openCardTitle = 'Открыть карточку',
}: SearchSelectProps<T>) {
  const [open, setOpen] = useState(autoOpen);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<T[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('ready');
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const fieldRef = useRef<HTMLDivElement | null>(null);
  const listId = useId();
  /** Положение списка: список показывается поверх содержимого и не обрезается рамкой окна. */
  const [menuBox, setMenuBox] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const debouncedQuery = useDebouncedValue(query, SEARCH_DELAY_MS);

  // Подходящие варианты: пустой запрос — первые записи списка.
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setStatus('loading');
    void loadOptions(debouncedQuery, controller.signal)
      .then((list) => {
        if (controller.signal.aborted) return;
        setItems(list);
        setActiveIndex(0);
        setStatus('ready');
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setItems([]);
        setStatus('error');
      });
    return () => controller.abort();
  }, [open, debouncedQuery, loadOptions]);

  // Клик вне списка закрывает его.
  useEffect(() => {
    if (!open) return;
    const handle = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [open]);

  /** Координаты списка: считаются по полю, чтобы список шёл поверх содержимого. */
  const positionMenu = useCallback(() => {
    const field = fieldRef.current;
    if (!field) return;
    const rect = field.getBoundingClientRect();
    const gap = 4;
    const maxMenuHeight = 248;
    const spaceBelow = window.innerHeight - rect.bottom - gap;
    const spaceAbove = rect.top - gap;
    // Недостаточно места снизу — список открывается вверх.
    const openUp = spaceBelow < maxMenuHeight && spaceAbove > spaceBelow;
    const available = Math.max(120, Math.min(maxMenuHeight, openUp ? spaceAbove : spaceBelow));
    setMenuBox({
      left: rect.left,
      width: rect.width,
      maxHeight: available,
      ...(openUp ? { bottom: window.innerHeight - rect.top + gap } : { top: rect.bottom + gap }),
    });
  }, []);

  // Положение списка пересчитывается при открытии, прокрутке и изменении окна.
  useEffect(() => {
    if (!open) {
      setMenuBox(null);
      return;
    }
    positionMenu();
    const handle = () => positionMenu();
    window.addEventListener('scroll', handle, true);
    window.addEventListener('resize', handle);
    return () => {
      window.removeEventListener('scroll', handle, true);
      window.removeEventListener('resize', handle);
    };
  }, [open, positionMenu]);

  const choose = (item: T) => {
    onSelect(item);
    setQuery(getLabel(item));
    setOpen(false);
  };

  /** Ввод: правка текста сбрасывает прежний выбор и запускает новый поиск. */
  const handleChange = (text: string) => {
    setQuery(text);
    setOpen(true);
    if (value && text !== getLabel(value)) onSelect(null);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) setOpen(true);
      else setActiveIndex((index) => Math.min(index + 1, items.length - 1));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
      return;
    }
    if (event.key === 'Enter') {
      if (open && items[activeIndex]) {
        event.preventDefault();
        choose(items[activeIndex]);
      }
      return;
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
    }
  };

  const inputValue = open ? query : value ? getLabel(value) : '';

  return (
    <div className="search-select" ref={rootRef} onKeyDown={handleKeyDown}>
      <div
        className={`search-select__field${value ? ' search-select__field--selected' : ''}`}
        ref={fieldRef}
      >
        <input
          id={id}
          className="client-field__input"
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          aria-invalid={invalid || undefined}
          autoComplete="off"
          placeholder={placeholder}
          value={inputValue}
          disabled={disabled}
          onChange={(event) => handleChange(event.target.value)}
          onFocus={() => {
            setQuery(value ? getLabel(value) : '');
            setOpen(true);
          }}
        />
        {value && onOpenCard ? (
          <button
            type="button"
            className="search-select__open"
            title={openCardTitle}
            aria-label={openCardTitle}
            onClick={() => onOpenCard(value)}
          >
            <OpenCardIcon />
          </button>
        ) : null}
      </div>

      {open ? (
        <ul
          className="search-select__menu"
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          style={
            menuBox
              ? {
                  position: 'fixed',
                  top: menuBox.top,
                  bottom: menuBox.bottom,
                  left: menuBox.left,
                  right: 'auto',
                  width: menuBox.width,
                  maxHeight: menuBox.maxHeight,
                }
              : undefined
          }
        >
          {status === 'loading' ? <li className="search-select__empty">Поиск…</li> : null}
          {status === 'ready' && items.length === 0 ? (
            <li className="search-select__empty">Ничего не найдено</li>
          ) : null}
          {status === 'error' ? <li className="search-select__empty">Ошибка поиска</li> : null}
          {items.map((item, index) => (
            <li
              key={getKey(item)}
              role="option"
              aria-selected={value ? getKey(item) === getKey(value) : false}
              className={`search-select__option${
                index === activeIndex ? ' search-select__option--active' : ''
              }`}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => choose(item)}
            >
              <span className="search-select__name">{getLabel(item)}</span>
              {getSecondary ? (
                <span className="search-select__secondary">{getSecondary(item)}</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
