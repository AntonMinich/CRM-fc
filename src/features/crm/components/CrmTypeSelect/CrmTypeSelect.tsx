/** Кастомный выпадающий список выбора CRM: клавиатура, клик вне, тёмное меню. */

import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { DEALS_CRM_TYPES, type DealsCrmType } from '../../config/crmType';
import './CrmTypeSelect.css';

interface CrmTypeSelectProps {
  value: DealsCrmType;
  onChange: (value: DealsCrmType) => void;
}

export function CrmTypeSelect({ value, onChange }: CrmTypeSelectProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(() =>
    Math.max(
      0,
      DEALS_CRM_TYPES.findIndex((option) => option.value === value),
    ),
  );
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const listId = useId();

  const current = DEALS_CRM_TYPES.find((option) => option.value === value) ?? DEALS_CRM_TYPES[0];
  const lastIndex = DEALS_CRM_TYPES.length - 1;

  // Клик вне списка закрывает меню.
  useEffect(() => {
    if (!open) return;
    const handleClick = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [open]);

  const openMenu = (index = Math.max(0, DEALS_CRM_TYPES.findIndex((option) => option.value === value))) => {
    setActiveIndex(index);
    setOpen(true);
  };

  const choose = (index: number) => {
    const option = DEALS_CRM_TYPES[index];
    if (option) onChange(option.value);
    setOpen(false);
    buttonRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = Math.max(
      0,
      DEALS_CRM_TYPES.findIndex((option) => option.value === value),
    );
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (!open) openMenu((currentIndex + 1) % DEALS_CRM_TYPES.length);
        else setActiveIndex((index) => (index >= lastIndex ? 0 : index + 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (!open) openMenu((currentIndex - 1 + DEALS_CRM_TYPES.length) % DEALS_CRM_TYPES.length);
        else setActiveIndex((index) => (index <= 0 ? lastIndex : index - 1));
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (!open) openMenu();
        else choose(activeIndex);
        break;
      case 'Escape':
        if (open) {
          event.preventDefault();
          setOpen(false);
        }
        break;
      case 'Tab':
        if (open) setOpen(false);
        break;
      default:
        break;
    }
  };

  return (
    <div className="crm-type" ref={rootRef} onKeyDown={handleKeyDown}>
      <button
        type="button"
        id="deals-crm"
        className="crm-type__button"
        ref={buttonRef}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${DEALS_CRM_TYPES[activeIndex].value}` : undefined}
        aria-label={`CRM: ${current.label}`}
        onClick={() => (open ? setOpen(false) : openMenu())}
      >
        <span className="crm-type__label">CRM:</span>
        <span className="crm-type__value">{current.label}</span>
        <svg
          className="crm-type__chevron"
          viewBox="0 0 12 12"
          width="12"
          height="12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M3 4.5 6 7.5 9 4.5" />
        </svg>
      </button>

      {open ? (
        <ul className="crm-type__menu" id={listId} role="listbox" aria-label="CRM">
          {DEALS_CRM_TYPES.map((option, index) => {
            const selected = option.value === value;
            return (
              <li
                key={option.value}
                id={`${listId}-${option.value}`}
                className={`crm-type__option${
                  selected ? ' crm-type__option--selected' : ''
                }${index === activeIndex ? ' crm-type__option--active' : ''}`}
                role="option"
                aria-selected={selected}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(index)}
              >
                <span className="crm-type__check" aria-hidden="true">
                  {selected ? (
                    <svg
                      viewBox="0 0 14 14"
                      width="14"
                      height="14"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      focusable="false"
                    >
                      <path d="M2.5 7.5 5.5 10.5 11.5 4" />
                    </svg>
                  ) : null}
                </span>
                {option.label}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}