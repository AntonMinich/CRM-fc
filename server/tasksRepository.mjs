/**
 * Запросы к таблице «Задачи» (tasks) и общий список раздела «Задачи».
 *
 * Статус и колонка канбана считаются сервером по времени: «В работе» до срока,
 * «Просрочена» после срока, «Выполнена» после закрытия. Раздел показывает
 * задачи вместе с плановыми взаимодействиями — они только для чтения.
 */

import { randomUUID } from 'node:crypto';

import { getDb } from './db.mjs';
import { formatHistoryDateTime } from './dealHistoryRepository.mjs';
import {
  getCurrentUserId,
  interactionViewStatus,
  listAllInteractions,
} from './interactionsRepository.mjs';
import { paginate } from './search.mjs';
import { listMyServiceDeskRaw } from './serviceDeskSubtasksRepository.mjs';

/** За сколько до срока предупреждать о задаче. */
export const TASK_SOON_MS = 60 * 60 * 1000;

/**
 * За сколько до срока предупреждать о задаче комитета: её срок — 15 минут от
 * создания записи, поэтому предупреждение приходит за 5 минут до конца срока.
 */
export const COMMITTEE_TASK_SOON_MS = 5 * 60 * 1000;

/** Размер страницы списка и порции карточек колонки канбана. */
export const AGENDA_PAGE_SIZE = 15;

/**
 * Руководитель раздела: видит все задачи. Остальные пользователи видят только
 * свои задачи — правило продублировано в интерфейсе
 * (src/features/tasks/config/taskFields.ts).
 */
export const TASKS_SUPERVISOR_USER_ID = 'usr-minich-anton-andreevich';

const TASK_SELECT = `
  SELECT t.*,
         u.last_name AS responsible_last_name,
         u.first_name AS responsible_first_name,
         u.middle_name AS responsible_middle_name,
         cl.last_name AS client_last_name,
         cl.first_name AS client_first_name,
         cl.middle_name AS client_middle_name,
         s.name AS supplier_name,
         d.title AS deal_title
    FROM tasks t
    JOIN users u ON u.id = t.responsible_user_id
    LEFT JOIN clients cl ON cl.id = t.client_id
    LEFT JOIN suppliers s ON s.id = t.supplier_id
    LEFT JOIN deals d ON d.id = t.deal_id`;

/** ФИО из частей: незаполненные части пропускаются. */
function fullName(lastName, firstName, middleName) {
  return [lastName, firstName, middleName]
    .map((part) => (part ?? '').trim())
    .filter((part) => part !== '')
    .join(' ');
}

/** Статус задачи по времени: «В работе», «Просрочена», «Выполнена», «Отменена». */
export function taskStatus(row, now = Date.now()) {
  if (row.status === 'cancelled') return 'cancelled';
  if (row.status === 'done') return 'done';
  const due = Date.parse(row.due_at);
  if (!Number.isFinite(due)) return 'open';
  return due <= now ? 'overdue' : 'open';
}

/**
 * Просрочка выполнения: задача закрыта позже срока. Длительность — в минутах,
 * считается из сохранённых срока и времени выполнения, новых полей нет.
 */
export function taskLate(row) {
  if (row.status !== 'done') return { late: false, late_minutes: 0 };
  const due = Date.parse(row.due_at ?? '');
  const completed = Date.parse(row.completed_at ?? '');
  if (!Number.isFinite(due) || !Number.isFinite(completed)) {
    return { late: false, late_minutes: 0 };
  }
  // Ровно в срок задача выполнена вовремя: просрочка строго больше нуля.
  const diff = completed - due;
  if (!(diff > 0)) return { late: false, late_minutes: 0 };
  return { late: true, late_minutes: Math.max(1, Math.round(diff / 60000)) };
}

/** Начало суток в часовом поясе приложения. */
function dayStart(time) {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** Конец текущей недели: неделя считается с понедельника по воскресенье. */
function weekEnd(time) {
  const weekday = (new Date(dayStart(time)).getDay() + 6) % 7;
  return dayStart(time) + (7 - weekday) * 24 * 60 * 60 * 1000;
}

/** Дата элемента для отбора по периоду: у завершённых — дата закрытия или отмены. */
export function agendaDate(item) {
  if (item.status_view === 'done') return item.completed_at ?? item.due_at;
  if (item.status_view === 'cancelled') return item.updated_at ?? item.due_at;
  return item.due_at;
}

/** Отбор по периоду: границы включительно, сравнение по дню. */
export function inPeriod(value, from, to) {
  if (!from && !to) return true;
  const time = Date.parse(value ?? '');
  if (!Number.isFinite(time)) return false;
  const day = dayStart(time);
  if (from && day < dayStart(Date.parse(from))) return false;
  if (to && day > dayStart(Date.parse(to))) return false;
  return true;
}

/** Колонка канбана по сроку: сегодня, завтра, эта неделя, позже или завершено. */
export function kanbanColumn(dueAt, status, now = Date.now()) {
  // Отменённая задача, как и выполненная, показывается в «Завершено».
  if (status === 'done' || status === 'cancelled') return 'done';
  const due = Date.parse(dueAt ?? '');
  if (!Number.isFinite(due)) return 'later';
  const todayEnd = dayStart(now) + 24 * 60 * 60 * 1000;
  if (due < todayEnd) return 'today';
  if (due < todayEnd + 24 * 60 * 60 * 1000) return 'tomorrow';
  if (due < weekEnd(now)) return 'week';
  return 'later';
}

/** Строка базы -> объект для API. */
export function toTaskResponse(row, now = Date.now()) {
  const status = taskStatus(row, now);
  const late = taskLate(row);
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? null,
    due_at: row.due_at,
    status: row.status,
    status_view: status,
    column: kanbanColumn(row.due_at, status, now),
    responsible_user_id: row.responsible_user_id,
    responsible_full_name: fullName(
      row.responsible_last_name,
      row.responsible_first_name,
      row.responsible_middle_name,
    ),
    completed_at: row.completed_at ?? null,
    /** Просрочка выполнения: только у задач, закрытых позже срока. */
    late: late.late,
    late_minutes: late.late_minutes,
    interaction_id: row.interaction_id ?? null,
    client_id: row.client_id ?? null,
    supplier_id: row.supplier_id ?? null,
    /** Комитет, по которому поставлена задача: даёт тег «Комитет». */
    committee_id: row.committee_id ?? null,
    counterparty_type: row.client_id ? 'client' : row.supplier_id ? 'supplier' : null,
    counterparty_id: row.client_id ?? row.supplier_id ?? null,
    counterparty_name: row.client_id
      ? fullName(row.client_last_name, row.client_first_name, row.client_middle_name)
      : (row.supplier_name ?? null),
    /** Предмет взаимодействия задачи: связанная сделка. */
    deal_id: row.deal_id ?? null,
    deal_title: row.deal_title ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/** Задача по идентификатору: строка базы и объект API. */
export function getTaskById(id) {
  const row = getDb().prepare(`${TASK_SELECT} WHERE t.id = ?`).get(id);
  return row ? { row, task: toTaskResponse(row) } : null;
}

/** Поля задачи для журнала: «было/стало» в читаемом виде. */
const TASK_HISTORY_FIELDS = [
  { label: 'Наименование', value: (task) => task.title },
  { label: 'Срок', value: (task) => formatHistoryDateTime(task.due_at) },
  { label: 'Описание', value: (task) => (task.description ? task.description : '—') },
  { label: 'Предмет взаимодействия', value: (task) => task.deal_title ?? '—' },
];

/** Изменения задачи между двумя состояниями: только фактически изменённые поля. */
function taskFieldChanges(before, after) {
  const changes = [];
  for (const field of TASK_HISTORY_FIELDS) {
    const from = field.value(before);
    const to = field.value(after);
    if (from !== to) changes.push({ field: field.label, before: from, after: to });
  }
  return changes;
}

/** Запись в журнал задачи. Вызывается внутри действия над задачей. */
export function insertTaskHistory(
  db,
  { taskId, userId = null, action, description, changes = [] },
  createdAt,
) {
  db.prepare(
    `INSERT INTO task_history (id, task_id, user_id, action, description, changes_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    randomUUID(),
    taskId,
    userId ?? null,
    action,
    description,
    JSON.stringify(changes),
    createdAt ?? new Date().toISOString(),
  );
}

/** Журнал работы с задачей: от новых к старым. */
export function listTaskHistory(taskId) {
  return getDb()
    .prepare(
      `SELECT h.id, h.action, h.description, h.changes_json, h.created_at,
              u.last_name, u.first_name, u.middle_name
         FROM task_history h
         LEFT JOIN users u ON u.id = h.user_id
        WHERE h.task_id = ?
        ORDER BY h.created_at DESC, h.rowid DESC`,
    )
    .all(taskId)
    .map((row) => {
      let changes = [];
      try {
        const parsed = JSON.parse(row.changes_json ?? '[]');
        if (Array.isArray(parsed)) changes = parsed;
      } catch {
        changes = [];
      }
      return {
        id: row.id,
        action: row.action,
        description: row.description,
        // Системные записи (без пользователя) подписываются «Система».
        user_full_name:
          fullName(row.last_name, row.first_name, row.middle_name) || 'Система',
        created_at: row.created_at,
        changes,
      };
    });
}

/**
 * Транзакция верхнего уровня: если вызывающий код уже открыл транзакцию
 * (например, создание комитета), вложенная не начинается — работа идёт
 * в транзакции вызывающего.
 */
function beginTaskTransaction(db) {
  // node:sqlite: DatabaseSync#isTransaction — признак открытой транзакции.
  if (db.isTransaction === true) return false;
  db.exec('BEGIN');
  return true;
}

function commitTaskTransaction(db, own) {
  if (own) db.exec('COMMIT');
}

function rollbackTaskTransaction(db, own) {
  if (own) db.exec('ROLLBACK');
}

/** Создание задачи. Поля проверяются на уровне API. */
export function createTask(data, currentUserId) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = randomUUID();
  const ownTransaction = beginTaskTransaction(db);
  try {
    db.prepare(
      `INSERT INTO tasks
         (id, title, description, due_at, responsible_user_id, status, interaction_id,
          client_id, supplier_id, committee_id, deal_id, created_by_user_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      data.title,
      data.description,
      data.due_at,
      data.responsible_user_id,
      data.interaction_id ?? null,
      data.client_id ?? null,
      data.supplier_id ?? null,
      data.committee_id ?? null,
      data.deal_id ?? null,
      currentUserId,
      now,
      now,
    );
    insertTaskHistory(
      db,
      { taskId: id, userId: currentUserId, action: 'create', description: 'Создал задачу' },
      now,
    );
    commitTaskTransaction(db, ownTransaction);
  } catch (error) {
    rollbackTaskTransaction(db, ownTransaction);
    throw error;
  }
  return { status: 'ok', task: getTaskById(id).task };
}

/** Закрытие задачи: повторный вызов ничего не меняет; отменённая не закрывается. */
export function closeTask(id, { userId = null } = {}) {
  const found = getTaskById(id);
  if (!found) return { status: 'not_found' };
  if (found.row.status === 'cancelled') return { status: 'invalid_status' };
  if (found.row.status !== 'done') {
    const now = new Date().toISOString();
    const db = getDb();
    const ownTransaction = beginTaskTransaction(db);
    try {
      db.prepare(
        "UPDATE tasks SET status = 'done', completed_at = ?, updated_at = ? WHERE id = ?",
      ).run(now, now, id);
      insertTaskHistory(
        db,
        { taskId: id, userId, action: 'done', description: 'Выполнил задачу' },
        now,
      );
      commitTaskTransaction(db, ownTransaction);
    } catch (error) {
      rollbackTaskTransaction(db, ownTransaction);
      throw error;
    }
  }
  return { status: 'ok', task: getTaskById(id).task };
}

/** Отмена задачи: назад из «Отменено» не возвращаем, напоминания не создаются. */
export function cancelTask(id, { userId = null } = {}) {
  const found = getTaskById(id);
  if (!found) return { status: 'not_found' };
  if (found.row.status !== 'open') return { status: 'invalid_status' };
  const now = new Date().toISOString();
  const db = getDb();
  const ownTransaction = beginTaskTransaction(db);
  try {
    db.prepare("UPDATE tasks SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now, id);
    insertTaskHistory(
      db,
      { taskId: id, userId, action: 'cancelled', description: 'Отменил задачу' },
      now,
    );
    commitTaskTransaction(db, ownTransaction);
  } catch (error) {
    rollbackTaskTransaction(db, ownTransaction);
    throw error;
  }
  return { status: 'ok', task: getTaskById(id).task };
}

/** Правка задачи: название, срок и описание. Завершённая и отменённая не меняются. */
export function updateTask(id, data, { userId = null } = {}) {
  const found = getTaskById(id);
  if (!found) return { status: 'not_found' };
  if (found.row.status !== 'open') return { status: 'invalid_status' };

  const before = found.task;
  const now = new Date().toISOString();
  const db = getDb();
  const ownTransaction = beginTaskTransaction(db);
  try {
    db.prepare(
      'UPDATE tasks SET title = ?, description = ?, due_at = ?, deal_id = ?, updated_at = ? WHERE id = ?',
    ).run(data.title, data.description, data.due_at, data.deal_id ?? null, now, id);

    const after = getTaskById(id).task;
    const changes = taskFieldChanges(before, after);
    if (changes.length > 0) {
      insertTaskHistory(
        db,
        { taskId: id, userId, action: 'update', description: 'Изменил задачу', changes },
        now,
      );
    }
    commitTaskTransaction(db, ownTransaction);

    return {
      status: 'ok',
      task: after,
      /** Срок изменился: уведомления задачи нужно пересчитать. */
      dueChanged: found.row.due_at !== data.due_at,
    };
  } catch (error) {
    rollbackTaskTransaction(db, ownTransaction);
    throw error;
  }
}

/** Задачи по фильтрам раздела: поиск по названию и контрагенту, период. */
export function listTasks(
  {
    search = '',
    status = 'all',
    responsible = 'all',
    mine = false,
    dateFrom = '',
    dateTo = '',
  } = {},
  { currentUserId = getCurrentUserId(), now = Date.now() } = {},
) {
  const rows = getDb()
    .prepare(TASK_SELECT)
    .all()
    .map((row) => toTaskResponse(row, now));
  const query = search.trim().toLocaleLowerCase('ru');

  return rows.filter((task) => {
    if (status !== 'all' && task.status_view !== status) return false;
    if (mine) {
      if (task.responsible_user_id !== currentUserId) return false;
    } else if (responsible !== 'all' && task.responsible_user_id !== responsible) {
      return false;
    }
    if (query !== '') {
      const haystack = [task.title, task.counterparty_name ?? '']
        .join(' ')
        .toLocaleLowerCase('ru');
      if (!haystack.includes(query)) return false;
    }
    return inPeriod(agendaDate(task), dateFrom, dateTo);
  });
}

/** Открытые задачи пользователя: блок «Задачи» на «Главной». */
export function listOpenTasksForUser(userId, now = Date.now()) {
  if (!userId) return [];
  return getDb()
    .prepare(`${TASK_SELECT} WHERE t.responsible_user_id = ? AND t.status = 'open'`)
    .all(userId)
    .map((row) => toTaskResponse(row, now))
    .sort((left, right) => Date.parse(left.due_at) - Date.parse(right.due_at));
}

/** Плановые и завершённые взаимодействия для раздела «Задачи». */
function listAgendaInteractions(filters, currentUserId, now) {
  const page = listAllInteractions(
    {
      status: 'all',
      responsible: filters.responsible ?? 'all',
      mine: filters.mine === true,
      ownerType: 'all',
      search: filters.search ?? '',
      page: 1,
      pageSize: 200,
    },
    { currentUserId },
  );

  return page.items
    .map((item) => {
      const view = interactionViewStatus(item);
      const dueAt = item.planned_at ?? item.occurred_at;
      return {
        id: item.id,
        kind: 'interaction',
        title: item.title,
        description: item.plan_comment ?? null,
        due_at: dueAt,
        status: item.status,
        status_view: view,
        column: kanbanColumn(
          dueAt,
          view === 'done' || view === 'cancelled' ? 'done' : 'open',
          now,
        ),
        responsible_user_id: item.responsible_user_id,
        responsible_full_name: item.responsible_full_name,
        completed_at: item.completed_at ?? null,
        interaction_id: item.id,
        client_id: item.client_id ?? null,
        supplier_id: item.supplier_id ?? null,
        counterparty_type: item.client_id ? 'client' : 'supplier',
        counterparty_id: item.client_id ?? item.supplier_id ?? null,
        counterparty_name: item.client_name ?? item.supplier_name ?? '',
        created_at: item.created_at,
        updated_at: item.updated_at,
      };
    })
    .filter((item) => {
      const status = filters.status ?? 'all';
      if (status === 'all') return true;
      // «В работе» в разделе — задачи в работе и взаимодействия без результата.
      if (status === 'open') {
        return item.status_view === 'planned' || item.status_view === 'in_progress';
      }
      return item.status_view === status;
    });
}

/** Общий набор раздела: задачи, взаимодействия и записи Service Desk. */
function collectAgenda(filters, currentUserId, now) {
  // Отбор по типу элемента: «Все», только задачи или только взаимодействия.
  const kind = filters.kind ?? 'all';
  const tasks =
    kind === 'interaction'
      ? []
      : listTasks(filters, { currentUserId, now }).map((task) => ({ ...task, kind: 'task' }));
  const interactions = kind === 'task' ? [] : listAgendaInteractions(filters, currentUserId, now);
  // Записи Service Desk показываются в общем списке раздела.
  const serviceDesk = kind === 'all' ? listServiceDeskAgenda(currentUserId, now) : [];
  const from = filters.dateFrom ?? '';
  const to = filters.dateTo ?? '';

  return [...tasks, ...interactions, ...serviceDesk]
    .filter((item) => inPeriod(agendaDate(item), from, to))
    .sort((left, right) => {
      const leftDone =
        left.status_view === 'done' || left.status_view === 'cancelled' ? 1 : 0;
      const rightDone =
        right.status_view === 'done' || right.status_view === 'cancelled' ? 1 : 0;
      if (leftDone !== rightDone) return leftDone - rightDone;
      // Активные — по ближайшему сроку, завершённые — по дате выполнения (свежие выше).
      const leftTime = Date.parse(agendaDate(left) ?? '') || 0;
      const rightTime = Date.parse(agendaDate(right) ?? '') || 0;
      return leftDone === 1 ? rightTime - leftTime : leftTime - rightTime;
    });
}

/** Записи Service Desk для раздела: заявки и подзадачи пользователя. */
function listServiceDeskAgenda(currentUserId, now) {
  return listMyServiceDeskRaw(currentUserId).map((item) => {
    const dueAt = item.planned_due_at ?? item.created_at;
    const due = Date.parse(dueAt ?? '');
    return {
      id: item.id,
      kind: 'service-desk',
      title: `${item.number_label} · ${item.title}`,
      description: item.status_title,
      due_at: dueAt,
      status_view: Number.isFinite(due) && due <= now ? 'overdue' : 'open',
      column: kanbanColumn(dueAt, 'open', now),
      responsible_user_id: item.responsible_user_id,
      responsible_full_name: item.responsible_full_name,
      completed_at: null,
      interaction_id: null,
      client_id: null,
      supplier_id: null,
      committee_id: null,
      counterparty_type: null,
      counterparty_id: null,
      counterparty_name: null,
      deal_id: null,
      deal_title: null,
      /** Карточка Service Desk открывается по номеру заявки. */
      ticket_id: item.ticket_id,
      is_subtask: item.type === 'subtask',
      number_label: item.number_label,
      created_at: item.created_at,
      updated_at: item.updated_at,
    };
  });
}

/** Число элементов по колонкам канбана. */
function columnCounts(items) {
  const counts = { today: 0, tomorrow: 0, week: 0, later: 0, done: 0 };
  for (const item of items) {
    if (item.column in counts) counts[item.column] += 1;
  }
  return counts;
}

/** Список раздела: серверная пагинация и числа по колонкам. */
export function listAgenda(
  filters = {},
  { currentUserId = getCurrentUserId(), now = Date.now() } = {},
) {
  const items = collectAgenda(filters, currentUserId, now);
  const page = paginate(items, filters.page, filters.pageSize ?? AGENDA_PAGE_SIZE);
  return { ...page, counts: columnCounts(items) };
}

/** Канбан раздела: все элементы колонок без пагинации. */
export function listAgendaKanban(
  filters = {},
  { currentUserId = getCurrentUserId(), now = Date.now() } = {},
) {
  const items = collectAgenda(filters, currentUserId, now);
  return { items, counts: columnCounts(items), total: items.length };
}

/**
 * Порция карточек одной колонки канбана: поиск и фильтры применяются ко всем
 * элементам, «Завершено» отдаёт все выполненные без ограничения по периоду.
 */
export function listAgendaColumn(
  filters = {},
  { column, offset = 0, limit = AGENDA_PAGE_SIZE } = {},
  { currentUserId = getCurrentUserId(), now = Date.now() } = {},
) {
  const items = collectAgenda(filters, currentUserId, now);
  const inColumn = items.filter((item) => item.column === column);

  const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : AGENDA_PAGE_SIZE;
  const safeOffset = Number.isInteger(offset) && offset > 0 ? offset : 0;
  return {
    items: inColumn.slice(safeOffset, safeOffset + safeLimit),
    total: inColumn.length,
    offset: safeOffset,
    limit: safeLimit,
    hasMore: safeOffset + safeLimit < inColumn.length,
    counts: columnCounts(items),
  };
}

/**
 * Закрытие задач комитета: после голосования участника его задача выполнена,
 * после принятого итога закрываются все задачи этого комитета.
 *
 * @returns {string[]} идентификаторы закрытых задач
 */
export function closeCommitteeTasks(committeeId, responsibleUserId = null) {
  if (!committeeId) return [];
  const db = getDb();
  const where = responsibleUserId
    ? "committee_id = ? AND responsible_user_id = ? AND status = 'open'"
    : "committee_id = ? AND status = 'open'";
  const params = responsibleUserId ? [committeeId, responsibleUserId] : [committeeId];
  // Список нужен вызывающей стороне: уведомления о сроке задач снимаются.
  const ids = db
    .prepare(`SELECT id FROM tasks WHERE ${where}`)
    .all(...params)
    .map((row) => row.id);
  if (ids.length === 0) return [];

  const now = new Date().toISOString();
  const placeholders = ids.map(() => '?').join(', ');
  const ownTransaction = beginTaskTransaction(db);
  try {
    db.prepare(
      `UPDATE tasks SET status = 'done', completed_at = ?, updated_at = ? WHERE id IN (${placeholders})`,
    ).run(now, now, ...ids);
    // Автоматическое закрытие тоже попадает в журнал задачи.
    for (const taskId of ids) {
      insertTaskHistory(
        db,
        { taskId, userId: null, action: 'done', description: 'Задача закрыта автоматически' },
        now,
      );
    }
    commitTaskTransaction(db, ownTransaction);
  } catch (error) {
    rollbackTaskTransaction(db, ownTransaction);
    throw error;
  }
  return ids;
}

/**
 * Открытые задачи получателя, по которым пора создать уведомления: за час до
 * срока (у задачи комитета — за 5 минут) и при наступлении срока. Повтор
 * исключает ключ источника уведомления.
 */
export function dueTaskNotifications(userId, now = Date.now()) {
  if (!userId) return [];
  const rows = getDb()
    .prepare(`${TASK_SELECT} WHERE t.responsible_user_id = ? AND t.status = 'open'`)
    .all(userId);

  const result = [];
  for (const row of rows) {
    const due = Date.parse(row.due_at);
    if (!Number.isFinite(due)) continue;
    // У задачи комитета короткий срок: предупреждение — за 5 минут до конца.
    const soonMs = row.committee_id ? COMMITTEE_TASK_SOON_MS : TASK_SOON_MS;
    if (due <= now) result.push({ task: toTaskResponse(row, now), kind: 'overdue' });
    else if (due - now <= soonMs) result.push({ task: toTaskResponse(row, now), kind: 'soon' });
  }
  return result;
}
