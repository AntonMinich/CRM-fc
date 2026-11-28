/**
 * Глобальные напоминания: опрос сервера раз в минуту и сразу при входе.
 *
 * Напоминания и сроки внесения результата попадают в колокольчик на сервере;
 * всплывающих карточек с действиями больше нет. Здесь же показывается
 * всплывающее уведомление о создании взаимодействия.
 */

import { useCallback, useEffect, useState } from 'react';

import { Toast } from '../../../../components/Toast/Toast';
import { subscribeToastMessage } from '../../../../components/Toast/toastBus';
import { fetchReminders } from '../../api/interactionsApi';
import { REMINDER_POLL_MS } from '../../config/interactionFields';
import { refreshInteractionsOverdue } from '../../store/interactionsBadge';

export function ReminderNotifications() {
  /** Краткое подтверждение действий. */
  const [toast, setToast] = useState<{ message: string; version: number } | null>(null);

  const poll = useCallback(async (signal?: AbortSignal) => {
    try {
      // Счётчик просроченных для заголовка вкладки CRM обновляется вместе с опросом.
      try {
        await refreshInteractionsOverdue(signal);
      } catch {
        // Счётчик не критичен.
      }
      // Запрос напоминаний создаёт уведомления в колокольчике на сервере.
      await fetchReminders(signal);
    } catch {
      // Нет связи: повторим в следующий опрос.
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void poll(controller.signal);
    const timer = window.setInterval(() => void poll(), REMINDER_POLL_MS);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [poll]);

  // Всплывающее уведомление о создании взаимодействия показывает этот хост:
  // окно формы закрывается, а сообщение должно остаться в правом нижнем углу.
  useEffect(
    () =>
      subscribeToastMessage((message) => {
        setToast({ message, version: Date.now() });
      }),
    [],
  );

  return (
    <Toast
      visible={toast !== null}
      version={toast?.version ?? 0}
      onClose={() => setToast(null)}
    >
      {toast?.message ?? ''}
    </Toast>
  );
}
