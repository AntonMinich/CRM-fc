/**
 * Подписи и классы индикаторов SLA Service Desk.
 */

import type { ServiceDeskSlaIndicator, ServiceDeskSlaState } from '../types';

/** Подпись состояния индикатора. */
export function slaStateLabel(state: ServiceDeskSlaState): string {
  if (state === 'run') return 'идёт';
  if (state === 'risk') return 'риск нарушения';
  if (state === 'pause') return 'пауза';
  if (state === 'violated') return 'нарушен';
  if (state === 'met') return 'выполнен в срок';
  if (state === 'met_late') return 'выполнен с нарушением';
  return '—';
}

/** Класс оформления индикатора: зелёный, жёлтый, серый или красный. */
export function slaStateClass(state: ServiceDeskSlaState): string {
  if (state === 'run' || state === 'met') return 'sd-sla--ok';
  if (state === 'risk') return 'sd-sla--risk';
  if (state === 'pause') return 'sd-sla--pause';
  if (state === 'violated' || state === 'met_late') return 'sd-sla--violated';
  return 'sd-sla--none';
}

/** Часы в читаемом виде: «3,5 ч». */
export function hoursText(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours)) return '—';
  return `${Math.round(hours * 10) / 10} ч`;
}

/** Подпись индикатора с просрочкой или остатком. */
export function slaIndicatorText(indicator: ServiceDeskSlaIndicator): string {
  const label = slaStateLabel(indicator.state);
  if (indicator.state === 'violated' || indicator.state === 'met_late') {
    return `${label}: ${hoursText(indicator.overdueHours)}`;
  }
  if (indicator.state === 'risk') return `${label}: ${hoursText(indicator.remainingHours)}`;
  return label;
}
