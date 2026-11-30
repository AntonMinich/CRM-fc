/**
 * Справочники и их значения. Хранятся в таблицах dictionaries/dictionary_values,
 * поэтому новый справочник добавляется данными, а не кодом интерфейса.
 */

import { randomUUID } from 'node:crypto';

import { getDb } from './db.mjs';

/** Справочники в порядке отображения. */
export function listDictionaries() {
  return getDb()
    .prepare('SELECT id, code, title FROM dictionaries ORDER BY sort_order, title, id')
    .all()
    .map((row) => ({ id: row.id, code: row.code, title: row.title }));
}

export function getDictionaryByCode(code) {
  const row = getDb().prepare('SELECT id, code, title FROM dictionaries WHERE code = ?').get(code);
  return row ? { id: row.id, code: row.code, title: row.title } : null;
}

/**
 * Значения справочника: по порядку добавления.
 * `includeInactive` нужен карточке сделки: деактивированное значение остаётся
 * отображаемым в старых сделках.
 */
export function listDictionaryValues(dictionaryId, { includeInactive = false } = {}) {
  const where = includeInactive ? '' : 'AND is_active = 1';
  return getDb()
    .prepare(
      `SELECT id, value, is_active
         FROM dictionary_values
        WHERE dictionary_id = ? ${where}
        ORDER BY sort_order, value, id`,
    )
    .all(dictionaryId)
    .map((row) => ({ id: row.id, value: row.value, is_active: row.is_active === 1 }));
}

export function createDictionaryValue(dictionaryId, value) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = randomUUID();
  const next = db
    .prepare(
      'SELECT COALESCE(MAX(sort_order), 0) + 1 AS position FROM dictionary_values WHERE dictionary_id = ?',
    )
    .get(dictionaryId);
  db.prepare(
    `INSERT INTO dictionary_values (id, dictionary_id, value, is_active, sort_order, created_at)
     VALUES (?, ?, ?, 1, ?, ?)`,
  ).run(id, dictionaryId, value, next.position, now);
  return { id, value, is_active: true };
}

export function renameDictionaryValue(dictionaryId, id, value) {
  const result = getDb()
    .prepare('UPDATE dictionary_values SET value = ? WHERE id = ? AND dictionary_id = ?')
    .run(value, id, dictionaryId);
  return result.changes > 0;
}

/**
 * Удаление значения — деактивация: из выбора оно пропадает, а в сделках,
 * где уже использовалось, продолжает отображаться.
 */
export function deactivateDictionaryValue(dictionaryId, id) {
  const result = getDb()
    .prepare('UPDATE dictionary_values SET is_active = 0 WHERE id = ? AND dictionary_id = ?')
    .run(id, dictionaryId);
  return result.changes > 0;
}

/** Значение справочника по идентификатору: код справочника нужен для проверки сделок. */
export function getDictionaryValue(id) {
  const row = getDb()
    .prepare(
      `SELECT v.id, v.value, v.is_active, d.code AS dictionary_code
         FROM dictionary_values v
         JOIN dictionaries d ON d.id = v.dictionary_id
        WHERE v.id = ?`,
    )
    .get(id);
  return row
    ? {
        id: row.id,
        value: row.value,
        isActive: row.is_active === 1,
        dictionaryCode: row.dictionary_code,
      }
    : null;
}

/** Значение принадлежит справочнику с указанным кодом. */
export function dictionaryValueBelongsTo(id, code) {
  const value = getDictionaryValue(id);
  return Boolean(value && value.dictionaryCode === code);
}
