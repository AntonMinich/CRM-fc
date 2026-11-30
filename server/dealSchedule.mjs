/**
 * Расчёт графика лизинговых платежей: чистые функции от параметров сделки.
 *
 * Все суммы считаются в целых копейках, поэтому округление не зависит от
 * двоичной погрешности. НДС: «Без НДС» — стоимость без НДС равна стоимости,
 * «20%» — стоимость без НДС = стоимость с НДС × 100 / 120, сумма НДС — разница.
 *
 * График считается от стоимости без НДС за вычетом аванса без НДС: платёж
 * периода = возмещение + вознаграждение, вознаграждение = остаток × ставка ×
 * фактические дни периода / 365. Размер платежа аннуитетный и одинаков на весь
 * срок, кроме последнего: он закрывает остаток полностью.
 */

/** Режим НДС «Без НДС». */
export const DEAL_SCHEDULE_VAT_NONE = 'none';

/** Режим НДС «20%». */
export const DEAL_SCHEDULE_VAT_20 = '20';

/** Допустимые режимы НДС вкладки «График». */
export const DEAL_SCHEDULE_VAT_MODES = [DEAL_SCHEDULE_VAT_NONE, DEAL_SCHEDULE_VAT_20];

/** Ставка НДС режима «20%», %. */
export const DEAL_SCHEDULE_VAT_RATE = 20;

/** Подписи режимов НДС для интерфейса и PDF. */
export const DEAL_SCHEDULE_VAT_LABELS = {
  [DEAL_SCHEDULE_VAT_NONE]: 'Без НДС',
  [DEAL_SCHEDULE_VAT_20]: '20%',
};

/** Расчётная база годовой ставки: фактические дни периода делятся на 365. */
export const DEAL_SCHEDULE_DAYS_IN_YEAR = 365;

/** Прочерк для пустых графов таблицы. */
export const DEAL_SCHEDULE_EMPTY_CELL = '—';

/** Неразрывный пробел: разделяет разряды в суммах PDF. */
const NBSP = '\u00A0';

/** Месяцы расчётного периода словами. */
const MONTH_NAMES = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

/** Сумма в BYN -> целые копейки. */
export function toMinorUnits(value) {
  return Math.round(Number(value ?? 0) * 100);
}

/** Копейки -> сумма формата «14 400,00». */
export function formatScheduleAmount(minorUnits) {
  const rounded = Math.round(Number(minorUnits) || 0);
  const sign = rounded < 0 ? '-' : '';
  const absolute = Math.abs(rounded);
  const whole = Math.floor(absolute / 100);
  const fraction = absolute % 100;
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return `${sign}${grouped},${String(fraction).padStart(2, '0')}`;
}

/** Дата «ГГГГ-ММ-ДД», ISO-строка или Date -> «дд.мм.гггг». */
export function formatScheduleDate(value) {
  const date =
    value instanceof Date
      ? value
      : new Date(String(value ?? '').length > 10 ? String(value) : `${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return DEAL_SCHEDULE_EMPTY_CELL;
  const pad = (part) => String(part).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
}

/** Название файла графика: «График № 1526 от 23.10.2026.pdf». */
export function dealScheduleFileName(number, date) {
  return `График № ${number} от ${formatScheduleDate(date)}.pdf`;
}

/** Название расчётного периода: «Октябрь 2026». */
export function schedulePeriodLabel(year, monthIndex) {
  return `${MONTH_NAMES[monthIndex]} ${year}`;
}

/** Первое число месяца, следующего за расчётным периодом. */
export function schedulePaymentDate(year, monthIndex) {
  return new Date(year, monthIndex + 1, 1);
}

/** Число дней в месяце. */
export function daysInMonth(year, monthIndex) {
  return new Date(year, monthIndex + 1, 0).getDate();
}

/** Месяц сдвигается на указанное число месяцев вперёд. */
function shiftMonth(year, monthIndex, count) {
  const total = year * 12 + monthIndex + count;
  return { year: Math.floor(total / 12), month: total % 12 };
}

/** Вознаграждение за период: остаток × ставка × фактические дни периода / 365. */
function periodInterest(balance, rate, days) {
  return Math.round((balance * rate * days) / (100 * DEAL_SCHEDULE_DAYS_IN_YEAR));
}

/**
 * Постоянный размер платежа. Подбирается так, чтобы при расчёте вознаграждения
 * по фактическим дням (в том числе за неполный первый период) остаток
 * закрывался ровно за срок лизинга: последний платёж тогда лишь уточняет сумму.
 */
function constantPayment(financed, rate, periods) {
  const residual = (payment) => {
    let balance = financed;
    for (const period of periods) {
      balance -= payment - periodInterest(balance, rate, period.days);
    }
    return balance;
  };

  let low = 0;
  let high = financed;
  for (let step = 0; step < 60; step += 1) {
    const middle = (low + high) / 2;
    if (residual(middle) > 0) low = middle;
    else high = middle;
  }
  return Math.round((low + high) / 2);
}

/** Сумма НДС: для «20%» стоимость без НДС = стоимость × 100 / 120. */
function splitVat(valueWithVatMinor, vatMode) {
  if (vatMode !== DEAL_SCHEDULE_VAT_20) {
    return { valueWithoutVat: valueWithVatMinor, vatAmount: 0 };
  }
  const valueWithoutVat = Math.round((valueWithVatMinor * 100) / (100 + DEAL_SCHEDULE_VAT_RATE));
  return { valueWithoutVat, vatAmount: valueWithVatMinor - valueWithoutVat };
}


/**
 * Параметры расчёта из сохранённых значений: поля сделки или снимок графика.
 *
 * Значения приходят в контракте API (snake_case), а расчёт работает со своими
 * именами параметров. Без этого перевода расчёт получал пустые значения и
 * график выходил пустым: стоимость 0,00, срок 1, дата аванса «—», период
 * «undefined NaN».
 */
export function dealScheduleParams(source) {
  const data = source && typeof source === 'object' ? source : {};
  return {
    valueWithVat: Number(data.value_with_vat ?? data.lease_value ?? data.potential ?? 0),
    vatMode: data.vat_mode,
    termMonths: data.lease_term_months,
    ratePercent: data.lease_rate_percent,
    advanceWithVat: data.advance_amount,
    advanceDate: data.advance_date,
  };
}

/**
 * Строит график лизинговых платежей.
 *
 * @param {{
 *   valueWithVat: number,   стоимость предмета лизинга с НДС, BYN (потенциал сделки)
 *   vatMode: string,        'none' | '20'
 *   termMonths: number,     срок лизинга, мес
 *   ratePercent: number,    лизинговая ставка, % годовых
 *   advanceWithVat: number, аванс с НДС, BYN (целое число)
 *   advanceDate: string,    дата аванса, 'ГГГГ-ММ-ДД'
 * }} params
 * @returns {object} график: параметры, строка аванса, платежи и итоги (в копейках)
 */
export function buildDealSchedule({
  valueWithVat,
  vatMode,
  termMonths,
  ratePercent,
  advanceWithVat,
  advanceDate,
}) {
  const valueWithVatMinor = toMinorUnits(valueWithVat);
  const advanceWithVatMinor = toMinorUnits(advanceWithVat);
  const value = splitVat(valueWithVatMinor, vatMode);
  const advance = splitVat(advanceWithVatMinor, vatMode);

  // График считается от стоимости без НДС за вычетом аванса без НДС.
  const financed = value.valueWithoutVat - advance.valueWithoutVat;
  const months = Math.max(Math.trunc(Number(termMonths) || 0), 1);
  const rate = Number(ratePercent) || 0;
  const start = new Date(`${advanceDate}T00:00:00`);
  const withVat = vatMode === DEAL_SCHEDULE_VAT_20;

  // Расчётные периоды: первый — от даты аванса до конца месяца, дальше — месяцы.
  const periods = [];
  for (let index = 1; index <= months; index += 1) {
    const period = shiftMonth(start.getFullYear(), start.getMonth(), index - 1);
    periods.push({
      year: period.year,
      month: period.month,
      days:
        index === 1
          ? daysInMonth(period.year, period.month) - start.getDate() + 1
          : daysInMonth(period.year, period.month),
    });
  }

  const annuity = financed > 0 && rate > 0 ? constantPayment(financed, rate, periods) : 0;

  const payments = [];
  const totals = { payment: 0, principal: 0, interest: 0, vat: 0, paymentWithVat: 0 };
  let balance = financed;

  for (let index = 1; index <= months; index += 1) {
    const period = periods[index - 1];
    const interest = periodInterest(balance, rate, period.days);
    // Последний платёж закрывает остаток полностью.
    const payment = index === months ? balance + interest : annuity;
    const principal = payment - interest;
    const vat = withVat ? Math.round((payment * DEAL_SCHEDULE_VAT_RATE) / 100) : 0;

    payments.push({
      number: index,
      date: schedulePaymentDate(period.year, period.month),
      period: schedulePeriodLabel(period.year, period.month),
      days: period.days,
      // Остаток графика — на начало периода, как в образце.
      balance,
      payment,
      principal,
      interest,
      vat,
      paymentWithVat: payment + vat,
    });

    totals.payment += payment;
    totals.principal += principal;
    totals.interest += interest;
    totals.vat += vat;
    totals.paymentWithVat += payment + vat;
    balance -= principal;
  }

  return {
    valueWithVat: valueWithVatMinor,
    valueWithoutVat: value.valueWithoutVat,
    vatAmount: value.vatAmount,
    vatMode: vatMode === DEAL_SCHEDULE_VAT_20 ? DEAL_SCHEDULE_VAT_20 : DEAL_SCHEDULE_VAT_NONE,
    vatModeLabel:
      DEAL_SCHEDULE_VAT_LABELS[vatMode] ?? DEAL_SCHEDULE_VAT_LABELS[DEAL_SCHEDULE_VAT_NONE],
    advanceWithVat: advanceWithVatMinor,
    advanceWithoutVat: advance.valueWithoutVat,
    advanceDate,
    termMonths: months,
    ratePercent: rate,
    financed,
    annuity,
    advance: { date: advanceDate, balance: financed },
    payments,
    totals,
    closingBalance: balance,
  };
}
