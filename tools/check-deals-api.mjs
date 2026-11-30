/**
 * Проверка серверной логики сделок CRM.
 * Запуск: node tools/check-deals-api.mjs
 *
 * Скрипт поднимает сервер приложения на временной базе и прогоняет сценарии
 * через реальные HTTP-запросы: проверки полей, менеджер по умолчанию, дата
 * создания на сервере, привязка к CRM и столбцу, клиент из сделки.
 */

import { rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DB_FILE = join(PROJECT_ROOT, 'data', `_check-deals-api-${process.pid}.db`);
process.env.FINCODE_DB = DB_FILE;

for (const suffix of ['', '-wal', '-shm']) {
  rmSync(`${DB_FILE}${suffix}`, { force: true });
}

const { startAppServer } = await import('../server/index.mjs');

const results = [];
let failed = 0;

function check(condition, title, detail = '') {
  const ok = Boolean(condition);
  if (!ok) failed += 1;
  results.push({ ok, title, detail });
}

const app = await startAppServer({ port: 0, staticDir: null });
const base = app.url;

async function api(method, path, { body } = {}) {
  // Потенциал обязателен: там, где он не важен для проверки, подставляем 0.
  const requestBody =
    body && /^\/api\/deals(\/|$|\?)/.test(path) && body.potential === undefined
      ? { potential: 0, ...body }
      : body;
  const response = await fetch(`${base}${path}`, {
    method,
    headers: requestBody ? { 'Content-Type': 'application/json' } : {},
    body: requestBody ? JSON.stringify(requestBody) : undefined,
  });
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }
  return { status: response.status, payload };
}

/** Запрос без подстановки значения по умолчанию: нужен проверкам обязательности. */
async function apiRaw(method, path, body) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, payload: await response.json().catch(() => null) };
}

try {
  const users = await api('GET', '/api/users?selectableAsResponsible=true');
  const manager = users.payload?.items?.[0];

  // Клиент для сделки создаётся существующим эндпоинтом (создание клиента из сделки).
  const client = await api('POST', '/api/clients', {
    body: {
      last_name: 'Сделкин',
      first_name: 'Пётр',
      phone: '+375291234567',
      responsible_user_id: manager.id,
    },
  });
  check(client.status === 201, 'Клиент для сделки создан', `статус ${client.status}`);

  // --- Наименование: ограничение 30 символов -------------------------------
  const tooLong = await api('POST', '/api/deals', {
    body: {
      title: 'а'.repeat(31),
      client_id: client.payload.id,
      manager_user_id: manager.id,
      crm_type: 'auto',
    },
  });
  check(
    tooLong.status === 422 && Boolean(tooLong.payload?.error?.fieldErrors?.title),
    'Наименование длиннее 30 символов отклонено',
    `${tooLong.status} ${JSON.stringify(tooLong.payload?.error?.fieldErrors)}`,
  );

  const emptyTitle = await api('POST', '/api/deals', {
    body: {
      title: '   ',
      client_id: client.payload.id,
      manager_user_id: manager.id,
      crm_type: 'auto',
    },
  });
  check(
    emptyTitle.status === 422 && Boolean(emptyTitle.payload?.error?.fieldErrors?.title),
    'Пустое наименование отклонено',
    `статус ${emptyTitle.status}`,
  );

  // --- Обязательность клиента и менеджера ----------------------------------
  const noClient = await api('POST', '/api/deals', {
    body: { title: 'Сделка 1', manager_user_id: manager.id, crm_type: 'auto' },
  });
  check(
    noClient.status === 422 && Boolean(noClient.payload?.error?.fieldErrors?.client_id),
    'Сделка без клиента не сохраняется',
    `статус ${noClient.status}`,
  );

  const badManager = await api('POST', '/api/deals', {
    body: {
      title: 'Сделка 1',
      client_id: client.payload.id,
      manager_user_id: 'usr-unknown',
      crm_type: 'auto',
    },
  });
  check(
    badManager.status === 422 && Boolean(badManager.payload?.error?.fieldErrors?.manager_user_id),
    'Несуществующий менеджер отклонён',
    `статус ${badManager.status}`,
  );

  // --- Менеджер по умолчанию, дата, CRM и столбец «Новая» ------------------
  const autoDeal = await api('POST', '/api/deals', {
    body: { title: 'Сделка по умолчанию', client_id: client.payload.id, crm_type: 'auto' },
  });
  check(
    autoDeal.status === 201 && autoDeal.payload?.manager_user_id === manager.id,
    'Менеджер по умолчанию — пользователь, создающий сделку',
    `${autoDeal.status} ${autoDeal.payload?.manager_user_id}`,
  );
  check(
    autoDeal.payload?.crm_type === 'auto',
    'Сделка сохранена в CRM «Авто»',
    String(autoDeal.payload?.crm_type),
  );
  check(
    autoDeal.payload?.status === 'auto-1',
    'Статус по умолчанию в CRM «Авто» — «Новая» (auto-1)',
    String(autoDeal.payload?.status),
  );

  const createdAt = autoDeal.payload?.created_at;
  check(
    typeof createdAt === 'string' && !Number.isNaN(Date.parse(createdAt)),
    'Дата и время создания проставлены сервером',
    String(createdAt),
  );
  check(
    autoDeal.payload?.created_at === autoDeal.payload?.updated_at,
    'При создании created_at равен updated_at',
    String(autoDeal.payload?.updated_at),
  );

  // --- CRM «Иные»: свой столбец и запрет чужого статуса --------------------
  const otherDeal = await api('POST', '/api/deals', {
    body: {
      title: 'Иная сделка',
      client_id: client.payload.id,
      manager_user_id: manager.id,
      crm_type: 'other',
      status: 'other-2',
    },
  });
  check(
    otherDeal.status === 201 &&
      otherDeal.payload?.crm_type === 'other' &&
      otherDeal.payload?.status === 'other-2',
    'Сделка сохранена в CRM «Иные» в выбранном столбце',
    `${otherDeal.status} ${otherDeal.payload?.crm_type}/${otherDeal.payload?.status}`,
  );

  const badStatus = await api('POST', '/api/deals', {
    body: {
      title: 'Плохой статус',
      client_id: client.payload.id,
      manager_user_id: manager.id,
      crm_type: 'other',
      status: 'auto-1',
    },
  });
  check(
    badStatus.status === 422 && Boolean(badStatus.payload?.error?.fieldErrors?.status),
    'Статус из другой CRM отклонён',
    `статус ${badStatus.status}`,
  );

  // --- Список сделок по CRM ------------------------------------------------
  const autoList = await api('GET', '/api/deals?crmType=auto');
  check(
    autoList.status === 200 &&
      autoList.payload?.items?.length === 1 &&
      autoList.payload.items[0].id === autoDeal.payload.id,
    'Список «Авто» содержит только сделки «Авто»',
    `items ${autoList.payload?.items?.length}`,
  );

  const otherList = await api('GET', '/api/deals?crmType=other');
  check(
    otherList.payload?.items?.length === 1 &&
      otherList.payload.items[0].id === otherDeal.payload.id,
    'Список «Иные» содержит только сделки «Иные»',
    `items ${otherList.payload?.items?.length}`,
  );

  // --- Комментарий: сохраняется и возвращается -----------------------------
  check(
    autoDeal.payload?.comment === null,
    'Без комментария поле пустое',
    String(autoDeal.payload?.comment),
  );

  const withComment = await api('POST', '/api/deals', {
    body: {
      title: 'Сделка с комментарием',
      client_id: client.payload.id,
      manager_user_id: manager.id,
      crm_type: 'other',
      comment: '  Первая строка\nВторая строка  ',
    },
  });
  check(
    withComment.status === 201 &&
      withComment.payload?.comment === 'Первая строка\nВторая строка',
    'Комментарий сохранён без внешних пробелов',
    JSON.stringify(withComment.payload?.comment),
  );

  const commentView = await api('GET', `/api/deals/${withComment.payload.id}`);
  check(
    commentView.payload?.comment === 'Первая строка\nВторая строка',
    'Комментарий возвращается в просмотре сделки',
    JSON.stringify(commentView.payload?.comment),
  );

  const longComment = await api('POST', '/api/deals', {
    body: {
      title: 'Длинный комментарий',
      client_id: client.payload.id,
      manager_user_id: manager.id,
      crm_type: 'other',
      comment: 'а'.repeat(501),
    },
  });
  check(
    longComment.status === 422 && Boolean(longComment.payload?.error?.fieldErrors?.comment),
    'Комментарий длиннее 500 символов отклонён',
    `статус ${longComment.status}`,
  );

  // --- Просмотр сделки и клиент из сделки ----------------------------------
  const single = await api('GET', `/api/deals/${autoDeal.payload.id}`);
  check(
    single.status === 200 &&
      single.payload?.client_full_name === 'Сделкин Пётр' &&
      typeof single.payload?.created_at === 'string',
    'Просмотр сделки отдаёт данные клиента и дату создания',
    `статус ${single.status}`,
  );

  const clients = await api('GET', `/api/clients?search=${encodeURIComponent('Сделкин')}`);
  check(
    clients.payload?.total === 1 && clients.payload?.items?.[0]?.id === client.payload.id,
    'Созданный из сделки клиент есть в списке клиентов',
    `total ${clients.payload?.total}`,
  );

  // --- Обновление сделки ----------------------------------------------------
  const updated = await api('PATCH', `/api/deals/${autoDeal.payload.id}`, {
    body: {
      title: 'Обновлённая сделка',
      client_id: client.payload.id,
      manager_user_id: manager.id,
      status: 'auto-2',
      comment: 'Новый комментарий',
    },
  });
  check(
    updated.status === 200 &&
      updated.payload?.title === 'Обновлённая сделка' &&
      updated.payload?.comment === 'Новый комментарий',
    'Поля сделки обновлены',
    `${updated.status} ${updated.payload?.title}`,
  );
  check(
    updated.payload?.status === 'auto-2' && updated.payload?.crm_type === 'auto',
    'Смена статуса переносит сделку в столбец той же CRM',
    `${updated.payload?.crm_type}/${updated.payload?.status}`,
  );
  check(
    updated.payload?.created_at === autoDeal.payload.created_at,
    'Дата создания при обновлении не меняется',
    String(updated.payload?.created_at),
  );
  check(
    updated.payload?.updated_at !== autoDeal.payload.updated_at,
    'Дата изменения обновляется',
    String(updated.payload?.updated_at),
  );

  const autoListAfter = await api('GET', '/api/deals?crmType=auto');
  const moved = autoListAfter.payload?.items?.find((item) => item.id === autoDeal.payload.id);
  check(
    moved?.status === 'auto-2',
    'Канбан отдаёт сделку с новым статусом',
    String(moved?.status),
  );

  const updateNoClient = await api('PATCH', `/api/deals/${autoDeal.payload.id}`, {
    body: { title: 'Без клиента', manager_user_id: manager.id, status: 'auto-1' },
  });
  check(
    updateNoClient.status === 422 && Boolean(updateNoClient.payload?.error?.fieldErrors?.client_id),
    'Обновление без клиента отклонено',
    `статус ${updateNoClient.status}`,
  );

  const updateBadManager = await api('PATCH', `/api/deals/${autoDeal.payload.id}`, {
    body: {
      title: 'Плохой менеджер',
      client_id: client.payload.id,
      manager_user_id: 'usr-unknown',
      status: 'auto-1',
    },
  });
  check(
    updateBadManager.status === 422 &&
      Boolean(updateBadManager.payload?.error?.fieldErrors?.manager_user_id),
    'Несуществующий менеджер при обновлении отклонён',
    `статус ${updateBadManager.status}`,
  );

  const updateLongTitle = await api('PATCH', `/api/deals/${autoDeal.payload.id}`, {
    body: {
      title: 'б'.repeat(31),
      client_id: client.payload.id,
      manager_user_id: manager.id,
      status: 'auto-1',
    },
  });
  check(
    updateLongTitle.status === 422 && Boolean(updateLongTitle.payload?.error?.fieldErrors?.title),
    'Наименование длиннее 30 символов при обновлении отклонено',
    `статус ${updateLongTitle.status}`,
  );

  const updateBadStatus = await api('PATCH', `/api/deals/${autoDeal.payload.id}`, {
    body: {
      title: 'Чужой статус',
      client_id: client.payload.id,
      manager_user_id: manager.id,
      status: 'other-1',
    },
  });
  check(
    updateBadStatus.status === 422 && Boolean(updateBadStatus.payload?.error?.fieldErrors?.status),
    'Статус из другой CRM при обновлении отклонён',
    `статус ${updateBadStatus.status}`,
  );

  const updateMissing = await api('PATCH', '/api/deals/deal-unknown', {
    body: {
      title: 'Нет сделки',
      client_id: client.payload.id,
      manager_user_id: manager.id,
      status: 'auto-1',
    },
  });
  check(
    updateMissing.status === 404,
    'Обновление несуществующей сделки — 404',
    `статус ${updateMissing.status}`,
  );

  // --- Поиск и отбор сделок ------------------------------------------------
  const secondClient = await api('POST', '/api/clients', {
    body: {
      last_name: 'Петрова',
      first_name: 'Ольга',
      phone: '+375291112233',
      responsible_user_id: manager.id,
    },
  });
  const dealAlpha = await api('POST', '/api/deals', {
    body: {
      title: 'Альфа проект',
      client_id: client.payload.id,
      manager_user_id: manager.id,
      crm_type: 'other',
      status: 'other-3',
    },
  });
  const dealBeta = await api('POST', '/api/deals', {
    body: {
      title: 'Бета запуск',
      client_id: secondClient.payload.id,
      manager_user_id: manager.id,
      crm_type: 'other',
      status: 'other-4',
    },
  });

  const searchTitle = await api(
    'GET',
    `/api/deals?crmType=other&search=${encodeURIComponent('альфа')}`,
  );
  check(
    searchTitle.payload?.items?.length === 1 &&
      searchTitle.payload.items[0].id === dealAlpha.payload.id,
    'Поиск по наименованию без учёта регистра',
    `items ${searchTitle.payload?.items?.length}`,
  );

  const searchName = await api(
    'GET',
    `/api/deals?crmType=other&search=${encodeURIComponent('петрова')}`,
  );
  check(
    searchName.payload?.items?.length === 1 &&
      searchName.payload.items[0].id === dealBeta.payload.id,
    'Поиск по ФИО клиента',
    `items ${searchName.payload?.items?.length}`,
  );

  const searchDigits = await api('GET', '/api/deals?crmType=other&search=1112233');
  check(
    searchDigits.payload?.items?.length === 1 &&
      searchDigits.payload.items[0].id === dealBeta.payload.id,
    'Поиск по цифрам телефона',
    `items ${searchDigits.payload?.items?.length}`,
  );

  const searchMask = await api(
    'GET',
    `/api/deals?crmType=other&search=${encodeURIComponent('+375 (29) 111-22-33')}`,
  );
  check(
    searchMask.payload?.items?.length === 1 &&
      searchMask.payload.items[0].id === dealBeta.payload.id,
    'Поиск по телефону в формате маски',
    `items ${searchMask.payload?.items?.length}`,
  );

  const searchEighty = await api('GET', '/api/deals?crmType=other&search=80291112233');
  check(
    searchEighty.payload?.items?.length === 1 &&
      searchEighty.payload.items[0].id === dealBeta.payload.id,
    'Поиск по телефону с префиксом 80',
    `items ${searchEighty.payload?.items?.length}`,
  );

  const today = new Date().toISOString().slice(0, 10);
  const inRange = await api('GET', `/api/deals?crmType=other&dateFrom=${today}&dateTo=${today}`);
  const inRangeIds = (inRange.payload?.items ?? []).map((deal) => deal.id);
  check(
    inRangeIds.includes(dealAlpha.payload.id) && inRangeIds.includes(dealBeta.payload.id),
    'Отбор по диапазону дат включает сделки за сегодня',
    `items ${inRangeIds.length}`,
  );

  const outOfRange = await api('GET', '/api/deals?crmType=other&dateFrom=2000-01-01&dateTo=2000-01-01');
  check(
    outOfRange.payload?.items?.length === 0,
    'Отбор по диапазону дат вне периода пуст',
    `items ${outOfRange.payload?.items?.length}`,
  );

  const combined = await api(
    'GET',
    `/api/deals?crmType=other&search=${encodeURIComponent('альфа')}&dateFrom=${today}&dateTo=${today}`,
  );
  check(
    combined.payload?.items?.length === 1 && combined.payload.items[0].id === dealAlpha.payload.id,
    'Поиск и отбор по дате работают вместе',
    `items ${combined.payload?.items?.length}`,
  );

  const combinedEmpty = await api(
    'GET',
    `/api/deals?crmType=other&search=${encodeURIComponent('альфа')}&dateFrom=2000-01-01&dateTo=2000-01-01`,
  );
  check(
    combinedEmpty.payload?.items?.length === 0,
    'Поиск при отборе вне периода пуст',
    `items ${combinedEmpty.payload?.items?.length}`,
  );

  const otherCrm = await api('GET', `/api/deals?crmType=auto&search=${encodeURIComponent('альфа')}`);
  check(
    otherCrm.payload?.items?.length === 0,
    'Поиск действует только в выбранной CRM',
    `items ${otherCrm.payload?.items?.length}`,
  );

  // --- Взаимодействия клиента ----------------------------------------------
  const interaction = await api('POST', '/api/interactions', {
    body: {
      client_id: client.payload.id,
      type: 'meeting',
      title: 'Встреча по сделке',
      planned_at: new Date(Date.now() + 3600000).toISOString(),
      responsible_user_id: manager.id,
    },
  });
  check(interaction.status === 201, 'Взаимодействие клиента создано', `статус ${interaction.status}`);

  const clientInteractions = await api(
    'GET',
    `/api/clients/${client.payload.id}/interactions?status=all`,
  );
  check(
    clientInteractions.status === 200 &&
      Array.isArray(clientInteractions.payload?.items) &&
      clientInteractions.payload.items.some((item) => item.id === interaction.payload.id),
    'Взаимодействия клиента отдаются списком',
    `items ${clientInteractions.payload?.items?.length}`,
  );

  // --- Справочники ----------------------------------------------------------
  const dictionaries = await api('GET', '/api/dictionaries');
  const channelDict = (dictionaries.payload?.items ?? []).find((item) => item.code === 'channels');
  const lossDict = (dictionaries.payload?.items ?? []).find((item) => item.code === 'loss_reasons');
  check(
    channelDict?.title === 'Каналы' && lossDict?.title === 'Причины проигрыша',
    'Справочники «Каналы» и «Причины проигрыша» доступны',
    `${channelDict?.title} / ${lossDict?.title}`,
  );

  const channels = await api('GET', '/api/dictionaries/channels/values');
  check(
    channels.payload?.items?.length === 7 &&
      channels.payload.items.some((item) => item.value === 'Instagram'),
    'Значения справочника «Каналы» отдаются',
    `items ${channels.payload?.items?.length}`,
  );

  const lossReasons = await api('GET', '/api/dictionaries/loss_reasons/values');
  check(
    lossReasons.payload?.items?.length === 13,
    'Значения справочника «Причины проигрыша» отдаются',
    `items ${lossReasons.payload?.items?.length}`,
  );

  const missingDictionary = await api('GET', '/api/dictionaries/unknown/values');
  check(
    missingDictionary.status === 404,
    'Неизвестный справочник — 404',
    `статус ${missingDictionary.status}`,
  );

  // --- Новые поля сделки ----------------------------------------------------
  const channelId = channels.payload.items[0].id;
  const lossReasonId = lossReasons.payload.items[0].id;

  const plainDeal = await api('POST', '/api/deals', {
    body: { title: 'Без доп поля', client_id: client.payload.id, crm_type: 'other' },
  });
  check(
    plainDeal.status === 201 &&
      plainDeal.payload?.supplier_id === null &&
      plainDeal.payload?.channel_value_id === null &&
      plainDeal.payload?.loss_reason_value_id === null,
    'Поставщик и канал необязательны',
    `${plainDeal.status} ${plainDeal.payload?.supplier_id}/${plainDeal.payload?.channel_value_id}`,
  );

  const filledDeal = await api('POST', '/api/deals', {
    body: {
      title: 'С каналом',
      client_id: client.payload.id,
      crm_type: 'other',
      channel_value_id: channelId,
    },
  });
  check(
    filledDeal.status === 201 && filledDeal.payload?.channel_value === 'Instagram',
    'Канал сохраняется и возвращается',
    `${filledDeal.status} ${filledDeal.payload?.channel_value}`,
  );

  const badSupplier = await api('POST', '/api/deals', {
    body: {
      title: 'Чужой поставщик',
      client_id: client.payload.id,
      crm_type: 'other',
      supplier_id: 'supplier-unknown',
    },
  });
  check(
    badSupplier.status === 422 && Boolean(badSupplier.payload?.error?.fieldErrors?.supplier_id),
    'Несуществующий поставщик отклонён',
    `статус ${badSupplier.status}`,
  );

  const wrongChannel = await api('POST', '/api/deals', {
    body: {
      title: 'Чужой канал',
      client_id: client.payload.id,
      crm_type: 'other',
      channel_value_id: lossReasonId,
    },
  });
  check(
    wrongChannel.status === 422 &&
      Boolean(wrongChannel.payload?.error?.fieldErrors?.channel_value_id),
    'Значение из другого справочника не принимается как канал',
    `статус ${wrongChannel.status}`,
  );

  // --- Причина проигрыша ----------------------------------------------------
  const lossWithoutReason = await api('POST', '/api/deals', {
    body: {
      title: 'Проигрыш без причины',
      client_id: client.payload.id,
      crm_type: 'auto',
      status: 'auto-5-loss',
    },
  });
  check(
    lossWithoutReason.status === 422 &&
      Boolean(lossWithoutReason.payload?.error?.fieldErrors?.loss_reason_value_id),
    'Без причины проигрыша статус «Проиграна» не сохраняется',
    `статус ${lossWithoutReason.status}`,
  );

  const lossDeal = await api('POST', '/api/deals', {
    body: {
      title: 'Проигранная сделка',
      client_id: client.payload.id,
      crm_type: 'auto',
      status: 'auto-5-loss',
      loss_reason_value_id: lossReasonId,
    },
  });
  check(
    lossDeal.status === 201 && lossDeal.payload?.loss_reason_value === 'Битая заявка',
    'Причина проигрыша сохраняется',
    `${lossDeal.status} ${lossDeal.payload?.loss_reason_value}`,
  );

  const movedDeal = await api('PATCH', `/api/deals/${lossDeal.payload.id}`, {
    body: {
      title: 'Вернули в работу',
      client_id: client.payload.id,
      status: 'auto-1',
      loss_reason_value_id: lossReasonId,
    },
  });
  check(
    movedDeal.status === 200 && movedDeal.payload?.loss_reason_value_id === null,
    'При смене статуса причина проигрыша очищается',
    `${movedDeal.status} ${movedDeal.payload?.loss_reason_value_id}`,
  );

  // --- Деактивация значения справочника -------------------------------------
  const removable = await api('POST', '/api/dictionaries/channels/values', {
    body: { value: 'Временный канал' },
  });
  check(removable.status === 201, 'Значение справочника добавлено', `статус ${removable.status}`);

  const renamed = await api('PATCH', `/api/dictionaries/channels/values/${removable.payload.id}`, {
    body: { value: 'Переименованный канал' },
  });
  check(
    renamed.status === 200 && renamed.payload?.value === 'Переименованный канал',
    'Значение справочника переименовано',
    `${renamed.status} ${renamed.payload?.value}`,
  );

  const dealWithRemovable = await api('POST', '/api/deals', {
    body: {
      title: 'С временным каналом',
      client_id: client.payload.id,
      crm_type: 'other',
      channel_value_id: removable.payload.id,
    },
  });
  check(
    dealWithRemovable.status === 201,
    'Сделка с новым значением создана',
    `статус ${dealWithRemovable.status}`,
  );

  const removed = await api('DELETE', `/api/dictionaries/channels/values/${removable.payload.id}`);
  check(
    removed.status === 200 && removed.payload?.is_active === false,
    'Удаление значения — деактивация',
    `${removed.status} ${removed.payload?.is_active}`,
  );

  const activeChannels = await api('GET', '/api/dictionaries/channels/values');
  check(
    !(activeChannels.payload?.items ?? []).some((item) => item.id === removable.payload.id),
    'Деактивированное значение скрыто из выбора',
    `items ${activeChannels.payload?.items?.length}`,
  );

  const allChannels = await api('GET', '/api/dictionaries/channels/values?includeInactive=true');
  check(
    (allChannels.payload?.items ?? []).some(
      (item) => item.id === removable.payload.id && item.is_active === false,
    ),
    'Деактивированное значение доступно с includeInactive',
    `items ${allChannels.payload?.items?.length}`,
  );

  const dealAfterRemoval = await api('GET', `/api/deals/${dealWithRemovable.payload.id}`);
  check(
    dealAfterRemoval.payload?.channel_value === 'Переименованный канал',
    'Старая сделка продолжает показывать деактивированное значение',
    String(dealAfterRemoval.payload?.channel_value),
  );

  // --- Потенциал сделки -----------------------------------------------------
  const noPotential = await apiRaw('POST', '/api/deals', {
    title: 'Без потенциала',
    client_id: client.payload.id,
    crm_type: 'other',
  });
  check(
    noPotential.status === 422 &&
      noPotential.payload?.error?.fieldErrors?.potential === 'Укажите потенциал',
    'Потенциал обязателен',
    `${noPotential.status} ${noPotential.payload?.error?.fieldErrors?.potential}`,
  );

  for (const [label, value] of [
    ['отрицательный', -5],
    ['три знака после запятой', 1.234],
    ['не число', 'abc'],
  ]) {
    const bad = await apiRaw('POST', '/api/deals', {
      title: 'Плохой потенциал',
      client_id: client.payload.id,
      crm_type: 'other',
      potential: value,
    });
    check(
      bad.status === 422 && Boolean(bad.payload?.error?.fieldErrors?.potential),
      `Потенциал (${label}) отклонён`,
      `статус ${bad.status}`,
    );
  }

  const withPotential = await api('POST', '/api/deals', {
    body: {
      title: 'С потенциалом',
      client_id: client.payload.id,
      crm_type: 'other',
      status: 'other-1',
      potential: 12500.5,
    },
  });
  check(
    withPotential.status === 201 && withPotential.payload?.potential === 12500.5,
    'Потенциал сохраняется и возвращается',
    `${withPotential.status} ${withPotential.payload?.potential}`,
  );

  // --- Суммы по столбцам и статусам -----------------------------------------
  await api('POST', '/api/deals', {
    body: {
      title: 'Сумма А',
      client_id: client.payload.id,
      crm_type: 'other',
      status: 'other-2',
      potential: 1000,
    },
  });
  await api('POST', '/api/deals', {
    body: {
      title: 'Сумма Б',
      client_id: client.payload.id,
      crm_type: 'other',
      status: 'other-2',
      potential: 2500.5,
    },
  });
  await api('POST', '/api/deals', {
    body: {
      title: 'Сумма В',
      client_id: client.payload.id,
      crm_type: 'other',
      status: 'other-3',
      potential: 400,
    },
  });

  const listed = await api('GET', '/api/deals?crmType=other');
  const sums = (listed.payload?.items ?? []).reduce((acc, deal) => {
    acc[deal.status] = Math.round(((acc[deal.status] ?? 0) + deal.potential) * 100) / 100;
    return acc;
  }, {});
  check(
    sums['other-2'] === 3500.5 && sums['other-3'] === 400,
    'Потенциалы суммируются по столбцам и статусам',
    JSON.stringify(sums),
  );

  // --- Предмет взаимодействия -----------------------------------------------
  const dealA = await api('POST', '/api/deals', {
    body: { title: 'Предмет А', client_id: client.payload.id, crm_type: 'auto', status: 'auto-1' },
  });
  const dealB = await api('POST', '/api/deals', {
    body: { title: 'Предмет Б', client_id: client.payload.id, crm_type: 'auto', status: 'auto-1' },
  });
  const plannedAt = new Date(Date.now() + 7200000).toISOString();
  const interactionA = await api('POST', '/api/interactions', {
    body: {
      client_id: client.payload.id,
      type: 'call',
      title: 'По сделке А',
      planned_at: plannedAt,
      responsible_user_id: manager.id,
      deal_id: dealA.payload.id,
    },
  });
  check(
    interactionA.status === 201 && interactionA.payload?.deal_title === 'Предмет А',
    'Предмет взаимодействия сохраняется',
    `${interactionA.status} ${interactionA.payload?.deal_title}`,
  );

  await api('POST', '/api/interactions', {
    body: {
      client_id: client.payload.id,
      type: 'call',
      title: 'По сделке Б',
      planned_at: plannedAt,
      responsible_user_id: manager.id,
      deal_id: dealB.payload.id,
    },
  });
  await api('POST', '/api/interactions', {
    body: {
      client_id: client.payload.id,
      type: 'call',
      title: 'Без предмета',
      planned_at: plannedAt,
      responsible_user_id: manager.id,
    },
  });

  const byDeal = await api(
    'GET',
    `/api/clients/${client.payload.id}/interactions?status=all&dealId=${dealA.payload.id}`,
  );
  check(
    byDeal.status === 200 &&
      byDeal.payload?.items?.length === 1 &&
      byDeal.payload.items[0].id === interactionA.payload.id,
    'Взаимодействия сделки отдаются только по предмету',
    `items ${byDeal.payload?.items?.length}`,
  );

  const allClientInteractions = await api(
    'GET',
    `/api/clients/${client.payload.id}/interactions?status=all`,
  );
  check(
    (allClientInteractions.payload?.items ?? []).length >= 4,
    'Без фильтра по предмету видны все взаимодействия клиента',
    `items ${allClientInteractions.payload?.items?.length}`,
  );

  const badDeal = await apiRaw('POST', '/api/interactions', {
    client_id: client.payload.id,
    type: 'call',
    title: 'Чужая сделка',
    planned_at: plannedAt,
    responsible_user_id: manager.id,
    deal_id: 'deal-unknown',
  });
  check(
    badDeal.status === 422 && Boolean(badDeal.payload?.error?.fieldErrors?.deal_id),
    'Несуществующий предмет взаимодействия отклонён',
    `статус ${badDeal.status}`,
  );

  // Поиск сделок без типа CRM: поле «Предмет взаимодействия».
  const pickerSearch = await api('GET', `/api/deals?search=${encodeURIComponent('предмет а')}`);
  check(
    pickerSearch.status === 200 && pickerSearch.payload?.items?.length === 1,
    'Поиск сделок для поля предмета работает по всем CRM',
    `items ${pickerSearch.payload?.items?.length}`,
  );

  // --- История изменений сделки ---------------------------------------------
  const history0 = await api('GET', `/api/deals/${dealA.payload.id}/history`);
  const createdEntry = (history0.payload?.items ?? []).find((item) => item.action === 'create');
  check(
    history0.status === 200 &&
      createdEntry?.action === 'create' &&
      createdEntry?.description === 'Создал сделку',
    'Создание сделки попадает в историю',
    `${history0.status} ${createdEntry?.description}`,
  );
  check(
    createdEntry?.user_full_name ===
      `${manager.last_name} ${manager.first_name} ${manager.middle_name ?? ''}`.trim(),
    'В записи истории указан автор действия',
    String(createdEntry?.user_full_name),
  );

  // Изменение нескольких полей одним сохранением — одна запись со списком.
  const edited = await api('PATCH', `/api/deals/${dealA.payload.id}`, {
    body: { title: 'Предмет А2', client_id: client.payload.id, status: 'auto-1', potential: 12500.5 },
  });
  const history1 = await api('GET', `/api/deals/${dealA.payload.id}/history`);
  const editEntry = history1.payload?.items?.[0];
  const titleChange = (editEntry?.changes ?? []).find((item) => item.field === 'Наименование');
  const potentialChange = (editEntry?.changes ?? []).find((item) => item.field === 'Потенциал');
  check(
    edited.status === 200 &&
      history1.payload?.items?.length === (history0.payload?.items?.length ?? 0) + 1 &&
      editEntry?.description === 'Изменил поля сделки' &&
      editEntry?.changes?.length === 2,
    'Несколько изменённых полей — одна запись истории',
    `${history1.payload?.items?.length} записей, изменений ${editEntry?.changes?.length}`,
  );
  check(
    titleChange?.before === 'Предмет А' &&
      titleChange?.after === 'Предмет А2' &&
      potentialChange?.before === `0\u00A0BYN` &&
      potentialChange?.after === `12\u00A0500,50\u00A0BYN`,
    'В записи истории видны «было» и «стало» в читаемом виде',
    JSON.stringify([titleChange, potentialChange]),
  );

  // Сохранение без фактических изменений записи не создаёт.
  const sameValues = await api('PATCH', `/api/deals/${dealA.payload.id}`, {
    body: { title: 'Предмет А2', client_id: client.payload.id, status: 'auto-1', potential: 12500.5 },
  });
  const history2 = await api('GET', `/api/deals/${dealA.payload.id}/history`);
  check(
    sameValues.status === 200 &&
      history2.payload?.items?.length === history1.payload?.items?.length,
    'Без фактических изменений запись не создаётся',
    `записей ${history2.payload?.items?.length}`,
  );

  // Смена статуса — отдельная запись с названиями столбцов, а не их кодами.
  await api('PATCH', `/api/deals/${dealA.payload.id}`, {
    body: { title: 'Предмет А2', client_id: client.payload.id, status: 'auto-3', potential: 12500.5 },
  });
  const history3 = await api('GET', `/api/deals/${dealA.payload.id}/history`);
  const statusEntry = history3.payload?.items?.[0];
  check(
    statusEntry?.action === 'status' &&
      statusEntry?.description === 'Сменил статус' &&
      statusEntry?.changes?.[0]?.field === 'Статус' &&
      statusEntry?.changes?.[0]?.before === 'Новая' &&
      statusEntry?.changes?.[0]?.after === 'Столбец 3',
    'Смена статуса попадает в историю',
    `${statusEntry?.description} ${JSON.stringify(statusEntry?.changes)}`,
  );

  // Взаимодействие с предметом отражается в истории этой сделки.
  const interactionEntry = (history3.payload?.items ?? []).find(
    (item) => item.description === 'Добавил взаимодействие',
  );
  check(
    interactionEntry?.action === 'interaction' && interactionEntry?.changes?.length === 0,
    'Создание взаимодействия сделки попадает в историю',
    String(interactionEntry?.description),
  );

  // Клиент показывается ФИО, а не идентификатором.
  const historyClient = await api('POST', '/api/clients', {
    body: {
      last_name: 'Второй',
      first_name: 'Клиент',
      phone: '+375291234598',
      responsible_user_id: manager.id,
    },
  });
  await api('PATCH', `/api/deals/${dealA.payload.id}`, {
    body: {
      title: 'Предмет А2',
      client_id: historyClient.payload.id,
      status: 'auto-3',
      potential: 12500.5,
    },
  });
  const history4 = await api('GET', `/api/deals/${dealA.payload.id}/history`);
  const clientEntry = (history4.payload?.items?.[0]?.changes ?? []).find(
    (item) => item.field === 'Клиент',
  );
  check(
    clientEntry?.before === 'Сделкин Пётр' && clientEntry?.after === 'Второй Клиент',
    'В истории клиент показан ФИО, а не идентификатором',
    JSON.stringify(clientEntry),
  );

  // Значения фиксируются на момент действия: переименование значения
  // справочника прежние записи истории не меняет.
  const channelValue = await api('POST', '/api/dictionaries/channels/values', {
    body: { value: 'Старый канал' },
  });
  await api('PATCH', `/api/deals/${dealA.payload.id}`, {
    body: {
      title: 'Предмет А2',
      client_id: historyClient.payload.id,
      status: 'auto-3',
      potential: 12500.5,
      channel_value_id: channelValue.payload.id,
    },
  });
  const history5 = await api('GET', `/api/deals/${dealA.payload.id}/history`);
  const channelEntry = (history5.payload?.items?.[0]?.changes ?? []).find(
    (item) => item.field === 'Канал',
  );
  await api('PATCH', `/api/dictionaries/channels/values/${channelValue.payload.id}`, {
    body: { value: 'Новый канал' },
  });
  const history6 = await api('GET', `/api/deals/${dealA.payload.id}/history`);
  const channelEntryAfterRename = (history6.payload?.items ?? [])
    .flatMap((item) => item.changes ?? [])
    .find((item) => item.field === 'Канал');
  check(
    channelEntry?.before === '—' &&
      channelEntry?.after === 'Старый канал' &&
      channelEntryAfterRename?.after === 'Старый канал',
    'Переименование значения справочника не меняет прежние записи',
    JSON.stringify([channelEntry, channelEntryAfterRename]),
  );

  // Порядок и лимит выдачи: новые записи сверху.
  const limited = await api('GET', `/api/deals/${dealA.payload.id}/history?limit=2`);
  check(
    limited.payload?.items?.length === 2 &&
      limited.payload?.hasMore === true &&
      limited.payload?.items?.[0]?.description === 'Изменил поле' &&
      limited.payload?.total >= 6,
    'История отдаётся от новых к старым и страницами',
    `items ${limited.payload?.items?.length}, всего ${limited.payload?.total}`,
  );

  // Права те же, что у карточки: без сделки истории нет.
  const foreignHistory = await api('GET', '/api/deals/deal-unknown/history');
  check(
    foreignHistory.status === 404,
    'История недоступна без права на сделку',
    `статус ${foreignHistory.status}`,
  );

  // Быстрые правки подряд: порядок «от новых к старым» не зависит от часов.
  const orderDeal = await api('POST', '/api/deals', {
    body: { title: 'Порядок 0', client_id: client.payload.id, crm_type: 'auto' },
  });
  for (let index = 1; index <= 4; index += 1) {
    await api('PATCH', `/api/deals/${orderDeal.payload.id}`, {
      body: {
        title: `Порядок ${index}`,
        client_id: client.payload.id,
        status: 'auto-1',
        potential: 0,
      },
    });
  }
  const orderHistory = await api('GET', `/api/deals/${orderDeal.payload.id}/history`);
  const orderAfter = (orderHistory.payload?.items ?? [])
    .map((item) => (item.changes ?? []).find((change) => change.field === 'Наименование')?.after)
    .filter(Boolean);
  check(
    JSON.stringify(orderAfter) ===
      JSON.stringify(['Порядок 4', 'Порядок 3', 'Порядок 2', 'Порядок 1']),
    'Быстрые правки идут от новых к старым',
    JSON.stringify(orderAfter),
  );


} finally {
  await app.close().catch(() => {});
  for (const suffix of ['', '-wal', '-shm']) {
    rmSync(`${DB_FILE}${suffix}`, { force: true });
  }
}

for (const { ok, title, detail } of results) {
  console.log(`${ok ? 'ок  ' : 'ОШИБКА'} ${title}${detail ? ` — ${detail}` : ''}`);
}

console.log(
  failed === 0
    ? `\nВсе проверки серверной логики сделок пройдены (${results.length}).`
    : `\nОшибок: ${failed} из ${results.length}`,
);

process.exitCode = failed === 0 ? 0 : 1;
