/**
 * Вкладка «Документы» карточки сделки: список сформированных системой файлов.
 *
 * Для каждого документа показываются наименование, версия и дата формирования,
 * а также кнопка «Скачать»: файл отдаётся вложением сервером. Просмотр не нужен.
 */

import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import { dealDocumentPdfUrl } from '../../api/dealsApi';
import type { DealDocument } from '../../types';
import './DealDocumentsPanel.css';

/** Состояние загрузки списка документов. */
export type DealDocumentsStatus = 'loading' | 'ready' | 'error';

interface DealDocumentsPanelProps {
  /** Сохранённая сделка: без неё документы недоступны. */
  dealId: string | null;
  /** Документы сделки: от новых к старым. */
  documents: readonly DealDocument[];
  status: DealDocumentsStatus;
  /** Повторная загрузка после ошибки. */
  onRetry: () => void;
}

export function DealDocumentsPanel({
  dealId,
  documents,
  status,
  onRetry,
}: DealDocumentsPanelProps) {
  return (
    <section className="deal-documents client-field--span-6">
      <h3 className="deal-documents__heading">Документы сделки</h3>

      {status === 'loading' ? (
        <p className="client-table-state">
          <span className="client-spinner" aria-hidden="true" />
          Загрузка…
        </p>
      ) : null}

      {status === 'error' ? (
        <div className="client-table-state client-table-state--error">
          <p className="client-table-state__text">Не удалось загрузить документы</p>
          <button type="button" className="client-retry" onClick={onRetry}>
            Повторить
          </button>
        </div>
      ) : null}

      {status === 'ready' && documents.length === 0 ? (
        <p className="client-table-state">Документы пока не сформированы</p>
      ) : null}

      {status === 'ready' && documents.length > 0 ? (
        <ul className="deal-documents__list">
          {documents.map((document) => (
            <li className="deal-documents__row" key={document.id}>
              <span className="deal-documents__info">
                <span className="deal-documents__name">{document.name}</span>
                <span className="deal-documents__meta">
                  Версия {document.version} · {formatDateTime(document.createdAt)}
                  {document.userFullName === '' ? '' : ` · ${document.userFullName}`}
                </span>
              </span>
              <a
                className="client-button client-button--secondary deal-documents__download"
                href={dealId ? dealDocumentPdfUrl(dealId, document.id) : '#'}
              >
                Скачать
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
