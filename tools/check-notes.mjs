/**
 * Проверка серверной части «Моих заметок»: доступ только к своим записям,
 * границы стикера, скрытие текста, бэклог и перевод в задачу.
 * Запуск: npm run check:notes
 */

import { rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DB_FILE = join(PROJECT_ROOT, 'data', `_check-notes-${process.pid}.db`);
process.env.FINCODE_DB = DB_FILE;

for (const suffix of ['', '-wal', '-shm']) {
  rmSync(`${DB_FILE}${suffix}`, { force: true });
}

const { startAppServer } = await import('../server/index.mjs');
import { loginCookie } from './_auth.mjs';

const results = [];
let failed = 0;

function check(condition, title, detail = '') {
  const ok = Boolean(condition);
  if (!ok) failed += 1;
  results.push({ ok, title, detail });
}

const hours = (count) => count * 60 * 60 * 1000;
const iso = (offset) => new Date(Date.now() + offset).toISOString();
const OTHER_USER_ID = 'usr-check-notes-other';

const app = await startAppServer({ port: 4177, host: '127.0.0.1' });
// Все запросы API требуют сессии: входим один раз для всего прогона.
const cookie = await loginCookie(app.url);

async function api(method, path, body) {
  const response = await fetch(`${app.url}${path}`, {
    method,
    headers: {
      Cookie: cookie,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  return { status: response.status, payload };
}

function withDb(callback) {
  const db = new DatabaseSync(DB_FILE);
  try {
    callback(db);
  } finally {
    db.close();
  }
}

try {
  const users = await api('GET', '/api/users?selectableAsResponsible=true');
  // Справочник содержит всех пользователей: берём того, под кем открыта сессия.
  const userId =
    users.payload?.items?.find((item) => item.id === 'usr-minich-anton-andreevich')?.id ??
    users.payload?.items?.[0]?.id ??
    '';

  // --- Стикеры: значения по умолчанию и свободное место ---------------------
  const empty = await api('GET', '/api/notes/stickers');
  check(empty.status === 200 && (empty.payload?.items ?? []).length === 0, 'Стикеров пока нет');

  const first = await api('POST', '/api/notes/stickers');
  const firstSticker = first.payload;
  const second = await api('POST', '/api/notes/stickers');
  const secondSticker = second.payload;
  check(
    first.status === 201 &&
      firstSticker?.text === '' &&
      firstSticker?.font_size === 14 &&
      firstSticker?.color === 'yellow' &&
      firstSticker?.style === 'pastel' &&
      firstSticker?.width === 240 &&
      firstSticker?.height === 200 &&
      firstSticker?.hidden === false,
    'Стикер создаётся со значениями по умолчанию',
    JSON.stringify(firstSticker ?? {}),
  );
  check(
    second.status === 201 &&
      (firstSticker.x !== secondSticker.x || firstSticker.y !== secondSticker.y),
    'Второй стикер не накладывается на первый',
    `${firstSticker.x},${firstSticker.y} / ${secondSticker.x},${secondSticker.y}`,
  );

  // --- Границы шрифта и размера -------------------------------------------
  const stickerId = firstSticker.id;
  const fontMin = await api('PATCH', `/api/notes/stickers/${stickerId}`, { font_size: 12 });
  const fontMax = await api('PATCH', `/api/notes/stickers/${stickerId}`, { font_size: 24 });
  const fontLow = await api('PATCH', `/api/notes/stickers/${stickerId}`, { font_size: 11 });
  const fontHigh = await api('PATCH', `/api/notes/stickers/${stickerId}`, { font_size: 25 });
  check(
    fontMin.status === 200 && fontMin.payload?.font_size === 12 && fontMax.payload?.font_size === 24,
    'Шрифт 12–24 px принимается',
  );
  check(
    fontLow.status === 422 && fontHigh.status === 422,
    'Шрифт за границами 12–24 отклоняется',
    `${fontLow.status}/${fontHigh.status}`,
  );

  // --- Стиль оформления ----------------------------------------------------
  const styleNeon = await api('PATCH', `/api/notes/stickers/${stickerId}`, { style: 'neon' });
  const styleBad = await api('PATCH', `/api/notes/stickers/${stickerId}`, { style: 'rainbow' });
  check(
    styleNeon.status === 200 && styleNeon.payload?.style === 'neon',
    'Стиль «неон» сохраняется',
    String(styleNeon.payload?.style),
  );
  check(styleBad.status === 422, 'Неизвестный стиль отклоняется', String(styleBad.status));

  const sizeMin = await api('PATCH', `/api/notes/stickers/${stickerId}`, {
    width: 180,
    height: 140,
  });
  const sizeMax = await api('PATCH', `/api/notes/stickers/${stickerId}`, {
    width: 480,
    height: 480,
  });
  const sizeLow = await api('PATCH', `/api/notes/stickers/${stickerId}`, {
    width: 179,
    height: 139,
  });
  const sizeHigh = await api('PATCH', `/api/notes/stickers/${stickerId}`, {
    width: 481,
    height: 481,
  });
  check(
    sizeMin.status === 200 &&
      sizeMax.status === 200 &&
      sizeMax.payload?.width === 480 &&
      sizeMax.payload?.height === 480,
    'Размер 180×140…480×480 принимается',
  );
  check(
    sizeLow.status === 422 && sizeHigh.status === 422,
    'Размер за границами отклоняется',
    `${sizeLow.status}/${sizeHigh.status}`,
  );

  // --- Текст и скрытие -----------------------------------------------------
  const typed = await api('PATCH', `/api/notes/stickers/${stickerId}`, { text: 'Текст стикера' });
  const hidden = await api('PATCH', `/api/notes/stickers/${stickerId}`, { hidden: true });
  const reRead = await api('GET', '/api/notes/stickers');
  const stored = (reRead.payload?.items ?? []).find((item) => item.id === stickerId);
  check(
    typed.status === 200 && hidden.status === 200 && hidden.payload?.hidden === true,
    'Текст и состояние «скрыто» сохраняются',
  );
  check(
    stored?.text === 'Текст стикера' && stored?.hidden === true,
    'Скрытый текст остаётся в записи',
    JSON.stringify(stored ?? {}),
  );

  // --- Форматированный текст ----------------------------------------------
  const formatted = await api('PATCH', `/api/notes/stickers/${stickerId}`, {
    content:
      '<b>Жирный</b> <i>курсив</i> <span style="font-size: 1.5em">крупный</span>',
  });
  check(
    formatted.status === 200 &&
      formatted.payload?.content ===
        '<b>Жирный</b> <i>курсив</i> <span style="font-size: 1.5em">крупный</span>' &&
      formatted.payload?.text === 'Жирный курсив крупный',
    'B/I и размер фрагмента сохраняются, простой текст производный',
    String(formatted.payload?.text),
  );

  const cleaned = await api('PATCH', `/api/notes/stickers/${stickerId}`, {
    content:
      '<script>alert(1)</script><b onclick="x()">Т</b><span style="font-size:999em;color:red">X</span>',
  });
  check(
    cleaned.status === 200 &&
      cleaned.payload?.content === '<b>Т</b><span>X</span>' &&
      cleaned.payload?.text === 'ТX',
    'Санитайзер убирает скрипты, атрибуты и опасные размеры',
    String(cleaned.payload?.content),
  );

  const plainAgain = await api('PATCH', `/api/notes/stickers/${stickerId}`, { text: 'Просто текст' });
  check(
    plainAgain.status === 200 &&
      plainAgain.payload?.text === 'Просто текст' &&
      plainAgain.payload?.content === null,
    'Простой текст сбрасывает форматирование',
  );

  // --- Только свои стикеры -------------------------------------------------
  withDb((db) => {
    const columns = db.prepare("PRAGMA table_info('users')").all().map((column) => column.name);
    const source = db.prepare('SELECT * FROM users LIMIT 1').get();
    const row = {
      ...source,
      id: OTHER_USER_ID,
      login: null,
      last_name: 'Чужой',
      first_name: 'Пользователь',
    };
    db.prepare(
      `INSERT INTO users (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    ).run(...columns.map((name) => row[name] ?? null));
    db.prepare(
      `INSERT INTO stickers (id, user_id, text, created_at, updated_at)
       VALUES ('sticker-other', ?, 'Чужой стикер', ?, ?)`,
    ).run(OTHER_USER_ID, iso(0), iso(0));
  });
  const mine = await api('GET', '/api/notes/stickers');
  const foreignPatch = await api('PATCH', '/api/notes/stickers/sticker-other', { text: 'Чужой' });
  const foreignDelete = await api('DELETE', '/api/notes/stickers/sticker-other');
  check(
    !(mine.payload?.items ?? []).some((item) => item.id === 'sticker-other'),
    'Чужой стикер не попадает в список',
  );
  check(
    foreignPatch.status === 404 && foreignDelete.status === 404,
    'Чужой стикер нельзя изменить или удалить',
    `${foreignPatch.status}/${foreignDelete.status}`,
  );

  const ownDelete = await api('DELETE', `/api/notes/stickers/${secondSticker.id}`);
  check(ownDelete.status === 200, 'Свой стикер удаляется', String(ownDelete.status));

  // --- Бэклог --------------------------------------------------------------
  const emptyTitle = await api('POST', '/api/notes/backlog', { title: '  ' });
  check(emptyTitle.status === 422, 'Карточка без названия отклоняется', String(emptyTitle.status));

  const created = await api('POST', '/api/notes/backlog', {
    title: 'Идея для склада',
    description: 'Описание идеи',
    type: 'idea',
  });
  const active = await api('GET', '/api/notes/backlog?filter=active');
  const convertedEmpty = await api('GET', '/api/notes/backlog?filter=converted');
  check(
    created.status === 201 &&
      created.payload?.title === 'Идея для склада' &&
      created.payload?.task_id === null &&
      (active.payload?.items ?? []).some((item) => item.id === created.payload.id) &&
      (convertedEmpty.payload?.items ?? []).length === 0,
    'Карточка создаётся активной',
  );

  const edited = await api('PATCH', `/api/notes/backlog/${created.payload.id}`, {
    type: 'perspective',
  });
  check(edited.status === 200 && edited.payload?.type === 'perspective', 'Карточка редактируется');

  const task = await api('POST', '/api/tasks', {
    title: 'Задача из бэклога',
    due_at: iso(hours(2)),
  });
  const converted = await api('POST', `/api/notes/backlog/${created.payload.id}/convert`, {
    task_id: task.payload.id,
  });
  const activeAfter = await api('GET', '/api/notes/backlog?filter=active');
  const convertedAfter = await api('GET', '/api/notes/backlog?filter=converted');
  check(
    converted.status === 200 &&
      converted.payload?.task_id === task.payload.id &&
      !(activeAfter.payload?.items ?? []).some((item) => item.id === created.payload.id) &&
      (convertedAfter.payload?.items ?? []).some((item) => item.id === created.payload.id),
    'Перевод в задачу меняет статус и фильтр',
    String(converted.payload?.task_id),
  );

  const deleted = await api('DELETE', `/api/notes/backlog/${created.payload.id}`);
  check(deleted.status === 200, 'Карточка бэклога удаляется', String(deleted.status));
} finally {
  await app.close().catch(() => {});
}

for (const { ok, title, detail } of results) {
  console.log(`${ok ? 'ок  ' : 'ОШИБКА'} ${title}${detail ? ` — ${detail}` : ''}`);
}

console.log(
  failed === 0
    ? `\nВсе проверки «Моих заметок» пройдены (${results.length}).`
    : `\nОшибок: ${failed} из ${results.length}`,
);

for (const suffix of ['', '-wal', '-shm']) {
  rmSync(`${DB_FILE}${suffix}`, { force: true });
}

process.exitCode = failed === 0 ? 0 : 1;