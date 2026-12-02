import { useCallback, useEffect, useMemo, useState } from 'react';

import { CRMToolbar } from '../../features/crm/components/CRMToolbar/CRMToolbar';
import { DealCreateModal } from '../../features/crm/components/DealCreateModal/DealCreateModal';
import { KanbanBoard } from '../../features/crm/components/KanbanBoard/KanbanBoard';
import {
  DealApiError,
  fetchDeals,
  updateDeal,
  type DealsFilter,
} from '../../features/crm/api/dealsApi';
import { fetchResponsibleUsers } from '../../features/clients/api/clientsApi';
import type { ResponsibleUser } from '../../features/clients/types';
import { EMPTY_COLUMN_TOTALS } from '../../features/crm/config/columns';
import {
  dealCommitteeStageId,
  dealLeaseItemRequired,
  dealScheduleStageId,
  dealsCrmColumns,
  isDealInitialStage,
  readCollapsedPart,
  readDealsCrm,
  storeCollapsedPart,
  storeDealsCrm,
  type DealsCrmType,
} from '../../features/crm/config/crmType';
import { dealCardValue } from '../../features/crm/utils/dealValue';
import { useDebouncedValue } from '../../features/clients/hooks/useDebouncedValue';
import type {
  ColumnTotals,
  Deal,
  DealLeaseContractResult,
  KanbanColumn,
  KanbanColumnConfig,
} from '../../features/crm/types';

/** Задержка поиска по мере ввода. */
const SEARCH_DELAY_MS = 300;

/**
 * Столбец с карточками: у столбца с частями («Завершено») карточки хранят сами
 * части, а не объединяющий столбец. Итоги — явный ноль: расчёт не подключён.
 */
function withDeals(column: KanbanColumnConfig, deals: readonly Deal[]): KanbanColumn {
  const { children, ...rest } = column;
  if (children?.length) {
    return {
      ...rest,
      totals: EMPTY_COLUMN_TOTALS,
      deals: [],
      children: children.map((child) => withDeals(child, deals)),
    };
  }
  const columnDeals = deals.filter((deal) => deal.status === column.id);
  return { ...rest, totals: totalsFor(columnDeals), deals: columnDeals };
}

/**
 * Итог столбца — сумма значений, которые показаны в карточках этого столбца
 * (с учётом отбора и поиска). На первом этапе («Новая») это «Потенциал» сделки,
 * на остальных — стоимость действующего графика, а без графика — «Потенциал».
 */
function totalsFor(columnDeals: readonly Deal[]): ColumnTotals {
  const sum = columnDeals.reduce(
    (total, deal) =>
      total +
      dealCardValue(
        isDealInitialStage(deal.crmType, deal.status),
        deal.potential,
        deal.activeScheduleValue,
      ),
    0,
  );
  return { totalContractValueBYN: Math.round(sum * 100) / 100, state: 'ready' };
}

/**
 * Столбцы доски: сделки выбранной CRM разложены по статусу (идентификатору
 * столбца).
 */
function columnsFor(crmType: DealsCrmType, deals: readonly Deal[]): readonly KanbanColumn[] {
  return dealsCrmColumns(crmType).map((column) => withDeals(column, deals));
}

/**
 * Вкладка «Сделки»: панель действий с кнопкой «Создать», канбан сделок выбранной
 * CRM и просмотр сделки. Кнопка открывает карточку создания сделки.
 */
export function DealsTab() {
  /** Тип CRM: выбор сохраняется в браузере, по умолчанию «Авто». */
  const [crmType, setCrmType] = useState<DealsCrmType>(readDealsCrm);
  /** Свёрнутая часть «Завершено»: своя для каждой CRM, сохраняется в браузере. */
  const [collapsedPart, setCollapsedPart] = useState<string | null>(() =>
    readCollapsedPart(crmType),
  );
  /** Окно создания сделки: открывается кнопкой «Создать». */
  const [createOpen, setCreateOpen] = useState(false);
  /** Сделки выбранной CRM для канбана. */
  const [deals, setDeals] = useState<Deal[]>([]);
  /** Сделка, открытая из канбана для редактирования; null — карточка закрыта. */
  const [editDeal, setEditDeal] = useState<Deal | null>(null);
  /** Поиск и отбор по дате создания: применяются к выбранной CRM. */
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, SEARCH_DELAY_MS);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  /** Отбор по ответственным: идентификаторы выбранных пользователей. */
  const [responsible, setResponsible] = useState<string[]>([]);
  /** Справочник пользователей для отбора по ответственному. */
  const [users, setUsers] = useState<ResponsibleUser[]>([]);
  /** Сообщение о результате переноса карточки (например, о формировании договора). */
  const [notice, setNotice] = useState<string | null>(null);
  /** Вкладка карточки, которая открывается после переноса (этап с обязательными полями). */
  const [openTab, setOpenTab] = useState<'main' | 'schedule' | 'leaseItem'>('main');

  // Справочник ответственных нужен отбору: загружается один раз при открытии.
  useEffect(() => {
    const controller = new AbortController();
    void fetchResponsibleUsers(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setUsers(list);
      })
      .catch(() => {
        if (!controller.signal.aborted) setUsers([]);
      });
    return () => controller.abort();
  }, []);

  const filters = useMemo<DealsFilter>(
    () => ({ search: debouncedSearch.trim(), dateFrom, dateTo, responsible }),
    [debouncedSearch, dateFrom, dateTo, responsible],
  );

  const reload = useCallback(
    async (type: DealsCrmType, activeFilters: DealsFilter, signal?: AbortSignal) => {
      try {
        const list = await fetchDeals(type, activeFilters, signal);
        if (signal?.aborted) return;
        setDeals(list);
      } catch {
        if (signal?.aborted) return;
        setDeals([]);
      }
    },
    [],
  );

  // Смена CRM, отбора или поиска перезагружает сделки этой CRM.
  useEffect(() => {
    const controller = new AbortController();
    void reload(crmType, filters, controller.signal);
    return () => controller.abort();
  }, [crmType, filters, reload]);

  /** Сброс отбора и поиска: показываются все сделки выбранной CRM. */
  const handleReset = useCallback(() => {
    setSearch('');
    setDateFrom('');
    setDateTo('');
    setResponsible([]);
  }, []);

  const hasFilter =
    search.trim() !== '' || dateFrom !== '' || dateTo !== '' || responsible.length > 0;

  const changeCrmType = useCallback((value: DealsCrmType) => {
    setCrmType(value);
    storeDealsCrm(value);
    // У каждой CRM своё сохранённое состояние свёрнутых частей.
    setCollapsedPart(readCollapsedPart(value));
  }, []);

  /** Сворачивание части «Завершено»: состояние сохраняется для этой CRM. */
  const handleTogglePart = useCallback(
    (partId: string | null) => {
      setCollapsedPart(partId);
      storeCollapsedPart(crmType, partId);
    },
    [crmType],
  );

  const handleCreate = useCallback(() => {
    setEditDeal(null);
    setOpenTab('main');
    setCreateOpen(true);
  }, []);

  /** Открытие карточки по клику: всегда на вкладке «Сделка». */
  const handleOpenDeal = useCallback((deal: Deal) => {
    setOpenTab('main');
    setEditDeal(deal);
  }, []);

  /** Закрытие карточки: вместе закрываются и создание, и редактирование. */
  const handleCloseModal = useCallback(() => {
    setCreateOpen(false);
    setEditDeal(null);
  }, []);

  /** Сообщение о результате формирования договора при переходе на этап. */
  const applyContractNotice = useCallback((contract: DealLeaseContractResult | null) => {
    if (!contract) return;
    setNotice(
      contract.created
        ? 'Договор лизинга сформирован'
        : 'Договор не сформирован: нет действующего графика',
    );
  }, []);

  /** Успешное создание или сохранение: окно закрывается, канбан обновляется. */
  const handleSaved = useCallback(
    (contract?: DealLeaseContractResult | null) => {
      setCreateOpen(false);
      setEditDeal(null);
      applyContractNotice(contract ?? null);
      void reload(crmType, filters);
    },
    [applyContractNotice, crmType, filters, reload],
  );

  /**
   * Перенос карточки в другой столбец: статус меняется, канбан перечитывается.
   * Этап с графиком открывает карточку на вкладке «График»; для «Подготовки
   * документов» карточка не открывается — показывается уведомление о договоре.
   */
  const handleDropDeal = useCallback(
    async (dealId: string, status: string) => {
      const target = deals.find((item) => item.id === dealId);
      if (!target || target.status === status) return;
      setNotice(null);

      // Этап, где обязателен «Предмет лизинга», а поля пусты: карточка
      // открывается на этой вкладке, переход этапа — после заполнения.
      if (
        dealLeaseItemRequired(crmType, status) &&
        !target.leaseItemUnknown &&
        (target.leaseItemMarkId === null ||
          target.leaseItemModelId === null ||
          target.leaseItemYear === null ||
          target.leaseItemMileage === null)
      ) {
        setOpenTab('leaseItem');
        setEditDeal({ ...target, status });
        return;
      }

      // Этап «Комитет» требует действующий график: без него карточка открывается
      // на вкладке «График», чтобы график можно было сформировать.
      if (dealCommitteeStageId(crmType) === status && target.activeScheduleValue === null) {
        setOpenTab('schedule');
        setEditDeal(target);
        return;
      }

      try {
        const { contract } = await updateDeal(dealId, {
          title: target.title,
          client_id: target.clientId,
          manager_user_id: target.managerUserId,
          status,
          comment: target.comment,
          potential: target.potential,
          supplier_id: target.supplierId,
          channel_value_id: target.channelValueId,
          loss_reason_value_id: target.lossReasonValueId,
          lease_term_months: target.leaseTermMonths,
          lease_rate_percent: target.leaseRatePercent,
          advance_amount: target.advanceAmount,
          advance_date: target.advanceDate,
          vat_mode: target.vatMode,
          lease_value: target.leaseValue,
          lease_item_mark_id: target.leaseItemMarkId,
          lease_item_model_id: target.leaseItemModelId,
          lease_item_year: target.leaseItemYear,
          lease_item_mileage: target.leaseItemMileage,
          lease_item_unknown: target.leaseItemUnknown,
        });
        applyContractNotice(contract);
        // Этап, где нужен график: карточка открывается на вкладке «График».
        if (dealScheduleStageId(crmType) === status) {
          setOpenTab('schedule');
          setEditDeal({ ...target, status });
        }
        void reload(crmType, filters);
      } catch (error) {
        // Причина отклонения перехода показывается точнее общего сообщения.
        const fieldMessage =
          error instanceof DealApiError ? (error.fieldErrors?.status ?? null) : null;
        setNotice(
          fieldMessage ??
            (error instanceof Error ? error.message : 'Не удалось изменить статус сделки'),
        );
      }
    },
    [applyContractNotice, crmType, deals, filters, reload],
  );

  /**
   * Сформирован или сменён действующий график: окно остаётся открытым, но
   * канбан перечитывается — сумма столбца берёт стоимость действующего графика.
   */
  const handleScheduleChanged = useCallback(() => {
    void reload(crmType, filters);
  }, [crmType, filters, reload]);

  return (
    <div className="crm-view">
      <CRMToolbar
        onCreate={handleCreate}
        crmType={crmType}
        onCrmTypeChange={changeCrmType}
        search={search}
        onSearchChange={setSearch}
        dateFrom={dateFrom}
        onDateFromChange={setDateFrom}
        dateTo={dateTo}
        onDateToChange={setDateTo}
        responsible={responsible}
        onResponsibleChange={setResponsible}
        users={users}
        onReset={handleReset}
        hasFilter={hasFilter}
      />
      <KanbanBoard
        columns={columnsFor(crmType, deals)}
        onOpenDeal={handleOpenDeal}
        onDropDeal={(dealId, status) => void handleDropDeal(dealId, status)}
        collapsedPart={collapsedPart}
        onTogglePart={handleTogglePart}
      />
      {notice ? (
        <p className="deal-schedule__notice" role="status">
          {notice}
        </p>
      ) : null}
      {/* Одна карточка на создание и редактирование: id полей не дублируются. */}
      <DealCreateModal
        open={createOpen || editDeal !== null}
        crmType={crmType}
        deal={createOpen ? null : editDeal}
        initialTab={openTab}
        onClose={handleCloseModal}
        onSaved={handleSaved}
        onScheduleChanged={handleScheduleChanged}
      />
    </div>
  );
}
