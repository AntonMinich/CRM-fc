/**
 * Карточка сделки поверх текущей страницы: используется на «Главной» и в
 * карточке задачи. После закрытия пользователь остаётся на прежней странице.
 */

import { useEffect, useState } from 'react';

import { fetchDeal } from '../../api/dealsApi';
import type { Deal } from '../../types';
import { DealCreateModal } from '../DealCreateModal/DealCreateModal';

interface DealOverlayProps {
  /** Идентификатор открытой сделки; null — окно закрыто. */
  dealId: string | null;
  onClose: () => void;
  /** Изменения после сохранения: страница обновляет данные. */
  onChanged?: () => void;
}

export function DealOverlay({ dealId, onClose, onChanged }: DealOverlayProps) {
  const [deal, setDeal] = useState<Deal | null>(null);

  useEffect(() => {
    if (!dealId) {
      setDeal(null);
      return;
    }
    const controller = new AbortController();
    void fetchDeal(dealId, controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) setDeal(loaded);
      })
      .catch(() => {
        if (!controller.signal.aborted) onClose();
      });
    return () => controller.abort();
  }, [dealId, onClose]);

  if (!deal) return null;

  return (
    <DealCreateModal
      open
      crmType={deal.crmType}
      deal={deal}
      initialTab="main"
      onClose={onClose}
      onSaved={() => {
        onChanged?.();
        onClose();
      }}
      onScheduleChanged={() => undefined}
    />
  );
}
