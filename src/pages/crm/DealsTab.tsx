import { useCallback, useEffect, useRef, useState } from 'react';

import { CreateNotice } from '../../features/crm/components/CreateNotice/CreateNotice';
import { CRMToolbar } from '../../features/crm/components/CRMToolbar/CRMToolbar';
import { KanbanBoard } from '../../features/crm/components/KanbanBoard/KanbanBoard';
import { EMPTY_COLUMN_TOTALS } from '../../features/crm/config/columns';
import {
  dealsCrmColumns,
  readDealsCrm,
  storeDealsCrm,
  type DealsCrmType,
} from '../../features/crm/config/crmType';
import type { KanbanColumn } from '../../features/crm/types';

/** Сколько показывается уведомление-заглушка (раздел 6 ТЗ на канбан). */
const NOTICE_TIMEOUT_MS = 3500;

/**
 * Столбцы доски: набор зависит от выбранного типа CRM, итоги — явный ноль.
 * Расчёт сумм не подключён.
 */
function columnsFor(crmType: DealsCrmType): readonly KanbanColumn[] {
  return dealsCrmColumns(crmType).map((column) => ({
    ...column,
    totals: EMPTY_COLUMN_TOTALS,
  }));
}

/**
 * Вкладка «Сделки»: прежняя панель действий с кнопкой «Создать» и канбан
 * без изменения согласованного поведения.
 */
export function DealsTab() {
  const [noticeVisible, setNoticeVisible] = useState(false);
  /** Тип CRM: выбор сохраняется в браузере, по умолчанию «Авто». */
  const [crmType, setCrmType] = useState<DealsCrmType>(readDealsCrm);
  const noticeTimer = useRef<number | null>(null);

  const changeCrmType = useCallback((value: DealsCrmType) => {
    setCrmType(value);
    storeDealsCrm(value);
  }, []);

  const clearNoticeTimer = useCallback(() => {
    if (noticeTimer.current !== null) {
      window.clearTimeout(noticeTimer.current);
      noticeTimer.current = null;
    }
  }, []);

  /** Повторное нажатие перезапускает таймер, а не добавляет второе уведомление. */
  const handleCreate = useCallback(() => {
    clearNoticeTimer();
    setNoticeVisible(true);
    noticeTimer.current = window.setTimeout(() => {
      noticeTimer.current = null;
      setNoticeVisible(false);
    }, NOTICE_TIMEOUT_MS);
  }, [clearNoticeTimer]);

  useEffect(() => clearNoticeTimer, [clearNoticeTimer]);

  return (
    <div className="crm-view">
      <CRMToolbar
        onCreate={handleCreate}
        crmType={crmType}
        onCrmTypeChange={changeCrmType}
      />
      <KanbanBoard columns={columnsFor(crmType)} />
      <CreateNotice visible={noticeVisible} />
    </div>
  );
}
