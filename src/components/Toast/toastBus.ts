/**
 * Общая шина всплывающих уведомлений: сообщение показывается в правом нижнем
 * углу поверх любого окна, поэтому его отправляет форма, а показывает
 * глобальный компонент напоминаний.
 */

type ToastListener = (message: string) => void;

let listeners: ToastListener[] = [];

/** Показать всплывающее уведомление. */
export function showToastMessage(message: string): void {
  for (const listener of listeners) listener(message);
}

/** Подписка на уведомления: возвращает функцию отписки. */
export function subscribeToastMessage(listener: ToastListener): () => void {
  listeners = [...listeners, listener];
  return () => {
    listeners = listeners.filter((item) => item !== listener);
  };
}