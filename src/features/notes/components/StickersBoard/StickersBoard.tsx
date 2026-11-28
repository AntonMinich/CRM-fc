/** Поле стикеров: создание, свободное размещение, автосохранение текста. */

import { useCallback, useEffect, useRef, useState } from 'react';

import { createSticker, deleteSticker, fetchStickers, updateSticker } from '../../api/notesApi';
import type { Sticker, StickerPatch } from '../../types';
import { StickerCard } from './StickerCard';
import './StickersBoard.css';

/** Задержка автосохранения текста после ввода. */
const TEXT_SAVE_DELAY_MS = 600;

type LoadStatus = 'loading' | 'ready' | 'error';

export function StickersBoard() {
  const [stickers, setStickers] = useState<Sticker[]>([]);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [creating, setCreating] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const textTimers = useRef(new Map<string, number>());
  const canvasRef = useRef<HTMLDivElement | null>(null);
  /** Размеры рабочей зоны: стикер не выходит за её границы. */
  const [bounds, setBounds] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const update = () => setBounds({ width: canvas.clientWidth, height: canvas.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [status, stickers.length]);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    void fetchStickers(controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return;
        setStickers(items);
        setStatus('ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('error');
      });
    return () => controller.abort();
  }, [reloadToken]);

  // Таймеры автосохранения снимаются при закрытии раздела.
  useEffect(() => {
    const timers = textTimers.current;
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const replaceSticker = useCallback((updated: Sticker) => {
    setStickers((previous) =>
      previous.map((item) => (item.id === updated.id ? updated : item)),
    );
  }, []);

  const patchSticker = useCallback(
    (id: string, patch: StickerPatch) => {
      void updateSticker(id, patch)
        .then(replaceSticker)
        .catch(() => undefined);
    },
    [replaceSticker],
  );

  /** HTML сохраняется автоматически с небольшой задержкой после ввода. */
  const saveContent = useCallback(
    (id: string, html: string) => {
      const timers = textTimers.current;
      const previous = timers.get(id);
      if (previous !== undefined) window.clearTimeout(previous);
      timers.set(
        id,
        window.setTimeout(() => {
          timers.delete(id);
          void updateSticker(id, { content: html })
            .then(replaceSticker)
            .catch(() => undefined);
        }, TEXT_SAVE_DELAY_MS),
      );
    },
    [replaceSticker],
  );

  const createNewSticker = useCallback(async () => {
    setCreating(true);
    try {
      const created = await createSticker();
      setStickers((previous) => [...previous, created]);
    } catch {
      /* ошибка создания: поле остаётся как было */
    } finally {
      setCreating(false);
    }
  }, []);

  const removeSticker = useCallback((id: string) => {
    if (!window.confirm('Удалить стикер?')) return;
    void deleteSticker(id)
      .then(() => {
        setStickers((previous) => previous.filter((item) => item.id !== id));
      })
      .catch(() => undefined);
  }, []);

  const canvasHeight = Math.max(
    780,
    ...stickers.map((sticker) => sticker.y + sticker.height + 40),
  );

  return (
    <div className="stickers">
      <div className="stickers__bar">
        <button
          type="button"
          className="create-button"
          onClick={() => void createNewSticker()}
          disabled={creating || status !== 'ready'}
        >
          {creating ? 'Создание…' : 'Создать стикер'}
        </button>
      </div>

      {status === 'loading' ? <p className="notes-state">Загрузка…</p> : null}
      {status === 'error' ? (
        <div className="notes-state">
          <p>Не удалось загрузить стикеры</p>
          <button type="button" className="client-more" onClick={() => setReloadToken((t) => t + 1)}>
            Повторить
          </button>
        </div>
      ) : null}
      {status === 'ready' ? (
        <div className="stickers__field">
          <div className="stickers__canvas" ref={canvasRef} style={{ minHeight: canvasHeight }}>
            {stickers.length === 0 ? (
              <p className="notes-state notes-state--empty">Стикеров пока нет</p>
            ) : null}
            {stickers.map((sticker, index) => (
              <StickerCard
                key={sticker.id}
                sticker={sticker}
                bounds={bounds}
                zIndex={index + 1}
                onPatch={patchSticker}
                onContentSave={saveContent}
                onDelete={removeSticker}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}