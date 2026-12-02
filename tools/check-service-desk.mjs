/**
 * Проверки Service Desk: расчёт рабочего времени и SLA.
 * Запуск: npm run check:service-desk
 *
 * Календарь строится по умолчанию (пн–пт, 09:00–17:30, Минск) с исключениями,
 * как в начальных данных миграции: нерабочие дни 2027 года, рабочая суббота
 * 08.05.2027 и нерабочий понедельник 10.05.2027.
 */

import {
  addWorkHours,
  buildCalendar,
  isWorkTime,
  nextWorkMoment,
  workHoursBetween,
} from '../server/serviceDeskWorkCalendar.mjs';
import { slaStateFor } from '../server/serviceDeskSla.mjs';

let failures = 0;
let checks = 0;

function check(ok, label, details = '') {
  checks += 1;
  if (ok) {
    console.log(`  ✓ ${label}`);
    return;
  }
  failures += 1;
  console.log(`  ✗ ${label}${details ? ` — ${details}` : ''}`);
}

/** Минск (UTC+3): локальное время в ISO UTC. */
function minsk(year, month, day, hours, minutes = 0) {
  return new Date(Date.UTC(year, month - 1, day, hours - 3, minutes)).toISOString();
}

/** Минск: ISO UTC в читаемое локальное время. */
function localText(iso) {
  if (iso === null) return 'null';
  const date = new Date(Date.parse(iso) + 3 * 60 * 60 * 1000);
  const pad = (value) => String(value).padStart(2, '0');
  return `${pad(date.getUTCDate())}.${pad(date.getUTCMonth() + 1)}.${date.getUTCFullYear()} ${pad(
    date.getUTCHours(),
  )}:${pad(date.getUTCMinutes())}`;
}

const CALENDAR = buildCalendar({
  workday: { start: '09:00', end: '17:30' },
  weekdays: [1, 2, 3, 4, 5],
  exceptions: [
    { date: '2026-12-25', kind: 'off' },
    { date: '2027-01-01', kind: 'off' },
    { date: '2027-01-02', kind: 'off' },
    { date: '2027-01-07', kind: 'off' },
    { date: '2027-03-08', kind: 'off' },
    { date: '2027-05-01', kind: 'off' },
    { date: '2027-05-08', kind: 'work' },
    { date: '2027-05-09', kind: 'off' },
    { date: '2027-05-10', kind: 'off' },
    { date: '2027-05-11', kind: 'off' },
    { date: '2027-07-03', kind: 'off' },
    { date: '2027-11-07', kind: 'off' },
    { date: '2027-12-25', kind: 'off' },
  ],
});


console.log('Рабочее время');

// Границы рабочего дня: 09:00–17:30, обеденного перерыва нет.
check(isWorkTime(minsk(2027, 5, 3, 9, 0), CALENDAR), 'Начало рабочего дня — рабочее время');
check(
  isWorkTime(minsk(2027, 5, 3, 17, 29), CALENDAR),
  'Конец рабочего дня минус минута — рабочее время',
);
check(!isWorkTime(minsk(2027, 5, 3, 8, 59), CALENDAR), 'Минута до начала — нерабочее время');
check(!isWorkTime(minsk(2027, 5, 3, 17, 30), CALENDAR), '17:30 — уже нерабочее время');

// Добавление рабочих часов внутри дня.
check(
  addWorkHours(minsk(2027, 5, 3, 9, 0), 1, CALENDAR) === minsk(2027, 5, 3, 10, 0),
  'Плюс 1 рабочий час от 09:00 — 10:00',
  localText(addWorkHours(minsk(2027, 5, 3, 9, 0), 1, CALENDAR)),
);
check(
  addWorkHours(minsk(2027, 5, 3, 17, 0), 1, CALENDAR) === minsk(2027, 5, 4, 9, 30),
  'Час через конец дня переносится на следующее утро',
  localText(addWorkHours(minsk(2027, 5, 3, 17, 0), 1, CALENDAR)),
);

// Старт вне рабочего времени: отсчёт с ближайшего рабочего момента.
check(
  addWorkHours(minsk(2027, 5, 3, 7, 30), 2, CALENDAR) === minsk(2027, 5, 3, 11, 0),
  'Старт до начала дня: отсчёт с 09:00',
  localText(addWorkHours(minsk(2027, 5, 3, 7, 30), 2, CALENDAR)),
);
check(
  nextWorkMoment(minsk(2027, 5, 3, 17, 30), CALENDAR) === minsk(2027, 5, 4, 9, 0),
  'Ровно 17:30 — следующий рабочий момент завтра в 09:00',
  localText(nextWorkMoment(minsk(2027, 5, 3, 17, 30), CALENDAR)),
);

// Выходные: суббота и воскресенье нерабочие.
check(
  addWorkHours(minsk(2027, 5, 2, 10, 0), 2, CALENDAR) === minsk(2027, 5, 3, 11, 0),
  'Воскресенье: отсчёт с понедельника 09:00',
  localText(addWorkHours(minsk(2027, 5, 2, 10, 0), 2, CALENDAR)),
);
check(!isWorkTime(minsk(2027, 5, 2, 10, 0), CALENDAR), 'Воскресенье — нерабочее время');

// Праздник: 8 марта 2027 (понедельник) нерабочий.
check(
  addWorkHours(minsk(2027, 3, 8, 10, 0), 1, CALENDAR) === minsk(2027, 3, 9, 10, 0),
  'Праздник 08.03.2027: отсчёт с 09.03',
  localText(addWorkHours(minsk(2027, 3, 8, 10, 0), 1, CALENDAR)),
);
check(!isWorkTime(minsk(2027, 3, 8, 12, 0), CALENDAR), 'Праздник — нерабочее время');

// Перенос: 08.05.2027 — рабочая суббота, 10.05.2027 — нерабочий понедельник.
check(isWorkTime(minsk(2027, 5, 8, 10, 0), CALENDAR), 'Рабочая суббота 08.05.2027 — рабочее время');
check(
  addWorkHours(minsk(2027, 5, 8, 9, 0), 8.5, CALENDAR) === minsk(2027, 5, 8, 17, 30),
  'Рабочий день 8,5 часа от 09:00 — 17:30',
  localText(addWorkHours(minsk(2027, 5, 8, 9, 0), 8.5, CALENDAR)),
);
check(
  addWorkHours(minsk(2027, 5, 7, 9, 0), 9, CALENDAR) === minsk(2027, 5, 8, 9, 30),
  '9 часов с пятницы продолжаются в рабочую субботу',
  localText(addWorkHours(minsk(2027, 5, 7, 9, 0), 9, CALENDAR)),
);
check(
  nextWorkMoment(minsk(2027, 5, 9, 12, 0), CALENDAR) === minsk(2027, 5, 12, 9, 0),
  'После 09.05, 10.05 и 11.05 следующий рабочий момент — 12.05 в 09:00',
  localText(nextWorkMoment(minsk(2027, 5, 9, 12, 0), CALENDAR)),
);

// Рабочее время между моментами.
check(
  workHoursBetween(minsk(2027, 5, 3, 9, 0), minsk(2027, 5, 3, 17, 30), CALENDAR) === 8.5,
  'Между 09:00 и 17:30 одного дня — 8,5 часа',
  String(workHoursBetween(minsk(2027, 5, 3, 9, 0), minsk(2027, 5, 3, 17, 30), CALENDAR)),
);
check(
  workHoursBetween(minsk(2027, 5, 3, 9, 0), minsk(2027, 5, 4, 17, 30), CALENDAR) === 17,
  'Два полных дня — 17 часов',
  String(workHoursBetween(minsk(2027, 5, 3, 9, 0), minsk(2027, 5, 4, 17, 30), CALENDAR)),
);
check(
  workHoursBetween(minsk(2027, 5, 7, 9, 0), minsk(2027, 5, 8, 12, 0), CALENDAR) === 11.5,
  'Пятница целиком и 3 часа рабочей субботы — 11,5 часа',
  String(workHoursBetween(minsk(2027, 5, 7, 9, 0), minsk(2027, 5, 8, 12, 0), CALENDAR)),
);
check(
  workHoursBetween(minsk(2027, 5, 3, 18, 0), minsk(2027, 5, 3, 20, 0), CALENDAR) === 0,
  'Вечернее нерабочее время не засчитывается',
  String(workHoursBetween(minsk(2027, 5, 3, 18, 0), minsk(2027, 5, 3, 20, 0), CALENDAR)),
);

console.log('');
console.log('SLA');

// Старт вне рабочего времени: отсчёт начинается с ближайшего рабочего момента.
check(
  slaStateFor({
    startIso: minsk(2027, 5, 3, 9, 0),
    goalHours: 8.5,
    nowIso: minsk(2027, 5, 3, 12, 0),
    calendar: CALENDAR,
    threshold: 0.2,
  }).due_at === minsk(2027, 5, 3, 17, 30),
  'Цель 8,5 часа от 09:00 — срок 17:30 того же дня',
);

check(
  slaStateFor({
    startIso: minsk(2027, 5, 3, 9, 0),
    goalHours: 4,
    nowIso: minsk(2027, 5, 3, 12, 30),
    calendar: CALENDAR,
    threshold: 0.2,
  }).state === 'risk',
  'Остаток меньше порога — риск нарушения',
);

check(
  slaStateFor({
    startIso: minsk(2027, 5, 3, 9, 0),
    goalHours: 4,
    nowIso: minsk(2027, 5, 4, 10, 0),
    calendar: CALENDAR,
    threshold: 0.2,
  }).overdue_hours === 5.5,
  'Просрочка считается в рабочих часах',
  String(
    slaStateFor({
      startIso: minsk(2027, 5, 3, 9, 0),
      goalHours: 4,
      nowIso: minsk(2027, 5, 4, 10, 0),
      calendar: CALENDAR,
      threshold: 0.2,
    }).overdue_hours,
  ),
);

// Пауза останавливает таймер и не засчитывается во время решения.
check(
  slaStateFor({
    startIso: minsk(2027, 5, 3, 9, 0),
    goalHours: 4,
    nowIso: minsk(2027, 5, 3, 15, 0),
    pauses: [{ started_at: minsk(2027, 5, 3, 11, 0), ended_at: null }],
    calendar: CALENDAR,
    threshold: 0.2,
  }).state === 'pause',
  'Открытая пауза — состояние «пауза»',
);

check(
  slaStateFor({
    startIso: minsk(2027, 5, 3, 9, 0),
    goalHours: 8,
    nowIso: minsk(2027, 5, 3, 17, 30),
    pauses: [{ started_at: minsk(2027, 5, 3, 12, 0), ended_at: minsk(2027, 5, 3, 15, 0) }],
    calendar: CALENDAR,
    threshold: 0.2,
  }).remaining_hours === 2.5,
  'Время паузы не засчитывается: остаток 2,5 часа',
  String(
    slaStateFor({
      startIso: minsk(2027, 5, 3, 9, 0),
      goalHours: 8,
      nowIso: minsk(2027, 5, 3, 17, 30),
      pauses: [{ started_at: minsk(2027, 5, 3, 12, 0), ended_at: minsk(2027, 5, 3, 15, 0) }],
      calendar: CALENDAR,
      threshold: 0.2,
    }).remaining_hours,
  ),
);

// Итог: в срок и с нарушением; переоткрытие начинает новый цикл.
check(
  slaStateFor({
    startIso: minsk(2027, 5, 3, 9, 0),
    goalHours: 4,
    nowIso: minsk(2027, 5, 3, 12, 0),
    finishedAtIso: minsk(2027, 5, 3, 12, 0),
    calendar: CALENDAR,
    threshold: 0.2,
  }).state === 'met',
  'Решение в срок',
);

check(
  slaStateFor({
    startIso: minsk(2027, 5, 3, 9, 0),
    goalHours: 4,
    nowIso: minsk(2027, 5, 4, 10, 0),
    finishedAtIso: minsk(2027, 5, 4, 10, 0),
    calendar: CALENDAR,
    threshold: 0.2,
  }).state === 'met_late',
  'Решение с нарушением срока',
);

check(
  slaStateFor({
    startIso: minsk(2027, 5, 4, 9, 0),
    goalHours: 25.5,
    nowIso: minsk(2027, 5, 4, 17, 30),
    calendar: CALENDAR,
    threshold: 0.2,
  }).remaining_hours === 17,
  'Переоткрытие: новый цикл считает цель заново',
  String(
    slaStateFor({
      startIso: minsk(2027, 5, 4, 9, 0),
      goalHours: 25.5,
      nowIso: minsk(2027, 5, 4, 17, 30),
      calendar: CALENDAR,
      threshold: 0.2,
    }).remaining_hours,
  ),
);

// Пересчёт при изменении календаря: другой рабочий день даёт другой срок.
const SHORT_DAY = buildCalendar({
  workday: { start: '10:00', end: '15:00' },
  weekdays: [1, 2, 3, 4, 5],
  exceptions: [],
});
check(
  addWorkHours(minsk(2027, 5, 3, 10, 0), 8.5, SHORT_DAY) === minsk(2027, 5, 4, 13, 30),
  'Смена календаря сдвигает плановый срок',
  localText(addWorkHours(minsk(2027, 5, 3, 10, 0), 8.5, SHORT_DAY)),
);

console.log('');
console.log(
  failures === 0 ? `Все проверки пройдены (${checks}).` : `Ошибок: ${failures} из ${checks}.`,
);
if (failures > 0) process.exitCode = 1;