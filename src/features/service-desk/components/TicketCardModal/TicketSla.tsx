/**
 * SLA заявки: сроки реакции и решения — остаток или просрочка, плановое время.
 * Если SLA не задан (нет типа/шаблона) — блок не показывается.
 */

import type { ServiceDeskRequest } from '../../types';

/** Длительность «1 ч 10 мин» из миллисекунд. */
function formatDuration(ms: number): string {
  const totalMinutes = Math.max(0, Math.round(ms / 60000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} д`);
  if (hours > 0) parts.push(`${hours} ч`);
  if (minutes > 0 || parts.length === 0) parts.push(`${minutes} мин`);
  return parts.join(' ');
}

/** Плановый срок «02.12 11:30». */
function formatDeadline(value: string): string {
  const date = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Строка срока: пауза, просрочка, остаток и плановое время. */
function slaLine(label: string, due: string | null, created: string, paused: boolean) {
  if (!due) return null;
  const dueMs = new Date(due).getTime();
  const remaining = dueMs - Date.now();
  const total = dueMs - new Date(created).getTime();
  const overdue = remaining <= 0;
  const soon = !overdue && total > 0 && remaining < total * 0.2;
  const tone = overdue ? 'overdue' : paused ? 'paused' : soon ? 'soon' : 'normal';
  const text = paused
    ? 'Пауза'
    : overdue
      ? `Просрочено на ${formatDuration(-remaining)}`
      : `осталось ${formatDuration(remaining)}`;
  return (
    <span className={`sd-card__sla-item sd-card__sla-item--${tone}`}>
      <span className="sd-card__sla-label">{label}:</span> {text} · до {formatDeadline(due)}
    </span>
  );
}

export function TicketSla({ ticket }: { ticket: ServiceDeskRequest }) {
  const paused = !ticket.statusSlaRunning;
  const items = [
    slaLine('Реакция', ticket.reactionDueAt, ticket.createdAt, paused),
    slaLine('Решение', ticket.resolutionDueAt, ticket.createdAt, paused),
  ].filter((item) => item !== null);
  if (items.length === 0) return null;
  return <div className="sd-card__sla">{items}</div>;
}