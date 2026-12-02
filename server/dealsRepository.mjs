/**
 * Запросы к таблице «Сделки» (deals).
 * Все параметры передаются через подготовленные выражения.
 */

import { randomUUID } from 'node:crypto';

import { getDb } from './db.mjs';
import {
  dealFieldChanges,
  dealUpdateAction,
  dealUpdateDescription,
  insertDealHistory,
} from './dealHistoryRepository.mjs';
import { filterDeals } from './dealsSearch.mjs';

const DEAL_SELECT = `
  SELECT d.id,
         d.title,
         d.client_id,
         d.manager_user_id,
         d.crm_type,
         d.status,
         d.comment,
         d.potential,
         d.supplier_id,
         d.channel_value_id,
         d.loss_reason_value_id,
         d.lease_term_months,
         d.lease_rate_percent,
         d.advance_amount,
         d.advance_date,
         d.vat_mode,
         d.lease_value,
         d.lease_item_mark_id,
         d.lease_item_model_id,
         d.lease_item_year,
         d.lease_item_mileage,
         d.lease_item_unknown,
         (SELECT s.value_with_vat
            FROM deal_schedules s
           WHERE s.deal_id = d.id AND s.is_active = 1) AS active_schedule_value,
         d.created_at,
         d.updated_at,
         c.last_name  AS client_last_name,
         c.first_name AS client_first_name,
         c.middle_name AS client_middle_name,
         c.phone      AS client_phone,
         u.last_name  AS manager_last_name,
         u.first_name AS manager_first_name,
         u.middle_name AS manager_middle_name,
         s.name       AS supplier_name,
         ch.value     AS channel_value,
         lr.value     AS loss_reason_value,
         vm.name      AS lease_item_mark_name,
         vmd.name     AS lease_item_model_name
    FROM deals d
    JOIN clients c ON c.id = d.client_id
    JOIN users u ON u.id = d.manager_user_id
    LEFT JOIN suppliers s ON s.id = d.supplier_id
    LEFT JOIN dictionary_values ch ON ch.id = d.channel_value_id
    LEFT JOIN dictionary_values lr ON lr.id = d.loss_reason_value_id
    LEFT JOIN vehicle_marks vm ON vm.id = d.lease_item_mark_id
    LEFT JOIN vehicle_models vmd ON vmd.id = d.lease_item_model_id`;

/** ФИО из частей: незаполненные части пропускаются. */
function fullName(lastName, firstName, middleName) {
  return [lastName, firstName, middleName]
    .map((part) => (part ?? '').trim())
    .filter((part) => part !== '')
    .join(' ');
}

/** Строка базы -> объект для API. */
function toDealResponse(row) {
  return {
    id: row.id,
    title: row.title,
    client_id: row.client_id,
    client_full_name: fullName(
      row.client_last_name,
      row.client_first_name,
      row.client_middle_name,
    ),
    client_phone: row.client_phone,
    manager_user_id: row.manager_user_id,
    manager_full_name: fullName(
      row.manager_last_name,
      row.manager_first_name,
      row.manager_middle_name,
    ),
    crm_type: row.crm_type,
    status: row.status,
    comment: row.comment ?? null,
    potential: Number(row.potential ?? 0),
    supplier_id: row.supplier_id ?? null,
    supplier_name: row.supplier_name ?? null,
    channel_value_id: row.channel_value_id ?? null,
    channel_value: row.channel_value ?? null,
    loss_reason_value_id: row.loss_reason_value_id ?? null,
    loss_reason_value: row.loss_reason_value ?? null,
    // Поля вкладки «График»: пока не заполнены — null.
    lease_term_months: row.lease_term_months === null ? null : Number(row.lease_term_months),
    lease_rate_percent: row.lease_rate_percent === null ? null : Number(row.lease_rate_percent),
    advance_amount: row.advance_amount === null ? null : Number(row.advance_amount),
    advance_date: row.advance_date ?? null,
    vat_mode: row.vat_mode ?? null,
    // Стоимость предмета лизинга для графика и стоимость действующего графика:
    // сумма столбца канбана берёт вторую, а без графика — «Потенциал».
    lease_value: row.lease_value === null || row.lease_value === undefined ? null : Number(row.lease_value),
    // Предмет лизинга: ссылки на справочник, год выпуска и пробег.
    lease_item_mark_id: row.lease_item_mark_id ?? null,
    lease_item_mark_name: row.lease_item_mark_name ?? null,
    lease_item_model_id: row.lease_item_model_id ?? null,
    lease_item_model_name: row.lease_item_model_name ?? null,
    lease_item_year: row.lease_item_year === null || row.lease_item_year === undefined
      ? null
      : Number(row.lease_item_year),
    lease_item_mileage: row.lease_item_mileage === null || row.lease_item_mileage === undefined
      ? null
      : Number(row.lease_item_mileage),
    /** Предмет лизинга неизвестен: поля марки, модели, года и пробега не заполняются. */
    lease_item_unknown: row.lease_item_unknown === 1,
    active_schedule_value:
      row.active_schedule_value === null || row.active_schedule_value === undefined
        ? null
        : Number(row.active_schedule_value),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/**
 * Сделки выбранной CRM: новые сверху. Диапазон дат создания, поиск и отбор по
 * ответственным применяются к набору этой CRM.
 */
export function listDeals({
  crmType = '',
  search = '',
  dateFrom = '',
  dateTo = '',
  responsible = [],
} = {}) {
  // Пустой тип CRM — поиск по всем сделкам: нужен полю «Предмет взаимодействия».
  const where = crmType === '' ? '' : 'WHERE d.crm_type = ?';
  const params = crmType === '' ? [] : [crmType];
  const deals = getDb()
    .prepare(`${DEAL_SELECT} ${where} ORDER BY d.created_at DESC, d.id DESC`)
    .all(...params)
    .map(toDealResponse);
  return filterDeals(deals, { search, dateFrom, dateTo, responsible });
}

export function getDealById(id) {
  const row = getDb().prepare(`${DEAL_SELECT} WHERE d.id = ?`).get(id);
  return row ? toDealResponse(row) : null;
}

/**
 * Создаёт запись сделки. `id`, `created_at` и `updated_at` задаёт сервер;
 * статус уже проверен и подставлен по умолчанию на уровне валидации.
 * Запись журнала «Создал сделку» делается в той же транзакции.
 * @param {object} data результат серверной валидации
 * @param {{ userId?: string|null }} [actor] автор действия для журнала
 */
export function createDeal(data, { userId = null } = {}) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = randomUUID();

  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO deals
         (id, title, client_id, manager_user_id, crm_type, status, comment, potential,
          supplier_id, channel_value_id, loss_reason_value_id,
          lease_term_months, lease_rate_percent, advance_amount, advance_date, vat_mode,
          lease_value, lease_item_mark_id, lease_item_model_id, lease_item_year,
          lease_item_mileage, lease_item_unknown, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      data.title,
      data.client_id,
      data.manager_user_id,
      data.crm_type,
      data.status,
      data.comment ?? null,
      data.potential ?? 0,
      data.supplier_id ?? null,
      data.channel_value_id ?? null,
      data.loss_reason_value_id ?? null,
      data.lease_term_months ?? null,
      data.lease_rate_percent ?? null,
      data.advance_amount ?? null,
      data.advance_date ?? null,
      data.vat_mode ?? null,
      data.lease_value ?? null,
      data.lease_item_mark_id ?? null,
      data.lease_item_model_id ?? null,
      data.lease_item_year ?? null,
      data.lease_item_mileage ?? null,
      data.lease_item_unknown ? 1 : 0,
      now,
      now,
    );

    const deal = getDealById(id);
    insertDealHistory(
      db,
      { dealId: id, userId, action: 'create', description: 'Создал сделку' },
      now,
    );
    db.exec('COMMIT');
    return deal;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/**
 * Обновляет поля существующей сделки. `id`, `created_at` и тип CRM не меняются,
 * `updated_at` задаёт сервер; статус уже проверен на уровне валидации.
 *
 * Изменения сравниваются с прежним состоянием: если значения те же, запись в
 * журнал не создаётся; если изменений несколько — это одна запись с их списком.
 * @param {string} id
 * @param {object} data результат серверной валидации
 * @param {{ userId?: string|null, history?: { action: string, description: string }|null }} [actor]
 *   автор действия для журнала; `history` заменяет стандартную запись (системное
 *   действие, например решение комитета) с тем же блоком «было/стало»
 * @returns {object|null} обновлённая сделка или null, если запись не найдена
 */
export function updateDeal(id, data, { userId = null, history = null } = {}) {
  const db = getDb();
  const now = new Date().toISOString();
  // Состояние до изменений: из него берутся читаемые значения «было».
  const before = getDealById(id);
  if (!before) return null;

  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE deals
          SET title = ?,
              client_id = ?,
              manager_user_id = ?,
              status = ?,
              comment = ?,
              potential = ?,
              supplier_id = ?,
              channel_value_id = ?,
              loss_reason_value_id = ?,
              lease_term_months = ?,
              lease_rate_percent = ?,
              advance_amount = ?,
              advance_date = ?,
              vat_mode = ?,
              lease_value = ?,
              lease_item_mark_id = ?,
              lease_item_model_id = ?,
              lease_item_year = ?,
              lease_item_mileage = ?,
              lease_item_unknown = ?,
              updated_at = ?
        WHERE id = ?`,
    ).run(
      data.title,
      data.client_id,
      data.manager_user_id,
      data.status,
      data.comment ?? null,
      data.potential ?? 0,
      data.supplier_id ?? null,
      data.channel_value_id ?? null,
      data.loss_reason_value_id ?? null,
      data.lease_term_months ?? null,
      data.lease_rate_percent ?? null,
      data.advance_amount ?? null,
      data.advance_date ?? null,
      data.vat_mode ?? null,
      data.lease_value ?? null,
      data.lease_item_mark_id ?? null,
      data.lease_item_model_id ?? null,
      data.lease_item_year ?? null,
      data.lease_item_mileage ?? null,
      data.lease_item_unknown ? 1 : 0,
      now,
      id,
    );

    const after = getDealById(id);
    if (!after) {
      db.exec('ROLLBACK');
      return null;
    }

    const changes = dealFieldChanges(before, after);
    if (history) {
      // Системное действие (решение комитета): автор — «Комитет», а не
      // пользователь; блок «было/стало» заполняется как у смены статуса.
      insertDealHistory(
        db,
        {
          dealId: id,
          userId: null,
          action: history.action,
          description: history.description,
          changes,
        },
        now,
      );
    } else if (changes.length > 0) {
      insertDealHistory(
        db,
        {
          dealId: id,
          userId,
          action: dealUpdateAction(changes),
          description: dealUpdateDescription(changes),
          changes,
        },
        now,
      );
    }

    db.exec('COMMIT');
    return after;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

