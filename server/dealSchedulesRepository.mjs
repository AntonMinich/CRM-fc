/**
 * Графики лизинга сделки: снимки параметров, действующий график и нумерация.
 *
 * График хранит параметры на момент формирования, поэтому уже сформированный
 * PDF не меняется при правках сделки. Действующий график у сделки один: первый
 * сформированный становится действующим автоматически. Формирование и смена
 * действующего графика пишутся в журнал сделки в той же транзакции.
 */

import { randomUUID } from 'node:crypto';

import { getDb } from './db.mjs';
import { insertDealHistory } from './dealHistoryRepository.mjs';

const SCHEDULE_SELECT = `
  SELECT s.id,
         s.deal_id,
         s.number,
         s.created_at,
         s.is_active,
         s.value_with_vat,
         s.vat_mode,
         s.lease_term_months,
         s.lease_rate_percent,
         s.advance_amount,
         s.advance_date,
         u.last_name,
         u.first_name,
         u.middle_name
    FROM deal_schedules s
    LEFT JOIN users u ON u.id = s.user_id`;

/** ФИО из частей: незаполненные части пропускаются. */
function fullName(lastName, firstName, middleName) {
  return [lastName, firstName, middleName]
    .map((part) => (part ?? '').trim())
    .filter((part) => part !== '')
    .join(' ');
}

/** Строка базы -> снимок графика для API. */
function toScheduleResponse(row) {
  const userName = fullName(row.last_name, row.first_name, row.middle_name);
  return {
    id: row.id,
    deal_id: row.deal_id,
    number: Number(row.number),
    created_at: row.created_at,
    is_active: Number(row.is_active) === 1,
    // Снимок параметров: по нему строится PDF.
    value_with_vat: Number(row.value_with_vat),
    vat_mode: row.vat_mode,
    lease_term_months: Number(row.lease_term_months),
    lease_rate_percent: Number(row.lease_rate_percent),
    advance_amount: Number(row.advance_amount),
    advance_date: row.advance_date,
    user_full_name: userName === '' ? 'Система' : userName,
  };
}

/** Графики сделки: от новых к старым. */
export function listDealSchedules(dealId) {
  return getDb()
    .prepare(`${SCHEDULE_SELECT} WHERE s.deal_id = ? ORDER BY s.created_at DESC, s.rowid DESC`)
    .all(dealId)
    .map(toScheduleResponse);
}

/** График по идентификатору в пределах сделки. */
export function getDealScheduleById(dealId, scheduleId) {
  const row = getDb()
    .prepare(`${SCHEDULE_SELECT} WHERE s.deal_id = ? AND s.id = ?`)
    .get(dealId, scheduleId);
  return row ? toScheduleResponse(row) : null;
}

/**
 * Формирует график по сохранённым и проверенным параметрам сделки: снимок
 * параметров, сквозной номер по системе и запись в журнал сделки.
 * @param {object} deal сохранённая сделка (проверенные поля графика)
 * @param {{ userId?: string|null }} [actor] автор действия для журнала
 * @returns {object|null} созданный график
 */
export function createDealSchedule(deal, { userId = null } = {}) {
  const db = getDb();
  const createdAt = new Date().toISOString();
  const id = randomUUID();

  db.exec('BEGIN');
  try {
    db.prepare('UPDATE deal_schedule_numbers SET last_number = last_number + 1 WHERE id = 1').run();
    const row = db.prepare('SELECT last_number FROM deal_schedule_numbers WHERE id = 1').get();
    const number = Number(row?.last_number ?? 1);
    // Первый график сделки становится действующим автоматически.
    const active = db
      .prepare('SELECT 1 AS found FROM deal_schedules WHERE deal_id = ? AND is_active = 1')
      .get(deal.id);

    db.prepare(
      `INSERT INTO deal_schedules
         (id, deal_id, number, user_id, created_at, is_active, value_with_vat, vat_mode,
          lease_term_months, lease_rate_percent, advance_amount, advance_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      deal.id,
      number,
      userId ?? null,
      createdAt,
      active ? 0 : 1,
      deal.lease_value,
      deal.vat_mode,
      deal.lease_term_months,
      deal.lease_rate_percent,
      deal.advance_amount,
      deal.advance_date,
    );

    insertDealHistory(
      db,
      { dealId: deal.id, userId, action: 'schedule', description: `Сформировал график № ${number}` },
      createdAt,
    );

    db.exec('COMMIT');
    return getDealScheduleById(deal.id, id);
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/**
 * Делает график действующим: у сделки действующий график всегда один. Смена
 * записывается в журнал сделки; повторный выбор того же графика ничего не меняет.
 * @param {string} dealId
 * @param {string} scheduleId
 * @param {{ userId?: string|null }} [actor] автор действия для журнала
 * @returns {object|null} действующий график или null, если график не найден
 */
export function setActiveDealSchedule(dealId, scheduleId, { userId = null } = {}) {
  const db = getDb();
  const schedule = getDealScheduleById(dealId, scheduleId);
  if (!schedule) return null;
  if (schedule.is_active) return schedule;

  const createdAt = new Date().toISOString();

  db.exec('BEGIN');
  try {
    db.prepare('UPDATE deal_schedules SET is_active = 0 WHERE deal_id = ?').run(dealId);
    db.prepare('UPDATE deal_schedules SET is_active = 1 WHERE deal_id = ? AND id = ?').run(
      dealId,
      scheduleId,
    );
    insertDealHistory(
      db,
      {
        dealId,
        userId,
        action: 'schedule_active',
        description: `Сделал действующим график № ${schedule.number}`,
      },
      createdAt,
    );

    db.exec('COMMIT');
    return getDealScheduleById(dealId, scheduleId);
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
