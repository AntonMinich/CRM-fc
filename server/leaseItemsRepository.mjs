/**
 * Справочник марок и моделей предмета лизинга.
 * Марка: наименование уникально без учёта регистра. Модель: наименование
 * уникально в пределах марки. Удаление разрешено, только пока значение не
 * использовано ни в одной сделке.
 */

import { randomUUID } from 'node:crypto';

import { getDb } from './db.mjs';

/** Сравнение наименований без учёта регистра: кириллица тоже приводится к нижнему. */
function normalizeName(value) {
  return String(value ?? '').trim().toLocaleLowerCase('ru');
}

/** Марки в порядке наименования; `search` — совпадение по части наименования. */
export function listVehicleMarks({ search = '' } = {}) {
  const needle = normalizeName(search);
  return getDb()
    .prepare('SELECT id, name FROM vehicle_marks ORDER BY name COLLATE NOCASE, id')
    .all()
    .filter((row) => needle === '' || normalizeName(row.name).includes(needle))
    .map((row) => ({ id: row.id, name: row.name }));
}

export function getVehicleMark(id) {
  const row = getDb().prepare('SELECT id, name FROM vehicle_marks WHERE id = ?').get(id);
  return row ? { id: row.id, name: row.name } : null;
}

/** Модели марки: наименование уникально в пределах марки. */
export function listVehicleModels(markId, { search = '' } = {}) {
  const needle = normalizeName(search);
  return getDb()
    .prepare(
      'SELECT id, mark_id, name FROM vehicle_models WHERE mark_id = ? ORDER BY name COLLATE NOCASE, id',
    )
    .all(markId)
    .filter((row) => needle === '' || normalizeName(row.name).includes(needle))
    .map((row) => ({ id: row.id, mark_id: row.mark_id, name: row.name }));
}

export function getVehicleModel(id) {
  const row = getDb()
    .prepare('SELECT id, mark_id, name FROM vehicle_models WHERE id = ?')
    .get(id);
  return row ? { id: row.id, mark_id: row.mark_id, name: row.name } : null;
}

/** Наименование марки уже занято (без учёта регистра); `excludeId` — сама запись при переименовании. */
export function vehicleMarkNameTaken(name, excludeId = null) {
  const needle = normalizeName(name);
  return getDb()
    .prepare('SELECT id, name FROM vehicle_marks')
    .all()
    .some((row) => row.id !== excludeId && normalizeName(row.name) === needle);
}

/** Наименование модели уже занято в этой марке (без учёта регистра). */
export function vehicleModelNameTaken(markId, name, excludeId = null) {
  const needle = normalizeName(name);
  return getDb()
    .prepare('SELECT id, name FROM vehicle_models WHERE mark_id = ?')
    .all(markId)
    .some((row) => row.id !== excludeId && normalizeName(row.name) === needle);
}

export function createVehicleMark(name) {
  const id = randomUUID();
  getDb()
    .prepare('INSERT INTO vehicle_marks (id, name, created_at) VALUES (?, ?, ?)')
    .run(id, name, new Date().toISOString());
  return { id, name };
}

export function renameVehicleMark(id, name) {
  const result = getDb()
    .prepare('UPDATE vehicle_marks SET name = ? WHERE id = ?')
    .run(name, id);
  return result.changes > 0;
}

export function createVehicleModel(markId, name) {
  const id = randomUUID();
  getDb()
    .prepare('INSERT INTO vehicle_models (id, mark_id, name, created_at) VALUES (?, ?, ?, ?)')
    .run(id, markId, name, new Date().toISOString());
  return { id, mark_id: markId, name };
}

export function renameVehicleModel(id, name) {
  const result = getDb().prepare('UPDATE vehicle_models SET name = ? WHERE id = ?').run(name, id);
  return result.changes > 0;
}

/** Марка использована хотя бы в одной сделке: удаление запрещено. */
export function vehicleMarkUsedByDeals(markId) {
  const row = getDb()
    .prepare('SELECT COUNT(*) AS n FROM deals WHERE lease_item_mark_id = ?')
    .get(markId);
  return (row?.n ?? 0) > 0;
}

/** Модель использована хотя бы в одной сделке: удаление запрещено. */
export function vehicleModelUsedByDeals(modelId) {
  const row = getDb()
    .prepare('SELECT COUNT(*) AS n FROM deals WHERE lease_item_model_id = ?')
    .get(modelId);
  return (row?.n ?? 0) > 0;
}

export function deleteVehicleMark(id) {
  const result = getDb().prepare('DELETE FROM vehicle_marks WHERE id = ?').run(id);
  return result.changes > 0;
}

export function deleteVehicleModel(id) {
  const result = getDb().prepare('DELETE FROM vehicle_models WHERE id = ?').run(id);
  return result.changes > 0;
}
