/** Стикер: перетаскивание, размер, палитра, глаз, форматированный текст. */

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ClipboardEvent as ReactClipboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';

import { STICKER_COLORS, STICKER_LIMITS, stickerColor } from '../../config/stickerStyles';
import type { Sticker, StickerPatch } from '../../types';
import './StickerCard.css';

type DragMode = 'move' | 'resize-x' | 'resize-y' | 'resize-xy';

interface DragState {
  mode: DragMode;
  startX: number;
  startY: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface StickerCardProps {
  sticker: Sticker;
  /** Размеры рабочей зоны для ограничения перетаскивания. */
  bounds: { width: number; height: number };
  /** Порядок наложения: при перетаскивании стикер поднимается наверх. */
  zIndex: number;
  onPatch: (id: string, patch: StickerPatch) => void;
  onContentSave: (id: string, html: string) => void;
  onDelete: (id: string) => void;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ESCAPE_MAP[char] ?? char);
}

/** Плоский текст стикера -> безопасный HTML с переносами строк. */
function textToHtml(text: string): string {
  return escapeHtml(text).replace(/\r?\n/g, '<br>');
}

export function StickerCard({
  sticker,
  bounds,
  zIndex,
  onPatch,
  onContentSave,
  onDelete,
}: StickerCardProps) {
  const [plain, setPlain] = useState(sticker.text);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [frame, setFrame] = useState({
    x: sticker.x,
    y: sticker.y,
    width: sticker.width,
    height: sticker.height,
  });
  const [colorOpen, setColorOpen] = useState(false);
  const [toolbar, setToolbar] = useState<{ top: number; left: number } | null>(null);
  const colorRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPlain(sticker.text);
  }, [sticker.text]);

  // Внешнее обновление текста (например, после сохранения) — без потери каретки.
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const html = sticker.content ?? textToHtml(sticker.text);
    if (editor.innerHTML !== html && document.activeElement !== editor) {
      editor.innerHTML = html;
    }
  }, [sticker.id, sticker.content, sticker.text, sticker.hidden]);

  useEffect(() => {
    if (!drag) {
      setFrame({ x: sticker.x, y: sticker.y, width: sticker.width, height: sticker.height });
    }
  }, [drag, sticker.x, sticker.y, sticker.width, sticker.height]);

  // Перетаскивание и изменение размера: слушатели на время жеста.
  useEffect(() => {
    if (!drag) return;
    const handleMove = (event: PointerEvent) => {
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      const maxWidth = Math.min(STICKER_LIMITS.maxWidth, bounds.width);
      const maxHeight = Math.min(STICKER_LIMITS.maxHeight, bounds.height);
      if (drag.mode === 'move') {
        const maxX = Math.max(0, bounds.width - drag.width);
        const maxY = Math.max(0, bounds.height - drag.height);
        setFrame({
          x: clamp(drag.x + dx, 0, maxX),
          y: clamp(drag.y + dy, 0, maxY),
          width: drag.width,
          height: drag.height,
        });
        return;
      }
      setFrame({
        x: drag.x,
        y: drag.y,
        width:
          drag.mode === 'resize-y'
            ? drag.width
            : clamp(drag.width + dx, STICKER_LIMITS.minWidth, maxWidth),
        height:
          drag.mode === 'resize-x'
            ? drag.height
            : clamp(drag.height + dy, STICKER_LIMITS.minHeight, maxHeight),
      });
    };
    const handleUp = () => {
      setFrame((current) => {
        onPatch(sticker.id, {
          ...(drag.mode === 'move' ? { x: current.x, y: current.y } : {}),
          ...(drag.mode !== 'move' ? { width: current.width, height: current.height } : {}),
        });
        return current;
      });
      setDrag(null);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [bounds.height, bounds.width, drag, onPatch, sticker.id]);

  // Меню палитры: закрытие по клику вне.
  useEffect(() => {
    if (!colorOpen) return;
    const handleClick = (event: MouseEvent) => {
      if (!colorRef.current?.contains(event.target as Node)) setColorOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [colorOpen]);

  const startDrag = (event: ReactPointerEvent, mode: DragMode) => {
    if (event.button !== 0) return;
    event.preventDefault();
    setDrag({
      mode,
      startX: event.clientX,
      startY: event.clientY,
      x: frame.x,
      y: frame.y,
      width: frame.width,
      height: frame.height,
    });
  };

  /** Перетаскивание за карточку, кроме кнопок шапки и текста. */
  const startMove = (event: ReactPointerEvent) => {
    const target = event.target as HTMLElement;
    if (
      target.closest(
        '.sticker__controls, .sticker__text, .sticker__format, .sticker__resize, .sticker__masked',
      )
    ) {
      return;
    }
    startDrag(event, 'move');
  };

  const color = stickerColor(sticker.color);

  const commitEditor = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    setPlain(editor.innerText);
    onContentSave(sticker.id, editor.innerHTML);
  }, [onContentSave, sticker.id]);

  const refreshToolbar = useCallback(() => {
    const editor = editorRef.current;
    const card = cardRef.current;
    const selection = window.getSelection();
    if (
      !editor ||
      !card ||
      sticker.hidden ||
      !selection ||
      selection.rangeCount === 0 ||
      selection.isCollapsed
    ) {
      setToolbar(null);
      return;
    }
    const range = selection.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) {
      setToolbar(null);
      return;
    }
    const rect = range.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setToolbar(null);
      return;
    }
    const left = clamp(rect.left - cardRect.left, 4, Math.max(4, cardRect.width - 200));
    const above = rect.top - cardRect.top - 40;
    const top = above < 4 ? rect.bottom - cardRect.top + 6 : above;
    setToolbar({ top, left });
  }, [sticker.hidden]);

  // Плавающая панель следует за выделением.
  useEffect(() => {
    document.addEventListener('selectionchange', refreshToolbar);
    return () => document.removeEventListener('selectionchange', refreshToolbar);
  }, [refreshToolbar]);

  const handleInput = () => {
    commitEditor();
    refreshToolbar();
  };

  const handlePaste = (event: ReactClipboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    const text = event.clipboardData.getData('text/plain');
    document.execCommand('insertText', false, text);
  };

  const applyCommand = (command: 'bold' | 'italic') => {
    editorRef.current?.focus();
    document.execCommand(command);
    commitEditor();
    refreshToolbar();
  };

  /** Размер выделенного фрагмента в em относительно базового шрифта стикера. */
  const applyFragmentSize = (delta: number) => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection || selection.rangeCount === 0 || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    const startNode = range.startContainer;
    const startElement =
      startNode.nodeType === Node.ELEMENT_NODE
        ? (startNode as HTMLElement)
        : startNode.parentElement;
    const base = sticker.fontSize;
    const current = startElement ? Number.parseFloat(getComputedStyle(startElement).fontSize) : base;
    const nextEm = clamp(Math.round(((current / base) + delta) * 10) / 10, 0.6, 2);

    const span = document.createElement('span');
    span.style.fontSize = `${nextEm}em`;
    try {
      range.surroundContents(span);
    } catch {
      const fragment = range.extractContents();
      span.appendChild(fragment);
      range.insertNode(span);
    }
    const nextRange = document.createRange();
    nextRange.selectNodeContents(span);
    selection.removeAllRanges();
    selection.addRange(nextRange);
    commitEditor();
    refreshToolbar();
  };

  /** Сброс форматирования выделения: снять B/I и размер фрагмента. */
  const resetFormat = () => {
    const selection = window.getSelection();
    const editor = editorRef.current;
    if (!editor || !selection || selection.rangeCount === 0 || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    const fragment = range.extractContents();
    const nodes: Element[] = [
      ...Array.from(fragment.children),
      ...Array.from(fragment.querySelectorAll('*')),
    ];
    for (const element of nodes) {
      if (['B', 'STRONG', 'I', 'EM', 'SPAN'].includes(element.tagName)) {
        element.replaceWith(...Array.from(element.childNodes));
      }
    }
    range.insertNode(fragment);
    commitEditor();
    refreshToolbar();
  };

  return (
    <article
      ref={cardRef}
      className={`sticker${drag ? ' sticker--dragging' : ''}`}
      style={{
        left: frame.x,
        top: frame.y,
        width: frame.width,
        height: frame.height,
        backgroundColor: color.background,
        borderColor: color.border,
        zIndex: drag ? 1000 : zIndex,
      }}
      aria-label="Стикер"
      onPointerDown={startMove}
    >
      <header className="sticker__header">
        <div className="sticker__controls" onPointerDown={(event) => event.stopPropagation()}>
          {/* CONTROLS */}
          <button
            type="button"
            className="sticker__button"
            aria-label="Уменьшить шрифт"
            onClick={() => onPatch(sticker.id, { font_size: sticker.fontSize - 1 })}
            disabled={sticker.fontSize <= STICKER_LIMITS.minFontSize}
          >
            A−
          </button>
          <button
            type="button"
            className="sticker__button"
            aria-label="Увеличить шрифт"
            onClick={() => onPatch(sticker.id, { font_size: sticker.fontSize + 1 })}
            disabled={sticker.fontSize >= STICKER_LIMITS.maxFontSize}
          >
            A+
          </button>
          <div className="sticker__palette" ref={colorRef}>
            <button
              type="button"
              className="sticker__swatch"
              aria-label="Цвет стикера"
              aria-expanded={colorOpen}
              onClick={() => setColorOpen((open) => !open)}
              style={{ backgroundColor: color.background, borderColor: color.border }}
            />
            {colorOpen ? (
              <ul className="sticker__colors" role="listbox" aria-label="Цвет стикера">
                {STICKER_COLORS.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={item.id === sticker.color}
                      className={`sticker__color${
                        item.id === sticker.color ? ' sticker__color--selected' : ''
                      }`}
                      aria-label={item.label}
                      onClick={() => {
                        onPatch(sticker.id, { color: item.id });
                        setColorOpen(false);
                      }}
                      style={{ backgroundColor: item.background, borderColor: item.border }}
                    />
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <button
            type="button"
            className="sticker__button sticker__button--icon"
            aria-label={sticker.hidden ? 'Показать текст' : 'Скрыть текст'}
            aria-pressed={sticker.hidden}
            onClick={() => onPatch(sticker.id, { hidden: !sticker.hidden })}
          >
            <svg
              viewBox="0 0 18 18"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M2 9s2.6-4.5 7-4.5S16 9 16 9s-2.6 4.5-7 4.5S2 9 2 9Z" />
              {sticker.hidden ? <path d="M3 3l12 12" /> : <circle cx="9" cy="9" r="2" />}
            </svg>
          </button>
          <button
            type="button"
            className="sticker__button sticker__button--icon"
            aria-label="Удалить стикер"
            onClick={() => onDelete(sticker.id)}
          >
            <svg
              viewBox="0 0 18 18"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M4 5h10M7 5V3.5h4V5M5.5 5l.7 9.5h5.6L12.5 5" />
            </svg>
          </button>
        </div>
      </header>

      {toolbar ? (
        <div
          className="sticker__format"
          style={{ top: toolbar.top, left: toolbar.left }}
          onMouseDown={(event) => event.preventDefault()}
          role="toolbar"
          aria-label="Форматирование выделенного текста"
        >
          <button
            type="button"
            className="sticker__format-button"
            aria-label="Жирный"
            onClick={() => applyCommand('bold')}
          >
            <b>B</b>
          </button>
          <button
            type="button"
            className="sticker__format-button"
            aria-label="Курсив"
            onClick={() => applyCommand('italic')}
          >
            <i>I</i>
          </button>
          <button
            type="button"
            className="sticker__format-button"
            aria-label="Уменьшить размер фрагмента"
            onClick={() => applyFragmentSize(-0.1)}
          >
            A−
          </button>
          <button
            type="button"
            className="sticker__format-button"
            aria-label="Увеличить размер фрагмента"
            onClick={() => applyFragmentSize(0.1)}
          >
            A+
          </button>
          <button
            type="button"
            className="sticker__format-button"
            aria-label="Сбросить форматирование"
            onClick={resetFormat}
          >
            ⟲
          </button>
        </div>
      ) : null}

      {sticker.hidden ? (
        <div className="sticker__masked" aria-label="Текст скрыт">
          {'*'.repeat(plain.length)}
        </div>
      ) : (
        <div
          ref={editorRef}
          className="sticker__text"
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="Текст стикера"
          style={{ fontSize: sticker.fontSize }}
          onInput={handleInput}
          onMouseUp={refreshToolbar}
          onKeyUp={refreshToolbar}
          onBlur={() => setToolbar(null)}
          onPaste={handlePaste}
        />
      )}

      <span
        className="sticker__resize sticker__resize--x"
        onPointerDown={(event) => startDrag(event, 'resize-x')}
        aria-hidden="true"
      />
      <span
        className="sticker__resize sticker__resize--y"
        onPointerDown={(event) => startDrag(event, 'resize-y')}
        aria-hidden="true"
      />
      <span
        className="sticker__resize sticker__resize--xy"
        onPointerDown={(event) => startDrag(event, 'resize-xy')}
        aria-hidden="true"
      />
    </article>
  );
}