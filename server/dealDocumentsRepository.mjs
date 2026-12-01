/**
 * Запросы к таблице «Документы сделки» (deal_documents).
 *
 * Документ формируется сервером при смене статуса сделки: сохраняются сделка,
 * вид и наименование документа, версия, имя файла, содержимое PDF и автор
 * действия. Повторное формирование добавляет новую версию, прежние остаются.
 */

import { randomUUID } from 'node:crypto';

import { getDb } from './db.mjs';

/** Вид документа «Договор лизинга». */
export const DEAL_DOCUMENT_LEASE_CONTRACT = 'lease_contract';

/** Наименование документа «Договор лизинга». */
export const DEAL_DOCUMENT_LEASE_CONTRACT_NAME = 'Договор лизинга';

const DEAL_DOCUMENT_SELECT = `
  SELECT doc.id, doc.deal_id, doc.kind, doc.name, doc.version, doc.file_name,
         doc.user_id, doc.created_at,
         u.last_name AS user_last_name, u.first_name AS user_first_name,
         u.middle_name AS user_middle_name
    FROM deal_documents doc
    LEFT JOIN users u ON u.id = doc.user_id`;

/** ФИО автора действия: незаполненные части пропускаются. */
function fullName(row) {
  return [row.user_last_name, row.user_first_name, row.user_middle_name]
    .map((part) => (part ?? '').trim())
    .filter((part) => part !== '')
    .join(' ');
}

/** Строка базы -> объект для API (без содержимого файла). */
function toDocumentResponse(row) {
  return {
    id: row.id,
    deal_id: row.deal_id,
    kind: row.kind,
    name: row.name,
    version: row.version,
    file_name: row.file_name,
    user_id: row.user_id ?? null,
    user_full_name: fullName(row),
    created_at: row.created_at,
  };
}

/** Имя файла: «Договор лизинга - <сделка>.pdf»; при нескольких версиях — с номером. */
export function dealDocumentFileName(name, dealTitle, version, total) {
  const base = `${name} - ${dealTitle}`;
  return total > 1 ? `${base} (версия ${version}).pdf` : `${base}.pdf`;
}

/** Число документов сделки указанного вида. */
export function countDealDocuments(dealId, kind) {
  const row = getDb()
    .prepare('SELECT COUNT(*) AS n FROM deal_documents WHERE deal_id = ? AND kind = ?')
    .get(dealId, kind);
  return row?.n ?? 0;
}

/**
 * Сохраняет сформированный документ сделки. Версия — следующий номер среди
 * документов того же вида по этой сделке.
 * @param {{ dealId: string, kind: string, name: string, fileName: string,
 *           content: Uint8Array, userId?: string|null }} data
 * @returns {object} запись документа без содержимого
 */
export function createDealDocument({ dealId, kind, name, fileName, content, userId = null }) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = randomUUID();
  const version = countDealDocuments(dealId, kind) + 1;
  db.prepare(
    `INSERT INTO deal_documents
       (id, deal_id, kind, name, version, file_name, content, user_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, dealId, kind, name, version, fileName, content, userId, now);
  return getDealDocumentById(id);
}

/** Документы сделки без содержимого: от новых к старым. */
export function listDealDocuments(dealId) {
  return getDb()
    .prepare(`${DEAL_DOCUMENT_SELECT} WHERE doc.deal_id = ? ORDER BY doc.created_at DESC, doc.id DESC`)
    .all(dealId)
    .map(toDocumentResponse);
}

/** Запись документа без содержимого. */
export function getDealDocumentById(id) {
  const row = getDb().prepare(`${DEAL_DOCUMENT_SELECT} WHERE doc.id = ?`).get(id);
  return row ? toDocumentResponse(row) : null;
}

/** Содержимое PDF документа: для скачивания. */
export function getDealDocumentContent(id) {
  const row = getDb().prepare('SELECT content FROM deal_documents WHERE id = ?').get(id);
  if (!row || row.content === null || row.content === undefined) return null;
  return Buffer.from(row.content);
}
