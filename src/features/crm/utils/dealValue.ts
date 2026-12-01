/** Сумма, которая показывается в карточке сделки на канбане. */

/**
 * Значение суммы карточки сделки.
 *
 * На первом этапе воронки («Новая») показывается «Потенциал» сделки. На
 * остальных этапах — стоимость действующего графика, а если графика нет, снова
 * «Потенциал». Из этих же значений считается сумма столбца канбана, поэтому
 * карточки и заголовок столбца всегда согласованы.
 *
 * @param isInitialStage сделка на первом этапе воронки («Новая»)
 * @param potential «Потенциал» сделки, BYN
 * @param activeScheduleValue стоимость действующего графика, BYN (null — графика нет)
 */
export function dealCardValue(
  isInitialStage: boolean,
  potential: number,
  activeScheduleValue: number | null,
): number {
  if (isInitialStage) return potential;
  return activeScheduleValue ?? potential;
}
