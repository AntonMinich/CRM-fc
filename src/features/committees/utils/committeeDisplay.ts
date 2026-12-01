/**
 * Отображение модуля «Комитет»: подписи решений и условий, формат дат и
 * проверка периода участия. Правила проверки совпадают с серверными
 * (server/committeesValidation.mjs).
 */

import { formatDateTime, fromDateTimeLocalValue } from '../../interactions/utils/interactionDisplay';
import type { CommitteeCondition, CommitteeDecision, CommitteeStatus } from '../types';

/** Подписи итоговых статусов комитета. */
export const COMMITTEE_STATUS_LABELS: Record<CommitteeStatus, string> = {
  pending: 'На рассмотрении',
  approved: 'Одобрено',
  approved_with_conditions: 'Одобрено с условиями',
  rejected: 'Отказано',
};

/** Статусы для отбора: пустое значение — все комитеты. */
export const COMMITTEE_STATUS_OPTIONS: readonly { value: string; label: string }[] = [
  { value: '', label: 'Все статусы' },
  { value: 'pending', label: COMMITTEE_STATUS_LABELS.pending },
  { value: 'approved', label: COMMITTEE_STATUS_LABELS.approved },
  { value: 'approved_with_conditions', label: COMMITTEE_STATUS_LABELS.approved_with_conditions },
  { value: 'rejected', label: COMMITTEE_STATUS_LABELS.rejected },
];

/** Решения участника голосования. */
export const COMMITTEE_DECISION_OPTIONS: readonly {
  value: CommitteeDecision;
  label: string;
}[] = [
  { value: 'rejected', label: 'Отказано' },
  { value: 'approved', label: 'Одобрено' },
  { value: 'approved_with_conditions', label: 'Одобрено с доп. условиями' },
];

/** Дополнительные условия решения «Одобрено с доп. условиями». */
export const COMMITTEE_CONDITION_OPTIONS: readonly {
  value: CommitteeCondition;
  label: string;
}[] = [
  { value: 'advance', label: 'Аванс' },
  { value: 'pdk', label: 'ПДК' },
  { value: 'guarantor', label: 'Поручитель' },
];

/** Подписи чатов карточки. */
export const COMMITTEE_CHAT_LABELS = {
  members: 'Чат участников комитета',
  general: 'Общий чат',
} as const;

/** Стилевой оттенок статуса: используется в списке и в карточке. */
export function committeeStatusTone(status: CommitteeStatus): string {
  return `committee-status--${status.replace(/_/g, '-')}`;
}

/** Дата и время в формате проекта: дд.мм.гггг чч:мм. */
export function formatCommitteeMoment(value: string | null): string {
  if (!value) return '—';
  return formatDateTime(value);
}

/** Период участия одной строкой: пустые границы означают «без ограничения». */
export function formatCommitteePeriod(startsAt: string | null, endsAt: string | null): string {
  if (!startsAt && !endsAt) return 'Без ограничения';
  const from = startsAt ? `с ${formatDateTime(startsAt)}` : 'с начала';
  const to = endsAt ? `по ${formatDateTime(endsAt)}` : 'без ограничения';
  return `${from} ${to}`;
}

/**
 * Проверка периода участия: «по» не раньше «с». Значения полей — строки
 * `datetime-local`; пустое поле означает отсутствие границы.
 */
export function validateCommitteePeriod(startsAt: string, endsAt: string): string | null {
  if (startsAt.trim() === '' || endsAt.trim() === '') return null;
  const from = fromDateTimeLocalValue(startsAt);
  const to = fromDateTimeLocalValue(endsAt);
  if (!from || !to) return 'Введите дату и время';
  return to < from ? '«По» не раньше «С»' : null;
}
