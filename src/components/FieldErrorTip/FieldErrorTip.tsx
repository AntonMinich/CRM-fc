/**
 * Ошибка поля: значок «!» в круге у правого края поля и всплывающая подсказка.
 *
 * Подсказка позиционируется фиксированно (position: fixed), поэтому не
 * обрезается прокруткой и границами блоков и не участвует в раскладке.
 * Открывается при наведении и фокусе, закрывается по Esc; если справа или снизу
 * места нет, открывается в другую сторону.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';

import './FieldErrorTip.css';

interface FieldErrorTipProps {
  /** Текст ошибки; пустое значение — значка нет. */
  message: string | null;
  /** Идентификатор значка для aria-describedby поля. */
  id?: string;
  /** Дополнительное содержимое подсказки (например, ссылка на дубль). */
  children?: ReactNode;
}

/** Отступ подсказки от края окна. */
const VIEWPORT_MARGIN = 8;

/** Зазор между значком и подсказкой. */
const TIP_GAP = 6;

/** Задержка закрытия: успевает ли курсор перейти на подсказку со ссылкой. */
const CLOSE_DELAY_MS = 200;

export function FieldErrorTip({ message, id, children }: FieldErrorTipProps) {
  const [open, setOpen] = useState(false);
  const iconRef = useRef<HTMLSpanElement | null>(null);
  const tipRef = useRef<HTMLSpanElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [tipStyle, setTipStyle] = useState<CSSProperties>({
    top: 0,
    left: 0,
    visibility: 'hidden',
  });

  /** Подсказка со ссылкой: остаётся открытой, пока курсор на ней. */
  const interactive = Boolean(children);

  /** Положение подсказки: справа от значка, иначе слева; снизу, иначе сверху. */
  const place = useCallback(() => {
    const icon = iconRef.current?.getBoundingClientRect();
    const tip = tipRef.current?.getBoundingClientRect();
    if (!icon || !tip) return;

    const width = tip.width;
    const height = tip.height;
    const rightEdge = window.innerWidth - VIEWPORT_MARGIN;
    const bottomEdge = window.innerHeight - VIEWPORT_MARGIN;

    let left = icon.right + TIP_GAP;
    if (left + width > rightEdge) left = icon.left - TIP_GAP - width;
    left = Math.max(VIEWPORT_MARGIN, Math.min(left, rightEdge - width));

    let top = icon.bottom + TIP_GAP;
    if (top + height > bottomEdge) top = icon.top - TIP_GAP - height;
    top = Math.max(VIEWPORT_MARGIN, Math.min(top, bottomEdge - height));

    setTipStyle({ top, left, visibility: 'visible' });
  }, []);

  const cancelClose = useCallback(() => {
    if (closeTimerRef.current === null) return;
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  }, []);

  const openTip = useCallback(() => {
    cancelClose();
    setOpen(true);
  }, [cancelClose]);

  // Небольшая задержка: курсор успевает перейти со значка на подсказку со ссылкой.
  const closeTip = useCallback(() => {
    cancelClose();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setOpen(false);
    }, CLOSE_DELAY_MS);
  }, [cancelClose]);

  useEffect(() => () => cancelClose(), [cancelClose]);

  // Положение пересчитывается при открытии и при прокрутке окна или карточки.
  useLayoutEffect(() => {
    if (!open) return;
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, place, message]);

  if (!message) return null;

  return (
    <>
      <span
        ref={iconRef}
        id={id}
        className="field-error-tip__icon"
        role="img"
        tabIndex={0}
        aria-label={message}
        onMouseEnter={openTip}
        onMouseLeave={closeTip}
        onFocus={openTip}
        onBlur={closeTip}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            // Esc закрывает только подсказку, карточку не закрывает.
            event.preventDefault();
            event.stopPropagation();
            cancelClose();
            setOpen(false);
          }
        }}
      >
        !
      </span>
      {open ? (
        <span
          ref={tipRef}
          className={`field-error-tip__bubble${
            interactive ? ' field-error-tip__bubble--interactive' : ''
          }`}
          role="tooltip"
          style={tipStyle}
          onMouseEnter={cancelClose}
          onMouseLeave={closeTip}
        >
          {message}
          {children}
        </span>
      ) : null}
    </>
  );
}