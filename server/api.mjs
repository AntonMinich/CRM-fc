/**
 * HTTP-обработчики API приложения.
 *
 * Контракт (раздел 11 ТЗ на клиентов и раздел 9 ТЗ на редактирование):
 *   GET   /api/health
 *   POST  /api/auth/login — вход (логин и пароль), сессия в httpOnly-cookie
 *   POST  /api/auth/logout — выход, сессия удаляется
 *   GET   /api/auth/me — текущий пользователь (ФИО, логин)
 *   GET   /api/users?selectableAsResponsible=true
 *   GET   /api/clients?search=...&page=1&pageSize=50
 *   POST  /api/clients
 *   GET   /api/clients/phone-check?phone=...&excludeId=...
 *   GET   /api/clients/{id}
 *   PATCH /api/clients/{id}
 *   GET   /api/suppliers?search=...&page=1&pageSize=50
 *   POST  /api/suppliers
 *   GET   /api/suppliers/unp-check?unp=...&excludeId=...
 *   GET   /api/suppliers/phone-check?phone=...&excludeId=...
 *   GET   /api/suppliers/{id}
 *   PATCH /api/suppliers/{id}
 *   GET   /api/suppliers/{id}/contacts
 *   POST  /api/suppliers/{id}/contacts
 *   PATCH /api/supplier-contacts/{id}
 *   GET   /api/clients/{id}/interactions?status=all|planned|overdue|done
 *   GET   /api/suppliers/{id}/interactions?status=...
 *   POST  /api/interactions
 *   GET   /api/interactions/{id}
 *   PATCH /api/interactions/{id}
 *   POST  /api/interactions/{id}/reschedule
 *   POST  /api/interactions/{id}/result
 *   POST  /api/interactions/{id}/cancel
 *   GET   /api/interactions/reminders
 *   POST  /api/interactions/{id}/reminder
 *   GET   /api/notifications?filter=all|unread&limit=20&offset=0
 *   GET   /api/notifications/unread-count
 *   POST  /api/notifications/{id}/read
 *   POST  /api/notifications/read-all
 *   GET   /api/tasks?search=&status=&responsible=&mine=&page=&pageSize=
 *   POST  /api/tasks
 *   GET   /api/tasks/{id}
 *   PATCH /api/tasks/{id}
 *   POST  /api/tasks/{id}/close
 *   GET   /api/agenda?view=list|kanban&column=&offset=&limit=&kind=all|task|interaction&dateFrom=&dateTo=
 *   GET   /api/deals?crmType=auto|other&search=&dateFrom=&dateTo=
 *   POST  /api/deals
 *   GET   /api/deals/{id}
 *   PATCH /api/deals/{id}
 *   GET   /api/deals/{id}/history?limit=50&offset=0
 *   GET   /api/deals/{id}/schedules — сформированные графики лизинга
 *   POST  /api/deals/{id}/schedules — сформировать график
 *   PATCH /api/deals/{id}/schedules/{scheduleId} — сделать график действующим
 *   GET   /api/deals/{id}/schedules/{scheduleId}.pdf[?download=1] — PDF графика
 *   GET   /api/dictionaries
 *   GET   /api/dictionaries/{code}/values?includeInactive=true
 *   POST  /api/dictionaries/{code}/values
 *   PATCH /api/dictionaries/{code}/values/{id}
 *   DELETE /api/dictionaries/{code}/values/{id}
 *
 * Значения `id`, `created_at`, `updated_at` задаёт сервер; клиент их не передаёт.
 * Внутренние ошибки базы наружу не выводятся.
 */

import { getDb } from './db.mjs';
import {
  authenticate,
  createSession,
  deleteSession,
  findSessionUser,
} from './authRepository.mjs';
import {
  createClient,
  findClientByPhone,
  findCreationRequest,
  findUpdateRequest,
  getClientById,
  isResponsibleSelectable,
  listAllClients,
  listUsers,
  updateClient,
  getUserById,
} from './repository.mjs';
import {
  homeCommittees,
  homeInteractions,
  homeStaleDeals,
  homeTasks,
} from './homeRepository.mjs';
import { clientFullName, filterClients, paginate, parseQuery } from './search.mjs';
import {
  createSupplier,
  findCreationRequest as findSupplierCreationRequest,
  findSupplierByUnp,
  findSuppliersByPhone,
  findUpdateRequest as findSupplierUpdateRequest,
  getSupplierById,
  listAllSuppliers,
  updateSupplier,
} from './suppliersRepository.mjs';
import { filterSuppliers, parseSupplierQuery } from './suppliersSearch.mjs';
import { validateSupplierPayload } from './suppliersValidation.mjs';
import {
  RESULT_DUE_SOON_MS,
  cancelInteraction,
  completeInteraction,
  completeWithoutPlan,
  createPlannedInteraction,
  dismissReminder,
  getCurrentUserId,
  getInteractionById,
  listAllInteractions,
  listDueReminders,
  listInteractions,
  listPlannedForResultDue,
  listReschedules,
  markReminderShown,
  rescheduleInteraction,
  updatePlan,
  updateResult,
} from './interactionsRepository.mjs';
import {
  validateCancelPayload,
  validatePlanPayload,
  validateReschedulePayload,
  validateResultPayload,
} from './interactionsValidation.mjs';
import {
  createSupplierContact,
  listSupplierContacts,
  updateSupplierContact,
} from './supplierContactsRepository.mjs';
import { validateContactPayload } from './supplierContactsValidation.mjs';
import {
  countUnreadNotifications,
  createNotification,
  deleteNotificationsBySourcePrefix,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  markNotificationsReadBySourcePrefix,
} from './notificationsRepository.mjs';
import {
  AGENDA_PAGE_SIZE,
  cancelTask,
  closeTask,
  createTask,
  dueTaskNotifications,
  getTaskById,
  listAgenda,
  listAgendaColumn,
  listAgendaKanban,
  listTaskHistory,
  listTasks,
  TASKS_SUPERVISOR_USER_ID,
  updateTask,
} from './tasksRepository.mjs';
import {
  convertBacklogCard,
  createBacklogCard,
  createSticker,
  deleteBacklogCard,
  deleteSticker,
  listBacklog,
  listStickers,
  updateBacklogCard,
  updateSticker,
} from './notesRepository.mjs';
import {
  validateBacklogPayload,
  validateConvertPayload,
  validateStickerPatch,
} from './notesValidation.mjs';
import { validateClientPayload } from './validation.mjs';
import {
  createDeal,
  getDealById,
  listDeals,
  updateDeal,
} from './dealsRepository.mjs';
import { listDealHistory } from './dealHistoryRepository.mjs';
import {
  createDealSchedule,
  getDealScheduleById,
  listDealSchedules,
  setActiveDealSchedule,
} from './dealSchedulesRepository.mjs';
import {
  dealScheduleAvailable,
  validateDealPayload,
  validateDealUpdatePayload,
} from './dealsValidation.mjs';
import { buildDealSchedule, dealScheduleFileName, dealScheduleParams } from './dealSchedule.mjs';
import { validateDealScheduleFields } from './dealScheduleValidation.mjs';
import { validateVehicleName } from './leaseItemValidation.mjs';
import { renderDealSchedulePdf } from './dealSchedulePdf.mjs';
import { renderDealContractPdf } from './dealContractPdf.mjs';
import {
  DEAL_DOCUMENT_LEASE_CONTRACT,
  DEAL_DOCUMENT_LEASE_CONTRACT_NAME,
  countDealDocuments,
  createDealDocument,
  dealDocumentFileName,
  getDealDocumentById,
  getDealDocumentContent,
  listDealDocuments,
} from './dealDocumentsRepository.mjs';
import {
  createDictionaryValue,
  deactivateDictionaryValue,
  dictionaryValueBelongsTo,
  getDictionaryByCode,
  listDictionaries,
  listDictionaryValues,
  renameDictionaryValue,
} from './dictionariesRepository.mjs';
import { validateDictionaryValue } from './dictionariesValidation.mjs';
import {
  createVehicleMark,
  createVehicleModel,
  deleteVehicleMark,
  deleteVehicleModel,
  getVehicleMark,
  getVehicleModel,
  listVehicleMarks,
  listVehicleModels,
  renameVehicleMark,
  renameVehicleModel,
  vehicleMarkNameTaken,
  vehicleMarkUsedByDeals,
  vehicleModelNameTaken,
  vehicleModelUsedByDeals,
} from './leaseItemsRepository.mjs';
import {
  activeDealSchedule,
  castCommitteeVote,
  committeeAccess,
  committeeChatUnread,
  createCommitteeForDeal,
  createCommitteeMember,
  createCommitteeMessage,
  createCommitteeSubstitution,
  COMMITTEE_STATUS_APPROVED,
  COMMITTEE_STATUS_CONDITIONS,
  dealCommitteeOnReview,
  dealCommitteePending,
  dealIdsAwaitingRestart,
  lastDealCommitteeStatus,
  deleteCommitteeMember,
  deleteCommitteeSubstitution,
  findCommitteeMemberByUser,
  findOverlappingSubstitution,
  getCommitteeById,
  getCommitteeMemberById,
  getCommitteeSubstitutionById,
  listCommitteeMemberLog,
  listCommittees,
  listCommitteeMembers,
  listCommitteeSubstitutions,
  listCommitteeUnreadMessageIds,
  listDealCommittees,
  markCommitteeMessagesRead,
  updateCommitteeMember,
  updateCommitteeSubstitution,
  COMMITTEE_CHAT_GENERAL,
  COMMITTEE_CHAT_MEMBERS,
  COMMITTEE_CHATS,
} from './committeesRepository.mjs';
import {
  validateCommitteeMemberPayload,
  validateCommitteeMessagePayload,
  validateCommitteeSubstitutionPayload,
  validateCommitteeVotePayload,
} from './committeesValidation.mjs';
import { DEAL_DOCS_STAGE_TITLE, DEAL_CRM_COLUMNS, dealCommitteeApprovalRequired, dealCommitteeStage, dealLeaseItemFilled, dealLossStatus, dealStatusByTitle } from './dealsColumns.mjs';
import {
  SD_OTHER_TEMPLATE,
  addRequestFiles,
  addRequestObservers,
  createDirection,
  createProject,
  createRequest,
  createRequestMessage,
  createRequestType,
  createTemplate,
  countNewRequests,
  deleteDirection,
  deleteRequestType,
  deleteTemplate,
  getDirection,
  getProject,
  getRequestType,
  getTemplate,
  getRequest,
  getRequestFile,
  listDirections,
  listFilterStatuses,
  listProjectRequests,
  listProjects,
  listRequestTypes,
  listRequestMessages,
  listRequests,
  listTemplates,
  listTemplatesForForm,
  removeRequestObserver,
  reorderDirections,
  reorderRequestTypes,
  reorderTemplates,
  projectTitleTaken,
  requestTypeTitleTaken,
  setRequestAssignee,
  setRequestProject,
  setRequestTicketType,
  templateTitleTaken,
  directionTitleTaken,
  directionRequestsCount,
  updateDirection,
  updateRequestType,
  updateTemplate,
} from './serviceDeskRepository.mjs';
import {
  calendarYearSeeded,
  createCalendarExceptions,
  dateRange,
  deleteCalendarException,
  getCalendarSettings,
  listCalendarExceptions,
  updateCalendarException,
  updateCalendarSettings,
} from './serviceDeskCalendar.mjs';
import {
  applyRequestSla,
  changeRequestStatus,
  createStatus,
  deleteStatus,
  getStatus,
  getTypeSla,
  listStatuses,
  reorderStatuses,
  requestStatusView,
  statusTitleTaken,
  syncRequestStatusWithType,
  updateStatus,
  updateTypeSla,
} from './serviceDeskStatuses.mjs';
import { canManageDictionaries, canManageProjects, canViewTicket, isServiceDeskManager } from './serviceDeskAccess.mjs';
import {
  normalizeFiles,
  validateCalendarExceptionPatch,
  validateCalendarExceptionPayload,
  validateCalendarSettingsPayload,
  validateDirectionPayload,
  validateProjectPayload,
  validateRequestPayload,
  validateRequestTypePayload,
  validateStatusPayload,
  validateTemplatePayload,
  validateTypeSlaPayload,
} from './serviceDeskValidation.mjs';

/** Ограничение размера тела запроса. */
const MAX_BODY_BYTES = 64 * 1024;

/** Ограничение для запросов с вложениями: файлы передаются в base64. */
const MAX_ATTACHMENT_BODY_BYTES = 32 * 1024 * 1024;

/** Путь карточки клиента: /api/clients/{id}. */
const CLIENT_ITEM_PATTERN = /^\/api\/clients\/([^/]+)$/;

/** Путь карточки поставщика: /api/suppliers/{id}. */
const SUPPLIER_ITEM_PATTERN = /^\/api\/suppliers\/([^/]+)$/;

/** Путь контактов поставщика: /api/suppliers/{id}/contacts. */
const SUPPLIER_CONTACTS_PATTERN = /^\/api\/suppliers\/([^/]+)\/contacts$/;

/** Путь карточки контакта: /api/supplier-contacts/{id}. */
const SUPPLIER_CONTACT_ITEM_PATTERN = /^\/api\/supplier-contacts\/([^/]+)$/;

/** Взаимодействия владельца: /api/clients/{id}/interactions или поставщика. */
const CLIENT_INTERACTIONS_PATTERN = /^\/api\/clients\/([^/]+)\/interactions$/;
const SUPPLIER_INTERACTIONS_PATTERN = /^\/api\/suppliers\/([^/]+)\/interactions$/;

/** Запись взаимодействия: /api/interactions/{id}. */
const INTERACTION_ITEM_PATTERN = /^\/api\/interactions\/([^/]+)$/;

/** Действие над взаимодействием: перенос, результат, отмена, напоминание. */
const INTERACTION_ACTION_PATTERN = /^\/api\/interactions\/([^/]+)\/(reschedule|result|cancel|reminder)$/;

/** Отметка уведомления прочитанным: /api/notifications/{id}/read. */
const NOTIFICATION_READ_PATTERN = /^\/api\/notifications\/([^/]+)\/read$/;

/** Задачи: /api/tasks/{id}, /api/tasks/{id}/close и /api/tasks/{id}/cancel. */
const TASK_ITEM_PATTERN = /^\/api\/tasks\/([^/]+)$/;
const TASK_CLOSE_PATTERN = /^\/api\/tasks\/([^/]+)\/close$/;
const TASK_CANCEL_PATTERN = /^\/api\/tasks\/([^/]+)\/cancel$/;
const TASK_HISTORY_PATTERN = /^\/api\/tasks\/([^/]+)\/history$/;

/** «Мои заметки»: стикеры и карточки бэклога текущего пользователя. */
const STICKER_ITEM_PATTERN = /^\/api\/notes\/stickers\/([^/]+)$/;
const BACKLOG_ITEM_PATTERN = /^\/api\/notes\/backlog\/([^/]+)$/;
const BACKLOG_CONVERT_PATTERN = /^\/api\/notes\/backlog\/([^/]+)\/convert$/;

/** Сделка: /api/deals/{id}. */
const DEAL_ITEM_PATTERN = /^\/api\/deals\/([^/]+)$/;

/** История изменений сделки: /api/deals/{id}/history. */
const DEAL_HISTORY_PATTERN = /^\/api\/deals\/([^/]+)\/history$/;

/** Вкладка «Комитет» карточки сделки: /api/deals/{id}/committees. */
const DEAL_COMMITTEES_PATTERN = /^\/api\/deals\/([^/]+)\/committees$/;

/** Графики лизинга сделки: список и формирование. */
const DEAL_SCHEDULES_PATTERN = /^\/api\/deals\/([^/]+)\/schedules$/;

/** PDF сформированного графика: /api/deals/{id}/schedules/{scheduleId}.pdf. */
const DEAL_SCHEDULE_PDF_PATTERN = /^\/api\/deals\/([^/]+)\/schedules\/([^/]+)\.pdf$/;

/** Снимок графика: /api/deals/{id}/schedules/{scheduleId} — смена действующего. */
const DEAL_SCHEDULE_ITEM_PATTERN = /^\/api\/deals\/([^/]+)\/schedules\/([^/]+)$/;

/** Документы сделки: список и скачивание PDF. */
const DEAL_DOCUMENTS_PATTERN = /^\/api\/deals\/([^/]+)\/documents$/;
const DEAL_DOCUMENT_PDF_PATTERN = /^\/api\/deals\/([^/]+)\/documents\/([^/]+)\.pdf$/;

/** Справочники: значения справочника и отдельное значение. */
const DICTIONARY_VALUES_PATTERN = /^\/api\/dictionaries\/([^/]+)\/values$/;
const DICTIONARY_VALUE_ITEM_PATTERN = /^\/api\/dictionaries\/([^/]+)\/values\/([^/]+)$/;

/** Справочник марок и моделей предмета лизинга. */
const VEHICLE_MARKS_PATTERN = /^\/api\/vehicle-marks$/;
const VEHICLE_MARK_ITEM_PATTERN = /^\/api\/vehicle-marks\/([^/]+)$/;
const VEHICLE_MARK_MODELS_PATTERN = /^\/api\/vehicle-marks\/([^/]+)\/models$/;
const VEHICLE_MODEL_ITEM_PATTERN = /^\/api\/vehicle-models\/([^/]+)$/;

/** Участники комитета в «Справочнике»: список и отдельная запись. */
const COMMITTEE_MEMBERS_PATTERN = /^\/api\/committee\/members$/;
const COMMITTEE_MEMBER_ITEM_PATTERN = /^\/api\/committee\/members\/([^/]+)$/;

/** Замены участников комитета и журнал справочника. */
const COMMITTEE_SUBSTITUTIONS_PATTERN = /^\/api\/committee\/substitutions$/;
const COMMITTEE_SUBSTITUTION_ITEM_PATTERN = /^\/api\/committee\/substitutions\/([^/]+)$/;
const COMMITTEE_LOG_PATTERN = /^\/api\/committee\/log$/;

/** Комитеты: карточка, голос и сообщения чатов. */
const COMMITTEE_ITEM_PATTERN = /^\/api\/committees\/([^/]+)$/;
const COMMITTEE_VOTE_PATTERN = /^\/api\/committees\/([^/]+)\/vote$/;
const COMMITTEE_MESSAGES_PATTERN = /^\/api\/committees\/([^/]+)\/messages$/;
const COMMITTEE_MESSAGES_READ_PATTERN = /^\/api\/committees\/([^/]+)\/messages\/read$/;

/** Service Desk: направления, шаблоны, заявки и вложения. */
const SD_DIRECTIONS_PATTERN = /^\/api\/service-desk\/directions$/;
const SD_DIRECTION_ORDER_PATTERN = /^\/api\/service-desk\/directions\/order$/;
const SD_DIRECTION_TEMPLATES_PATTERN = /^\/api\/service-desk\/directions\/([^/]+)\/templates$/;
const SD_TEMPLATE_ORDER_PATTERN = /^\/api\/service-desk\/directions\/([^/]+)\/templates\/order$/;
const SD_DIRECTION_ITEM_PATTERN = /^\/api\/service-desk\/directions\/([^/]+)$/;
const SD_TEMPLATE_ITEM_PATTERN = /^\/api\/service-desk\/templates\/([^/]+)$/;
const SD_REQUEST_TYPES_PATTERN = /^\/api\/service-desk\/request-types$/;
const SD_REQUEST_TYPE_ORDER_PATTERN = /^\/api\/service-desk\/request-types\/order$/;
const SD_REQUEST_TYPE_ITEM_PATTERN = /^\/api\/service-desk\/request-types\/([^/]+)$/;
const SD_REQUEST_TYPE_SLA_PATTERN = /^\/api\/service-desk\/request-types\/([^/]+)\/sla$/;
const SD_TYPE_STATUSES_PATTERN = /^\/api\/service-desk\/request-types\/([^/]+)\/statuses$/;
const SD_TYPE_STATUSES_ORDER_PATTERN = /^\/api\/service-desk\/request-types\/([^/]+)\/statuses\/order$/;
const SD_STATUS_ITEM_PATTERN = /^\/api\/service-desk\/statuses\/([^/]+)$/;
const SD_STATUSES_PATTERN = /^\/api\/service-desk\/statuses$/;
const SD_CALENDAR_PATTERN = /^\/api\/service-desk\/calendar$/;
const SD_CALENDAR_EXCEPTIONS_PATTERN = /^\/api\/service-desk\/calendar\/exceptions$/;
const SD_CALENDAR_EXCEPTION_ITEM_PATTERN = /^\/api\/service-desk\/calendar\/exceptions\/([^/]+)$/;
const SD_REQUESTS_PATTERN = /^\/api\/service-desk\/requests$/;
const SD_REQUESTS_NEW_COUNT_PATTERN = /^\/api\/service-desk\/requests\/new-count$/;
const SD_REQUEST_ITEM_PATTERN = /^\/api\/service-desk\/requests\/([^/]+)$/;
const SD_REQUEST_FILES_PATTERN = /^\/api\/service-desk\/requests\/([^/]+)\/files$/;
const SD_REQUEST_OBSERVERS_PATTERN = /^\/api\/service-desk\/requests\/([^/]+)\/observers$/;
const SD_REQUEST_OBSERVER_ITEM_PATTERN = /^\/api\/service-desk\/requests\/([^/]+)\/observers\/([^/]+)$/;
const SD_REQUEST_MESSAGES_PATTERN = /^\/api\/service-desk\/requests\/([^/]+)\/messages$/;
const SD_REQUEST_FILE_PATTERN = /^\/api\/service-desk\/files\/([^/]+)$/;
const SD_PROJECTS_PATTERN = /^\/api\/service-desk\/projects$/;
const SD_PROJECT_ITEM_PATTERN = /^\/api\/service-desk\/projects\/([^/]+)$/;


/** Ошибка с HTTP-статусом, ошибками полей и дополнительными данными ответа. */
export class HttpError extends Error {
  constructor(status, message, fieldErrors = null, extra = null) {
    super(message);
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.extra = extra;
  }
}

/**
 * Дубль телефона: 409 с кодом `duplicate_phone` и данными найденного клиента.
 * Возвращаются только идентификатор и части ФИО — остальные поля не раскрываются.
 */
function duplicatePhoneError(duplicate) {
  return new HttpError(409, 'Клиент с таким номером уже создан', null, {
    code: 'duplicate_phone',
    client: {
      id: duplicate.id,
      last_name: duplicate.last_name ?? null,
      first_name: duplicate.first_name,
      middle_name: duplicate.middle_name ?? null,
    },
  });
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

/** Отправка PDF: файл открывается в браузере или скачивается по требованию. */
function sendPdf(res, buffer, fileName, download = false) {
  res.writeHead(200, {
    'Content-Type': 'application/pdf',
    'Content-Length': buffer.length,
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    'Cache-Control': 'no-store',
  });
  res.end(buffer);
}

function sendError(res, error) {
  if (error instanceof HttpError) {
    const payload = { error: { message: error.message, ...(error.extra ?? {}) } };
    if (error.fieldErrors) {
      payload.error.code = 'VALIDATION';
      payload.error.fieldErrors = error.fieldErrors;
    }
    sendJson(res, error.status, payload);
    return;
  }
  // Технические детали остаются на сервере.
  console.error('[api] внутренняя ошибка:', error);
  sendJson(res, 500, { error: { message: 'Внутренняя ошибка сервера' } });
}

async function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      throw new HttpError(413, 'Слишком большой запрос');
    }
    chunks.push(chunk);
  }
  if (size === 0) return {};
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not an object');
    }
    return parsed;
  } catch {
    throw new HttpError(400, 'Некорректный JSON в запросе');
  }
}

/** Имя сессионной cookie: токен сессии, доступен только серверу (HttpOnly). */
const SESSION_COOKIE = 'fincode_session';

/** Время жизни сессии: 30 суток. */
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

/** Токен сессии из заголовка Cookie или null. */
function readSessionToken(req) {
  const header = req.headers.cookie ?? '';
  for (const part of header.split(';')) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    if (trimmed.slice(0, eq) === SESSION_COOKIE) {
      return decodeURIComponent(trimmed.slice(eq + 1));
    }
  }
  return null;
}

/** Set-Cookie сессии; пустой токен и нулевой возраст удаляют cookie. */
function sessionCookie(token, maxAgeSeconds) {
  return `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

/** Вход: логин и пароль. Ошибка одна — что именно неверно, не раскрывается. */
async function handleLogin(req, res) {
  const body = await readJsonBody(req);
  const user = authenticate(
    typeof body.login === 'string' ? body.login : '',
    typeof body.password === 'string' ? body.password : '',
  );
  if (!user) {
    throw new HttpError(401, 'Неверный логин или пароль');
  }
  const token = createSession(user.id);
  sendJson(res, 200, user, { 'Set-Cookie': sessionCookie(token, SESSION_MAX_AGE_SECONDS) });
}

/** Выход: сессия удаляется, cookie очищается. */
function handleLogout(req, res) {
  deleteSession(readSessionToken(req));
  sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
}

/** Текущий пользователь для интерфейса (ФИО и логин). */
function handleCurrentUser(req, res) {
  const user = findSessionUser(readSessionToken(req));
  if (!user) throw new HttpError(401, 'Требуется авторизация');
  sendJson(res, 200, user);
}

function handleListUsers(url, res) {
  // Ответственным может быть любой пользователь справочника: жёсткого списка нет.
  sendJson(res, 200, { items: listUsers({ onlySelectable: false }) });
}

/** Строка из значения тела запроса. */
function serviceDeskText(value) {
  return typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value);
}

/** Изменение справочников Service Desk: только администратор. */
function assertServiceDeskSettings(actorUserId) {
  if (!canManageDictionaries(actorUserId)) {
    throw new HttpError(403, 'Нет доступа к настройкам Service Desk');
  }
}

/** Направления: форма получает активные, настройки — все вместе с шаблонами. */
function handleListServiceDeskDirections(url, res, actorUserId) {
  const settings = url.searchParams.get('settings') === '1';
  if (settings) assertServiceDeskSettings(actorUserId);
  const items = listDirections({ includeInactive: settings }).map((direction) => ({
    ...direction,
    templates: settings
      ? [...listTemplates(direction.id, { includeInactive: true }), SD_OTHER_TEMPLATE]
      : listTemplatesForForm(direction.id),
  }));
  sendJson(res, 200, { items });
}

/** Создание направления. */
async function handleCreateServiceDeskDirection(req, res, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const body = await readJsonBody(req);
  const validation = validateDirectionPayload(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const data = validation.data;
  if (directionTitleTaken(data.title)) {
    throw new HttpError(422, 'Проверьте заполнение полей', { title: 'Такое название уже есть' });
  }
  sendJson(
    res,
    201,
    createDirection(
      { title: data.title, description: data.description ?? '', icon: data.icon ?? 'info' },
      actorUserId,
    ),
  );
}

/** Правка направления: деактивация с заявками запрещена. */
async function handleUpdateServiceDeskDirection(req, res, id, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  if (!getDirection(id)) throw new HttpError(404, 'Направление не найдено');
  const body = await readJsonBody(req);
  const validation = validateDirectionPayload(body, { partial: true });
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const data = validation.data;
  if (data.title && directionTitleTaken(data.title, id)) {
    throw new HttpError(422, 'Проверьте заполнение полей', { title: 'Такое название уже есть' });
  }
  const result = updateDirection(id, data, actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Направление не найдено');
  if (result.status === 'has_requests') {
    throw new HttpError(
      409,
      `Нельзя деактивировать направление: заявок — ${result.requests}`,
      { is_active: `Заявок по направлению: ${result.requests}` },
    );
  }
  sendJson(res, 200, result.direction);
}

/** Новый порядок направлений: перетаскивание строк. */
async function handleReorderServiceDeskDirections(req, res, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const body = await readJsonBody(req);
  const ids = Array.isArray(body.ids) ? body.ids.map((id) => serviceDeskText(id)) : [];
  if (ids.length === 0) {
    throw new HttpError(422, 'Проверьте заполнение полей', { ids: 'Передайте порядок направлений' });
  }
  sendJson(res, 200, { items: reorderDirections(ids, actorUserId) });
}

/** Удаление направления: заявки направления удалить не дают. */
function handleDeleteServiceDeskDirection(res, id, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const result = deleteDirection(id, actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Направление не найдено');
  if (result.status === 'has_requests') {
    throw new HttpError(409, `Нельзя удалить направление: заявок — ${result.requests}`);
  }
  sendJson(res, 200, { ok: true });
}

/** Добавление шаблона направления. */
async function handleCreateServiceDeskTemplate(req, res, directionId, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  if (!getDirection(directionId)) throw new HttpError(404, 'Направление не найдено');
  const body = await readJsonBody(req);
  const validation = validateTemplatePayload(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const title = validation.data.title;
  if (templateTitleTaken(directionId, title)) {
    throw new HttpError(422, 'Проверьте заполнение полей', {
      title: 'Такой шаблон в направлении уже есть',
    });
  }
  sendJson(
    res,
    201,
    createTemplate(
      directionId,
      { title, requestTypeId: validation.data.requestTypeId ?? null },
      actorUserId,
    ),
  );
}

/** Правка шаблона: название и активность. */
async function handleUpdateServiceDeskTemplate(req, res, id, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const current = getTemplate(id);
  if (!current) throw new HttpError(404, 'Шаблон не найден');
  const body = await readJsonBody(req);
  const validation = validateTemplatePayload(body, { partial: true });
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const data = validation.data;
  if (data.title && templateTitleTaken(current.direction_id, data.title, id)) {
    throw new HttpError(422, 'Проверьте заполнение полей', {
      title: 'Такой шаблон в направлении уже есть',
    });
  }
  const result = updateTemplate(id, data, actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Шаблон не найден');
  sendJson(res, 200, result.template);
}

/** Новый порядок шаблонов направления. */
async function handleReorderServiceDeskTemplates(req, res, directionId, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  if (!getDirection(directionId)) throw new HttpError(404, 'Направление не найдено');
  const body = await readJsonBody(req);
  const ids = Array.isArray(body.ids) ? body.ids.map((id) => serviceDeskText(id)) : [];
  if (ids.length === 0) {
    throw new HttpError(422, 'Проверьте заполнение полей', { ids: 'Передайте порядок шаблонов' });
  }
  sendJson(res, 200, { items: reorderTemplates(directionId, ids, actorUserId) });
}

/** Удаление шаблона направления. */
function handleDeleteServiceDeskTemplate(res, id, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const result = deleteTemplate(id, actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Шаблон не найден');
  sendJson(res, 200, { ok: true });
}

/** Типы запросов: форма получает активные, настройки — все со счётчиком шаблонов. */
function handleListServiceDeskRequestTypes(url, res, actorUserId) {
  const settings = url.searchParams.get('settings') === '1';
  if (settings) assertServiceDeskSettings(actorUserId);
  sendJson(res, 200, { items: listRequestTypes({ includeInactive: settings }) });
}

/** Создание типа запроса. */
async function handleCreateServiceDeskRequestType(req, res, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const body = await readJsonBody(req);
  const validation = validateRequestTypePayload(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const title = validation.data.title;
  if (requestTypeTitleTaken(title)) {
    throw new HttpError(422, 'Проверьте заполнение полей', { title: 'Такой тип уже есть' });
  }
  sendJson(res, 201, createRequestType({ title }, actorUserId));
}

/** Правка типа запроса: название и активность. */
async function handleUpdateServiceDeskRequestType(req, res, id, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  if (!getRequestType(id)) throw new HttpError(404, 'Тип запроса не найден');
  const body = await readJsonBody(req);
  const validation = validateRequestTypePayload(body, { partial: true });
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const data = validation.data;
  if (data.title && requestTypeTitleTaken(data.title, id)) {
    throw new HttpError(422, 'Проверьте заполнение полей', { title: 'Такой тип уже есть' });
  }
  const result = updateRequestType(id, data, actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Тип запроса не найден');
  sendJson(res, 200, result.requestType);
}

/** Новый порядок типов запросов: перетаскивание строк. */
async function handleReorderServiceDeskRequestTypes(req, res, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const body = await readJsonBody(req);
  const ids = Array.isArray(body.ids) ? body.ids.map((id) => serviceDeskText(id)) : [];
  if (ids.length === 0) {
    throw new HttpError(422, 'Проверьте заполнение полей', { ids: 'Передайте порядок типов' });
  }
  sendJson(res, 200, { items: reorderRequestTypes(ids, actorUserId) });
}

/** Удаление типа запроса: используемый в шаблонах тип удалить нельзя. */
function handleDeleteServiceDeskRequestType(res, id, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const result = deleteRequestType(id, actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Тип запроса не найден');
  if (result.status === 'in_use') {
    throw new HttpError(
      409,
      `Нельзя удалить тип запроса: используется в шаблонах — ${result.templates}`,
      { title: 'Нельзя удалить: используется в шаблонах. Можно деактивировать' },
    );
  }
  sendJson(res, 200, { ok: true });
}

/** Рабочий календарь: настройки рабочего времени и исключения года. */
function handleGetServiceDeskCalendar(url, res, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const year = Number.parseInt(url.searchParams.get('year') ?? '', 10) || new Date().getFullYear();
  const settings = getCalendarSettings();
  sendJson(res, 200, {
    settings: {
      workdays: settings.workdays.join(','),
      day_start: settings.dayStart,
      day_end: settings.dayEnd,
      timezone: settings.timezone,
    },
    year,
    seeded: calendarYearSeeded(year),
    items: listCalendarExceptions(year),
  });
}

/** Сохранение настроек рабочего времени. */
async function handleUpdateServiceDeskCalendar(req, res, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const body = await readJsonBody(req);
  const validation = validateCalendarSettingsPayload(body);
  if (!validation.ok) throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  sendJson(res, 200, updateCalendarSettings(validation.data, actorUserId));
}

/** Добавление исключений календаря (период — не больше 31 дня). */
async function handleCreateServiceDeskCalendarException(req, res, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const body = await readJsonBody(req);
  const validation = validateCalendarExceptionPayload(body);
  if (!validation.ok) throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  const dates = dateRange(validation.data.dateFrom, validation.data.dateTo);
  if (dates.length > 31) {
    throw new HttpError(422, 'Проверьте заполнение полей', { date_to: 'Не более 31 дня за раз' });
  }
  const result = createCalendarExceptions(
    { dates, kind: validation.data.kind, title: validation.data.title },
    actorUserId,
  );
  if (result.status === 'duplicate') {
    throw new HttpError(422, 'Проверьте заполнение полей', { date: 'На эту дату уже есть запись' });
  }
  sendJson(res, 201, { ok: true });
}

/** Правка исключения календаря. */
async function handleUpdateServiceDeskCalendarException(req, res, id, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const body = await readJsonBody(req);
  const validation = validateCalendarExceptionPatch(body);
  if (!validation.ok) throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  const result = updateCalendarException(id, validation.data, actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Запись не найдена');
  sendJson(res, 200, { ok: true });
}

/** Удаление исключения календаря. */
function handleDeleteServiceDeskCalendarException(res, id, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const result = deleteCalendarException(id, actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Запись не найдена');
  sendJson(res, 200, { ok: true });
}

/** Страница типа запроса: тип, его SLA и статусы. */
function handleGetServiceDeskRequestType(res, id, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const item = getRequestType(id);
  if (!item) throw new HttpError(404, 'Тип запроса не найден');
  sendJson(res, 200, {
    item,
    sla: getTypeSla(id),
    statuses: listStatuses(id, { includeInactive: true }),
  });
}

/** Сохранение SLA типа запроса. */
async function handleUpdateServiceDeskTypeSla(req, res, id, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const body = await readJsonBody(req);
  const validation = validateTypeSlaPayload(body);
  if (!validation.ok) throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  const result = updateTypeSla(id, validation.data, actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Тип запроса не найден');
  sendJson(res, 200, result.sla);
}

/** Создание статуса типа. */
async function handleCreateServiceDeskStatus(req, res, typeId, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  if (!getRequestType(typeId)) throw new HttpError(404, 'Тип запроса не найден');
  const body = await readJsonBody(req);
  const validation = validateStatusPayload(body);
  if (!validation.ok) throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  if (statusTitleTaken(typeId, validation.data.title)) {
    throw new HttpError(422, 'Проверьте заполнение полей', { title: 'Такой статус уже есть' });
  }
  sendJson(res, 201, createStatus(typeId, validation.data, actorUserId));
}

/** Правка статуса. */
async function handleUpdateServiceDeskStatus(req, res, id, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const current = getStatus(id);
  if (!current) throw new HttpError(404, 'Статус не найден');
  const body = await readJsonBody(req);
  const validation = validateStatusPayload(body, { partial: true });
  if (!validation.ok) throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  const data = validation.data;
  if (data.title && statusTitleTaken(current.request_type_id, data.title, id)) {
    throw new HttpError(422, 'Проверьте заполнение полей', { title: 'Такой статус уже есть' });
  }
  const result = updateStatus(id, data, actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Статус не найден');
  if (result.status === 'last_initial' || result.status === 'last_final') {
    throw new HttpError(409, 'Нельзя оставить тип без начального или завершающего статуса');
  }
  sendJson(res, 200, result.item);
}

/** Новый порядок статусов типа. */
async function handleReorderServiceDeskStatuses(req, res, typeId, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  if (!getRequestType(typeId)) throw new HttpError(404, 'Тип запроса не найден');
  const body = await readJsonBody(req);
  const ids = Array.isArray(body.ids) ? body.ids.map((id) => serviceDeskText(id)) : [];
  if (ids.length === 0) {
    throw new HttpError(422, 'Проверьте заполнение полей', { ids: 'Передайте порядок статусов' });
  }
  sendJson(res, 200, { items: reorderStatuses(typeId, ids, actorUserId) });
}

/** Удаление статуса. */
function handleDeleteServiceDeskStatus(res, id, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const result = deleteStatus(id, actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Статус не найден');
  if (result.status === 'in_use' || result.status === 'referenced') {
    throw new HttpError(409, 'Нельзя удалить: используется', { title: 'Нельзя удалить: используется' });
  }
  if (result.status === 'last_initial' || result.status === 'last_final') {
    throw new HttpError(409, 'Нельзя оставить тип без начального или завершающего статуса');
  }
  sendJson(res, 200, { ok: true });
}

/** Список заявок: состав строк определяет canViewTicket. */
function handleListServiceDeskRequests(url, res, actorUserId) {
  const search = url.searchParams.get('search') ?? '';
  const directions = (url.searchParams.get('directions') ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const dateFrom = url.searchParams.get('dateFrom') ?? '';
  const dateTo = url.searchParams.get('dateTo') ?? '';
  const statuses = (url.searchParams.get('statuses') ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  sendJson(res, 200, {
    items: listRequests({ search, directions, statuses, dateFrom, dateTo }, actorUserId),
  });
}

/** Число новых заявок, видимых пользователю: для счётчика вкладки. */
function handleServiceDeskNewRequestsCount(res, actorUserId) {
  sendJson(res, 200, { count: countNewRequests(actorUserId) });
}

/** Названия статусов заявок для отбора списка. */
function handleListServiceDeskStatuses(res) {
  sendJson(res, 200, { items: listFilterStatuses() });
}

/** Проекты доступны тем, кто видит все заявки (руководителям Service Desk). */
function requireProjectAccess(actorUserId) {
  if (!canManageProjects(actorUserId)) throw new HttpError(403, 'Нет доступа');
}

/** Список проектов: с числом заявок каждого, в алфавитном порядке. */
function handleListServiceDeskProjects(res, actorUserId) {
  requireProjectAccess(actorUserId);
  sendJson(res, 200, { items: listProjects() });
}

/** Создание проекта: наименование до 200 символов, без дублей по названию. */
async function handleCreateServiceDeskProject(req, res, actorUserId) {
  requireProjectAccess(actorUserId);
  const body = await readJsonBody(req);
  const validation = validateProjectPayload(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  if (projectTitleTaken(validation.data.title)) {
    throw new HttpError(422, 'Проверьте заполнение полей', { title: 'Такой проект уже есть' });
  }
  sendJson(res, 201, createProject(validation.data, actorUserId));
}

/** Страница проекта: заявки проекта, видимые пользователю (проверка на сервере). */
function handleGetServiceDeskProject(res, id, actorUserId) {
  requireProjectAccess(actorUserId);
  const project = getProject(id);
  if (!project) throw new HttpError(404, 'Проект не найден');
  sendJson(res, 200, { ...project, requests: listProjectRequests(id, actorUserId) });
}

/** Новая заявка: создаётся вместе с вложениями одной операцией. */
async function handleCreateServiceDeskRequest(req, res, actorUserId) {
  const body = await readJsonBody(req, MAX_ATTACHMENT_BODY_BYTES);
  const validation = validateRequestPayload(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const direction = getDirection(validation.data.directionId);
  if (!direction || !direction.is_active) {
    throw new HttpError(422, 'Проверьте заполнение полей', {
      direction_id: 'Направление не найдено',
    });
  }
  // Инициатором может быть любой пользователь системы.
  if (validation.data.initiatorUserId && !isResponsibleSelectable(validation.data.initiatorUserId)) {
    throw new HttpError(422, 'Проверьте заполнение полей', {
      initiator_user_id: 'Пользователь не найден',
    });
  }
  // Тип запроса система подставляет из выбранного шаблона (для всех пользователей).
  // Наблюдатели: оставляем только реально существующих пользователей.
  validation.data.observerIds = validation.data.observerIds.filter((userId) =>
    isResponsibleSelectable(userId),
  );
  const ticket = createRequest(validation.data, actorUserId);
  // Снимок SLA и плановые сроки из типа запроса.
  applyRequestSla(ticket.id);
  sendJson(res, 201, serviceDeskRequestResponse(ticket.id));
}

/** Карточка заявки: чужая заявка по прямой ссылке не открывается. */
function handleGetServiceDeskRequest(res, id, actorUserId) {
  requireServiceDeskTicket(id, actorUserId);
  sendJson(res, 200, serviceDeskRequestResponse(id));
}

/** Правка заявки доступна инициатору, исполнителю и руководителям. */
function canEditServiceDeskTicket(userId, ticket) {
  if (isServiceDeskManager(userId)) return true;
  if (!ticket) return false;
  return ticket.initiator_user_id === userId || ticket.assignee_user_id === userId;
}

/** Заявка с проверкой доступа: 404 и 403 — как в остальных карточках. */
function requireServiceDeskTicket(id, actorUserId) {
  const ticket = getRequest(id);
  if (!ticket) throw new HttpError(404, 'Заявка не найдена');
  if (!canViewTicket(actorUserId, ticket)) throw new HttpError(403, 'Нет доступа');
  return ticket;
}

/** Ответ карточки заявки: данные, история и доступные переходы статуса. */
function serviceDeskRequestResponse(id) {
  const ticket = getRequest(id);
  return ticket ? { ...ticket, ...requestStatusView(id) } : ticket;
}

/** Правка заявки: тип запроса, исполнитель или смена статуса. */
async function handlePatchServiceDeskRequest(req, res, id, actorUserId) {
  const body = await readJsonBody(req, MAX_ATTACHMENT_BODY_BYTES);
  const ticket = requireServiceDeskTicket(id, actorUserId);

  if (body.request_type_id !== undefined) {
    if (!isServiceDeskManager(actorUserId)) throw new HttpError(403, 'Нет доступа');
    const requestTypeId = serviceDeskText(body.request_type_id).trim() || null;
    setRequestTicketType(id, requestTypeId, actorUserId);
    // Смена типа: прежний статус к новому типу не относится — заявку возвращаем
    // на начальный статус нового типа и пересчитываем сроки SLA.
    syncRequestStatusWithType(id);
    sendJson(res, 200, serviceDeskRequestResponse(id));
    return;
  }

  if (body.project_id !== undefined) {
    if (!canManageProjects(actorUserId)) throw new HttpError(403, 'Нет доступа');
    const projectId = serviceDeskText(body.project_id).trim() || null;
    const result = setRequestProject(id, projectId, actorUserId);
    if (result.status === 'not_found') throw new HttpError(404, 'Заявка не найдена');
    sendJson(res, 200, serviceDeskRequestResponse(id));
    return;
  }

  if (!canEditServiceDeskTicket(actorUserId, ticket)) throw new HttpError(403, 'Нет доступа');

  if (body.assignee_user_id !== undefined) {
    const assignee = serviceDeskText(body.assignee_user_id).trim() || null;
    if (assignee && !isResponsibleSelectable(assignee)) {
      throw new HttpError(422, 'Проверьте заполнение полей', {
        assignee_user_id: 'Пользователь не найден',
      });
    }
    setRequestAssignee(id, assignee, actorUserId);
    sendJson(res, 200, serviceDeskRequestResponse(id));
    return;
  }

  if (body.status_id !== undefined) {
    const statusId = serviceDeskText(body.status_id).trim();
    const result = changeRequestStatus(id, statusId, body.comment, actorUserId);
    if (result.status === 'not_found') throw new HttpError(404, 'Заявка не найдена');
    if (result.status === 'invalid_target') throw new HttpError(422, 'Статус не найден');
    if (result.status === 'invalid_transition') {
      throw new HttpError(422, 'Недопустимый переход статуса');
    }
    if (result.status === 'comment_required') {
      throw new HttpError(422, 'Проверьте заполнение полей', {
        comment: 'Укажите комментарий',
      });
    }
    sendJson(res, 200, serviceDeskRequestResponse(id));
    return;
  }

  sendJson(res, 200, ticket);
}

/** Вложения заявки: добавляет инициатор, исполнитель или руководитель. */
async function handleAddServiceDeskRequestFiles(req, res, id, actorUserId) {
  const ticket = requireServiceDeskTicket(id, actorUserId);
  if (!canEditServiceDeskTicket(actorUserId, ticket)) throw new HttpError(403, 'Нет доступа');
  const body = await readJsonBody(req, MAX_ATTACHMENT_BODY_BYTES);
  const result = addRequestFiles(id, normalizeFiles(body.files), actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Заявка не найдена');
  sendJson(res, 200, serviceDeskRequestResponse(id));
}

/** Наблюдатели заявки: добавляет инициатор, исполнитель или руководитель. */
async function handleAddServiceDeskRequestObservers(req, res, id, actorUserId) {
  const ticket = requireServiceDeskTicket(id, actorUserId);
  if (!canEditServiceDeskTicket(actorUserId, ticket)) throw new HttpError(403, 'Нет доступа');
  const body = await readJsonBody(req);
  const userIds = (Array.isArray(body.user_ids) ? body.user_ids : [])
    .map((value) => serviceDeskText(value).trim())
    .filter((value) => value !== '' && isResponsibleSelectable(value));
  const result = addRequestObservers(id, userIds, actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Заявка не найдена');
  sendJson(res, 200, serviceDeskRequestResponse(id));
}

/** Удаление наблюдателя заявки. */
function handleRemoveServiceDeskRequestObserver(res, id, userId, actorUserId) {
  const ticket = requireServiceDeskTicket(id, actorUserId);
  if (!canEditServiceDeskTicket(actorUserId, ticket)) throw new HttpError(403, 'Нет доступа');
  const result = removeRequestObserver(id, userId, actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Наблюдатель не найден');
  sendJson(res, 200, serviceDeskRequestResponse(id));
}

/** Сообщения чата заявки: доступны всем, кто видит заявку. */
function handleListServiceDeskMessages(res, id, actorUserId) {
  requireServiceDeskTicket(id, actorUserId);
  sendJson(res, 200, { items: listRequestMessages(id) });
}

/** Новое сообщение чата: текст и вложения одной операцией. */
async function handleCreateServiceDeskMessage(req, res, id, actorUserId) {
  requireServiceDeskTicket(id, actorUserId);
  const body = await readJsonBody(req, MAX_ATTACHMENT_BODY_BYTES);
  const text = serviceDeskText(body.text).trim();
  const files = normalizeFiles(body.files);
  if (text === '' && files.length === 0) {
    throw new HttpError(422, 'Сообщение не может быть пустым');
  }
  const result = createRequestMessage(id, { userId: actorUserId, text, files });
  if (result.status === 'not_found') throw new HttpError(404, 'Заявка не найдена');
  sendJson(res, 201, result.message);
}

/** Отдача вложения: файл доступен тем, кто видит заявку. */
function handleServiceDeskRequestFile(res, fileId, actorUserId, download = false) {
  const file = getRequestFile(fileId);
  if (!file) throw new HttpError(404, 'Файл не найден');
  const ticket = getRequest(file.request_id);
  if (!ticket || !canViewTicket(actorUserId, ticket)) {
    throw new HttpError(403, 'Нет доступа');
  }
  res.writeHead(200, {
    'Content-Type': file.mime_type,
    'Content-Length': file.content.length,
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(file.file_name)}`,
    'Cache-Control': 'no-store',
  });
  res.end(file.content);
}

/**
 * Идентификаторы ответственных из параметров отбора: `responsible=id1,id2`.
 * Пустой список означает «все ответственные» — отбор не применяется.
 */
function readResponsibleIds(url) {
  return url.searchParams
    .getAll('responsible')
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter((value) => value !== '' && value !== 'all');
}

function handleListClients(url, res) {
  const query = parseQuery(url.searchParams.get('search') ?? '');
  const page = Number.parseInt(url.searchParams.get('page') ?? '1', 10);
  const pageSize = Number.parseInt(url.searchParams.get('pageSize') ?? '50', 10);

  // Поиск (ФИО или телефон) и отбор по ответственным применяются ко всему
  // набору клиентов, затем пагинация.
  const matched = filterClients(listAllClients(), query, readResponsibleIds(url));
  sendJson(res, 200, paginate(matched, page, pageSize));
}

/** Ключ идемпотентности из заголовка или тела запроса. */
function readIdempotencyKey(req, body) {
  const headerKey = req.headers['idempotency-key'];
  if (typeof headerKey === 'string' && headerKey.trim() !== '') return headerKey.trim();
  if (typeof body.idempotency_key === 'string' && body.idempotency_key.trim() !== '') {
    return body.idempotency_key.trim();
  }
  return null;
}

async function handleCreateClient(req, res) {
  const body = await readJsonBody(req);
  const idempotencyKey = readIdempotencyKey(req, body);

  // Повтор того же запроса возвращает ранее созданную запись без новой вставки.
  if (idempotencyKey) {
    const existing = findCreationRequest(idempotencyKey);
    if (existing) {
      sendJson(res, 201, JSON.parse(existing.response_json), { 'Idempotent-Replay': 'true' });
      return;
    }
  }

  const validation = validateClientPayload(body, { isResponsibleSelectable });
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }

  const result = createClient(validation.data, idempotencyKey);
  if (result.status === 'duplicate') {
    throw duplicatePhoneError(result.duplicate);
  }
  // Создание клиента в колокольчик не пишем: только всплывающее уведомление.
  sendJson(res, 201, result.client);
}

/**
 * Проверка телефона на дубль для живой подсказки в форме.
 * Отдаёт только идентификатор и части ФИО найденного клиента.
 */
function handlePhoneCheck(url, res) {
  const phone = url.searchParams.get('phone') ?? '';
  const excludeRaw = url.searchParams.get('excludeId') ?? '';
  const excludeId = excludeRaw.trim() === '' ? null : excludeRaw.trim();
  sendJson(res, 200, { duplicate: findClientByPhone(phone, excludeId) });
}

/** Карточка клиента для формы редактирования. */
function handleGetClient(id, res) {
  const client = getClientById(id);
  if (!client) {
    throw new HttpError(404, 'Клиент не найден');
  }
  sendJson(res, 200, client);
}

async function handleUpdateClient(req, res, id) {
  const body = await readJsonBody(req);
  const idempotencyKey = readIdempotencyKey(req, body);

  // Повтор того же запроса не выполняет обновление второй раз.
  if (idempotencyKey) {
    const existing = findUpdateRequest(idempotencyKey);
    if (existing) {
      sendJson(res, 200, JSON.parse(existing.response_json), { 'Idempotent-Replay': 'true' });
      return;
    }
  }

  const validation = validateClientPayload(body, { isResponsibleSelectable });
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }

  // Без значения updated_at нельзя отличить актуальную карточку от устаревшей.
  const expectedRaw = body.expected_updated_at;
  const expectedUpdatedAt = typeof expectedRaw === 'string' ? expectedRaw.trim() : '';
  if (expectedUpdatedAt === '') {
    throw new HttpError(422, 'Не передано значение updated_at');
  }

  const result = updateClient(id, validation.data, { idempotencyKey, expectedUpdatedAt });

  if (result.status === 'not_found') {
    throw new HttpError(404, 'Клиент не найден');
  }
  if (result.status === 'conflict') {
    throw new HttpError(409, 'Карточка была изменена другим пользователем. Обновите данные.');
  }
  if (result.status === 'duplicate') {
    throw duplicatePhoneError(result.duplicate);
  }

  // Правка карточки клиента в колокольчик не пишется: только всплывающее уведомление.
  sendJson(res, 200, result.client);
}

/**
 * Дубль УНП у поставщика: 409 с кодом `duplicate_unp` и наименованием найденной
 * записи. Возвращаются только идентификатор и наименование.
 */
function duplicateSupplierUnpError(duplicate) {
  return new HttpError(409, 'Поставщик с таким УНП уже создан', null, {
    code: 'duplicate_unp',
    supplier: { id: duplicate.id, name: duplicate.name },
  });
}

/**
 * Успешный ответ по поставщику: если найдены другие поставщики с таким же
 * телефоном, к объекту добавляется поле `duplicate_phone_with`
 * (до трёх наименований и общее количество). Сохранение при этом не блокируется.
 */
function sendSupplier(res, status, result) {
  const payload = result.duplicatePhoneWith
    ? { ...result.supplier, duplicate_phone_with: result.duplicatePhoneWith }
    : result.supplier;
  sendJson(res, status, payload);
}

function handleListSuppliers(url, res) {
  const query = parseSupplierQuery(url.searchParams.get('search') ?? '');
  const page = Number.parseInt(url.searchParams.get('page') ?? '1', 10);
  const pageSize = Number.parseInt(url.searchParams.get('pageSize') ?? '50', 10);

  // Поиск по наименованию и отбор по ответственным применяются ко всему
  // набору, затем пагинация.
  const matched = filterSuppliers(listAllSuppliers(), query, readResponsibleIds(url));
  sendJson(res, 200, paginate(matched, page, pageSize));
}

async function handleCreateSupplier(req, res) {
  const body = await readJsonBody(req);
  const idempotencyKey = readIdempotencyKey(req, body);

  // Повтор того же запроса возвращает ранее созданную запись без новой вставки.
  if (idempotencyKey) {
    const existing = findSupplierCreationRequest(idempotencyKey);
    if (existing) {
      sendJson(res, 201, JSON.parse(existing.response_json), { 'Idempotent-Replay': 'true' });
      return;
    }
  }

  const validation = validateSupplierPayload(body, { isResponsibleSelectable });
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }

  const result = createSupplier(validation.data, idempotencyKey);
  if (result.status === 'duplicate_unp') {
    throw duplicateSupplierUnpError(result.duplicate);
  }
  // Создание поставщика в колокольчик не пишем: только всплывающее уведомление.
  sendSupplier(res, 201, result);
}

/** Карточка поставщика для формы редактирования. */
function handleGetSupplier(id, res) {
  const supplier = getSupplierById(id);
  if (!supplier) {
    throw new HttpError(404, 'Поставщик не найден');
  }
  sendJson(res, 200, supplier);
}

async function handleUpdateSupplier(req, res, id) {
  const body = await readJsonBody(req);
  const idempotencyKey = readIdempotencyKey(req, body);

  // Повтор того же запроса не выполняет обновление второй раз.
  if (idempotencyKey) {
    const existing = findSupplierUpdateRequest(idempotencyKey);
    if (existing) {
      sendJson(res, 200, JSON.parse(existing.response_json), { 'Idempotent-Replay': 'true' });
      return;
    }
  }

  const validation = validateSupplierPayload(body, { isResponsibleSelectable });
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }

  // Без значения updated_at нельзя отличить актуальную карточку от устаревшей.
  const expectedRaw = body.expected_updated_at;
  const expectedUpdatedAt = typeof expectedRaw === 'string' ? expectedRaw.trim() : '';
  if (expectedUpdatedAt === '') {
    throw new HttpError(422, 'Не передано значение updated_at');
  }

  const result = updateSupplier(id, validation.data, { idempotencyKey, expectedUpdatedAt });

  if (result.status === 'not_found') {
    throw new HttpError(404, 'Поставщик не найден');
  }
  if (result.status === 'conflict') {
    throw new HttpError(409, 'Карточка была изменена другим пользователем. Обновите данные.');
  }
  if (result.status === 'duplicate_unp') {
    throw duplicateSupplierUnpError(result.duplicate);
  }

  // Правка карточки поставщика в колокольчик не пишется: только всплывающее уведомление.
  sendSupplier(res, 200, result);
}

/** Идентификатор записи, которую исключают из проверки дубля. */
function readExcludeId(url) {
  const raw = url.searchParams.get('excludeId') ?? '';
  return raw.trim() === '' ? null : raw.trim();
}

/** Живая проверка УНП: есть ли другой поставщик с таким же УНП. */
function handleSupplierUnpCheck(url, res) {
  const unp = url.searchParams.get('unp') ?? '';
  sendJson(res, 200, { duplicate: findSupplierByUnp(unp, readExcludeId(url)) });
}

/**
 * Живая проверка телефона: другие поставщики с таким же номером.
 * Сохранение они не блокируют, о них сообщают в форме и в ответе сохранения.
 */
function handleSupplierPhoneCheck(url, res) {
  const phone = url.searchParams.get('phone') ?? '';
  sendJson(res, 200, { duplicates: findSuppliersByPhone(phone, readExcludeId(url)) });
}

/**
 * Контакт с таким телефоном занят: 409 с кодом и только теми данными, которые
 * нужны форме (части имени контакта и/или идентификатор и наименование поставщика).
 */
function duplicateContactPhoneError(contact) {
  return new HttpError(409, 'Контакт с таким телефоном уже есть в списке', null, {
    code: 'duplicate_contact_phone',
    contact: contactNamePayload(contact),
  });
}

function contactWorksElsewhereError(contact, supplier) {
  return new HttpError(409, 'Контакт с таким телефоном уже работает у другого поставщика', null, {
    code: 'contact_works_elsewhere',
    contact: contactNamePayload(contact),
    supplier: supplier ?? null,
  });
}

function contactTransferRequiredError(contact, supplier, contactStatus = null) {
  return new HttpError(409, 'Контакт числится у другого поставщика', null, {
    code: 'contact_transfer_required',
    contact: contactNamePayload(contact),
    supplier: supplier ?? null,
    contact_status: contactStatus ?? null,
  });
}

/** Части имени контакта для сообщений формы. */
function contactNamePayload(contact) {
  return {
    id: contact.id,
    last_name: contact.last_name ?? null,
    first_name: contact.first_name,
    middle_name: contact.middle_name ?? null,
  };
}

/** Список контактов поставщика вместе с их количеством для заголовка вкладки. */
function handleListSupplierContacts(supplierId, res) {
  if (!getSupplierById(supplierId)) {
    throw new HttpError(404, 'Поставщик не найден');
  }
  sendJson(res, 200, listSupplierContacts(supplierId));
}

/** Создание контакта: дубль у своего поставщика блокирует запись, чужой переносится. */
async function handleCreateSupplierContact(req, res, supplierId) {
  const body = await readJsonBody(req);
  if (!getSupplierById(supplierId)) {
    throw new HttpError(404, 'Поставщик не найден');
  }

  const validation = validateContactPayload(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }

  const confirmTransfer = body.confirm_transfer === true || body.confirm_transfer === 'true';
  const result = createSupplierContact(supplierId, validation.data, { confirmTransfer });

  if (result.status === 'supplier_not_found') {
    throw new HttpError(404, 'Поставщик не найден');
  }
  if (result.status === 'duplicate_contact_phone') {
    throw duplicateContactPhoneError(result.contact);
  }
  if (result.status === 'contact_works_elsewhere') {
    throw contactWorksElsewhereError(result.contact, result.supplier);
  }
  if (result.status === 'contact_transfer_required') {
    throw contactTransferRequiredError(result.contact, result.supplier, result.contactStatus);
  }

  sendJson(res, 201, result.contact);
}

/** Обновление контакта; перенос к другому поставщику здесь не выполняется. */
async function handleUpdateSupplierContact(req, res, contactId) {
  const body = await readJsonBody(req);
  const validation = validateContactPayload(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }

  const result = updateSupplierContact(contactId, validation.data);

  if (result.status === 'not_found') {
    throw new HttpError(404, 'Контакт не найден');
  }
  if (result.status === 'duplicate_contact_phone') {
    throw duplicateContactPhoneError(result.contact);
  }
  if (result.status === 'contact_works_elsewhere') {
    throw contactWorksElsewhereError(result.contact, result.supplier);
  }
  if (result.status === 'contact_transfer_required') {
    throw contactTransferRequiredError(result.contact, result.supplier);
  }

  sendJson(res, 200, result.contact);
}

/** Владелец взаимодействия: ровно один из client_id или supplier_id. */
function readInteractionOwner(body) {
  const raw = (value) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);
  const clientId = raw(body.client_id);
  const supplierId = raw(body.supplier_id);
  if (Boolean(clientId) === Boolean(supplierId)) return null;
  return { clientId, supplierId };
}

/** Владелец записи должен существовать. */
function assertInteractionOwner(owner) {
  if (owner.clientId && !getClientById(owner.clientId)) {
    throw new HttpError(404, 'Клиент не найден');
  }
  if (owner.supplierId && !getSupplierById(owner.supplierId)) {
    throw new HttpError(404, 'Поставщик не найден');
  }
}

/** Ошибки полей серверной проверки. */
function assertValidation(validation) {
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
}

/** Ответ на действие над взаимодействием: одинаковые коды для всех операций. */
function sendInteractionResult(res, result, statusCode = 200) {
  if (result.status === 'not_found') throw new HttpError(404, 'Взаимодействие не найдено');
  if (result.status === 'invalid_status') {
    throw new HttpError(409, 'Действие доступно только для запланированного взаимодействия');
  }
  if (result.status === 'forbidden') {
    throw new HttpError(
      403,
      'Изменить результат может только автор в течение 24 часов после внесения',
    );
  }
  if (result.status === 'contact_required' || result.status === 'contact_not_found') {
    throw new HttpError(422, 'Проверьте заполнение полей', {
      supplier_contact_id: 'Выберите контактное лицо',
    });
  }
  // В колокольчик напоминание о взаимодействии попадает только в момент,
  // выбранный в «Когда напомнить»: при создании уведомления нет.
  sendJson(res, statusCode, result.interaction);
}

/** Предмет взаимодействия: необязательная сделка должна существовать. */
function assertInteractionDeal(data) {
  if (data.deal_id && !getDealById(data.deal_id)) {
    throw new HttpError(422, 'Проверьте заполнение полей', { deal_id: 'Сделка не найдена' });
  }
}

/** Список взаимодействий клиента или поставщика вместе с числом просроченных. */
function handleListInteractions(ownerType, ownerId, url, res) {
  const exists = ownerType === 'client' ? getClientById(ownerId) : getSupplierById(ownerId);
  if (!exists) {
    throw new HttpError(404, ownerType === 'client' ? 'Клиент не найден' : 'Поставщик не найден');
  }
  const status = url.searchParams.get('status') ?? 'all';
  // Предмет взаимодействия: карточка сделки просит только её взаимодействия.
  const dealId = (url.searchParams.get('dealId') ?? '').trim() || null;
  sendJson(
    res,
    200,
    listInteractions(
      ownerType === 'client'
        ? { clientId: ownerId, status, dealId }
        : { supplierId: ownerId, status, dealId },
    ),
  );
}

/** Запись взаимодействия вместе с историей переносов. */
function handleGetInteraction(id, res) {
  const found = getInteractionById(id);
  if (!found) throw new HttpError(404, 'Взаимодействие не найдено');
  sendJson(res, 200, { ...found.interaction, reschedules: listReschedules(id) });
}

/** Создание: с плановым временем — план, без него — фиксация результата без плана. */
async function handleCreateInteraction(req, res) {
  const body = await readJsonBody(req);
  const owner = readInteractionOwner(body);
  if (!owner) throw new HttpError(422, 'Укажите клиента или поставщика');
  assertInteractionOwner(owner);

  const currentUserId = getCurrentUserId();
  const plannedRaw = body.planned_at;
  const withPlan = typeof plannedRaw === 'string' && plannedRaw.trim() !== '';

  if (withPlan) {
    const validation = validatePlanPayload(body);
    assertValidation(validation);
    assertInteractionDeal(validation.data);
    if (!isResponsibleSelectable(validation.data.responsible_user_id)) {
      throw new HttpError(422, 'Проверьте заполнение полей', {
        responsible_user_id: 'Выберите ответственного',
      });
    }
    sendInteractionResult(res, createPlannedInteraction(owner, validation.data, currentUserId), 201);
    return;
  }

  const validation = validateResultPayload(body);
  assertValidation(validation);
  assertInteractionDeal(validation.data);
  sendInteractionResult(res, completeWithoutPlan(owner, validation.data, currentUserId), 201);
}

/** Редактирование: у плана — поля плана, у выполненного — результат. */
async function handleUpdateInteraction(req, res, id) {
  const body = await readJsonBody(req);
  const found = getInteractionById(id);
  if (!found) throw new HttpError(404, 'Взаимодействие не найдено');
  const currentUserId = getCurrentUserId();

  if (found.row.status === 'planned') {
    const validation = validatePlanPayload(body);
    assertValidation(validation);
    assertInteractionDeal(validation.data);
    if (!isResponsibleSelectable(validation.data.responsible_user_id)) {
      throw new HttpError(422, 'Проверьте заполнение полей', {
        responsible_user_id: 'Выберите ответственного',
      });
    }
    const result = updatePlan(id, validation.data, currentUserId);
    if (result.status === 'ok') dropInteractionReminderNotifications(id);
    sendInteractionResult(res, result);
    return;
  }

  if (found.row.status === 'done') {
    const validation = validateResultPayload(body);
    assertValidation(validation);
    assertInteractionDeal(validation.data);
    const result = updateResult(id, validation.data, currentUserId);
    if (result.status === 'ok') dropInteractionReminderNotifications(id);
    sendInteractionResult(res, result);
    return;
  }

  // Из «Отменено» назад не возвращаем: запись только для просмотра.
  throw new HttpError(409, 'Отменённое взаимодействие нельзя изменить');
}

/** Перенос: новая дата, причина, напоминание пересчитывается от новой даты. */
async function handleRescheduleInteraction(req, res, id) {
  const body = await readJsonBody(req);
  const validation = validateReschedulePayload(body);
  assertValidation(validation);
  const result = rescheduleInteraction(id, validation.data, getCurrentUserId());
  if (result.status === 'ok') dropInteractionReminderNotifications(id);
  sendInteractionResult(res, result);
}

/** Внесение результата в запланированное взаимодействие. */
async function handleInteractionResult(req, res, id) {
  const body = await readJsonBody(req);
  const validation = validateResultPayload(body);
  assertValidation(validation);
  assertInteractionDeal(validation.data);
  const result = completeInteraction(id, validation.data, getCurrentUserId());
  if (result.status === 'ok') dropInteractionReminderNotifications(id);
  sendInteractionResult(res, result);
}

/** Отмена запланированного взаимодействия. */
async function handleCancelInteraction(req, res, id) {
  const body = await readJsonBody(req);
  const validation = validateCancelPayload(body);
  assertValidation(validation);
  const result = cancelInteraction(id, validation.data, getCurrentUserId());
  if (result.status === 'ok') dropInteractionReminderNotifications(id);
  sendInteractionResult(res, result);
}

/** Общий список взаимодействий клиентов и поставщиков: фильтры, поиск, страницы. */
function handleListAllInteractions(url, res) {
  const params = url.searchParams;
  sendJson(
    res,
    200,
    listAllInteractions({
      status: params.get('status') ?? 'all',
      responsible: readResponsibleIds(url),
      mine: params.get('mine') === 'true',
      ownerType: params.get('ownerType') ?? 'all',
      dateFrom: params.get('dateFrom'),
      dateTo: params.get('dateTo'),
      search: params.get('search') ?? '',
      page: Number.parseInt(params.get('page') ?? '1', 10),
      pageSize: Number.parseInt(params.get('pageSize') ?? '50', 10),
    }),
  );
}

/** Наступившие напоминания текущего пользователя и сроки задач. */
function handleListReminders(res, actorUserId = null) {
  // Напоминания и сроки задач считаются для вошедшего пользователя.
  const userId = actorUserId ?? getCurrentUserId();
  if (!userId) {
    sendJson(res, 200, { items: [] });
    return;
  }
  // Планировщик: сроки задач, напоминания и сроки внесения результата.
  for (const { task, kind } of dueTaskNotifications(userId)) notifyTaskDue(task, kind);
  for (const interaction of listPlannedForResultDue(userId)) notifyInteractionResultSoon(interaction);
  const due = listDueReminders(userId);
  for (const interaction of due) notifyInteractionReminder(interaction);
  sendJson(res, 200, { items: due });
}

/** Отметка о показе или закрытии напоминания. */
async function handleInteractionReminder(req, res, id) {
  const body = await readJsonBody(req);
  const dismissed = body.dismissed === true || body.dismissed === 'true';
  sendInteractionResult(res, dismissed ? dismissReminder(id) : markReminderShown(id));
}

/** Обрабатывает запрос к API. `true`, если запрос относится к API. */
/**
 * Уведомление колокольчика: то же сообщение, что и всплывающее, но сохраняется
 * в хранилище, чтобы попасть в панель колокольчика.
 */
function notifyUser({ userId, type, title, body, entityType, entityId, link, sourceKey = null }) {
  if (!userId) return;
  createNotification({ userId, type, title, body, entityType, entityId, link, sourceKey });
}

/** Ссылка на карточку контрагента: с вкладкой и записью взаимодействия. */
function counterpartyLink(section, id, tab = null, interactionId = null) {
  const params = new URLSearchParams({ open: id });
  if (tab) params.set('tab', tab);
  if (interactionId) params.set('interaction', interactionId);
  return `/crm/${section}?${params.toString()}`;
}

/** Снятие напоминаний взаимодействия: план изменён, выполнен или отменён. */
function dropInteractionReminderNotifications(id) {
  deleteNotificationsBySourcePrefix(`interaction-reminder:${id}:`);
  deleteNotificationsBySourcePrefix(`interaction-result-soon:${id}:`);
}

/**
 * Уведомление за час до срока внесения результата: пишется планировщиком, когда
 * до срока осталось меньше часа. Позднее создание (срок был ближе часа уже при
 * создании) и завершённые/отменённые записи пропускаются.
 */
function notifyInteractionResultSoon(interaction, now = Date.now()) {
  if (!interaction) return;
  const prefix = `interaction-result-soon:${interaction.id}:`;
  // Завершённое, отменённое и просроченное — уведомления не держим.
  if (interaction.status !== 'planned') {
    deleteNotificationsBySourcePrefix(prefix);
    return;
  }
  const due = Date.parse(interaction.result_due_at ?? '');
  if (!Number.isFinite(due)) return;
  if (due <= now) {
    deleteNotificationsBySourcePrefix(prefix);
    return;
  }
  if (due - now > RESULT_DUE_SOON_MS) return;
  const created = Date.parse(interaction.created_at ?? '');
  const updated = Date.parse(interaction.updated_at ?? '');
  const editedSinceCreation =
    Number.isFinite(created) && Number.isFinite(updated) && updated > created;
  if (!editedSinceCreation && Number.isFinite(created) && due - created < RESULT_DUE_SOON_MS) return;

  const section = interaction.client_id ? 'clients' : 'suppliers';
  const ownerId = interaction.client_id ?? interaction.supplier_id;
  const ownerName = interaction.client_name ?? interaction.supplier_name ?? '';
  notifyUser({
    userId: interaction.responsible_user_id,
    type: 'reminder',
    title: 'Срок внесения результата истекает',
    body: ownerName ? `${interaction.title} · ${ownerName}` : interaction.title,
    entityType: 'interaction',
    entityId: interaction.id,
    link: counterpartyLink(section, ownerId, 'interactions', interaction.id),
    sourceKey: `interaction-result-soon:${interaction.id}:${interaction.result_due_at}`,
  });
}

/** Напоминание о взаимодействии: одна запись на время напоминания. */
function notifyInteractionReminder(interaction) {
  if (!interaction || !interaction.remind_at || interaction.status !== 'planned') return;
  // До выбранного момента напоминание в колокольчик не пишем.
  const remindTime = Date.parse(interaction.remind_at);
  if (!Number.isFinite(remindTime) || remindTime > Date.now()) return;
  const userId = interaction.responsible_user_id ?? getCurrentUserId();
  if (!userId) return;
  const section = interaction.client_id ? 'clients' : 'suppliers';
  const ownerId = interaction.client_id ?? interaction.supplier_id;
  const ownerName = interaction.client_name ?? interaction.supplier_name ?? '';
  notifyUser({
    userId,
    type: 'reminder',
    title: interaction.title,
    body: ownerName ? `Напоминание: ${ownerName}` : 'Напоминание о взаимодействии',
    entityType: 'interaction',
    entityId: interaction.id,
    link: counterpartyLink(section, ownerId, 'interactions', interaction.id),
    sourceKey: `interaction-reminder:${interaction.id}:${interaction.remind_at}`,
  });
}

/**
 * Список уведомлений получателя: «все» или «непрочитанные».
 * Уведомления принадлежат вошедшему пользователю: чужие он не видит.
 */
function handleListNotifications(url, res, actorUserId) {
  const params = url.searchParams;
  sendJson(
    res,
    200,
    listNotifications({
      userId: actorUserId,
      filter: params.get('filter') === 'unread' ? 'unread' : 'all',
      limit: Number.parseInt(params.get('limit') ?? '20', 10),
      offset: Number.parseInt(params.get('offset') ?? '0', 10),
    }),
  );
}

/** Счётчик непрочитанных уведомлений получателя. */
function handleNotificationsUnread(res, actorUserId) {
  sendJson(res, 200, { unread: countUnreadNotifications(actorUserId) });
}

/** Отметка одного уведомления прочитанным (идемпотентно). */
function handleNotificationRead(res, id, actorUserId) {
  const result = markNotificationRead(id, actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Уведомление не найдено');
  sendJson(res, 200, result.notification);
}

/** Отметка всех уведомлений прочитанными: только у получателя. */
function handleNotificationsReadAll(res, actorUserId) {
  sendJson(res, 200, markAllNotificationsRead(actorUserId));
}

/** Срок задачи для текста уведомления: дд.мм.гггг чч:мм. */
function formatTaskDue(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (part) => String(part).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

/**
 * Уведомление по сроку задачи: за час до срока и при просрочке.
 * Ключ источника гарантирует одну запись на задачу для каждого вида.
 */
function notifyTaskDue(task, kind) {
  const overdue = kind === 'overdue';
  createNotification({
    userId: task.responsible_user_id,
    type: 'task',
    title: overdue ? 'Задача просрочена' : 'Срок задачи скоро истекает',
    body: overdue ? task.title : `${task.title} · срок ${formatTaskDue(task.due_at)}`,
    // Колокольчик открывает карточку задачи поверх текущей страницы.
    entityType: 'task',
    entityId: task.id,
    link: '/tasks',
    sourceKey: `${overdue ? 'task-overdue' : 'task-soon'}:${task.id}`,
  });
}

/** Пересчёт уведомлений задачи после смены срока: старые удаляются. */
function resetTaskNotifications(taskId) {
  deleteNotificationsBySourcePrefix(`task-soon:${taskId}`);
  deleteNotificationsBySourcePrefix(`task-overdue:${taskId}`);
}

/** Тип элемента раздела: «Все», только задачи или только взаимодействия. */
function readAgendaKind(value) {
  return value === 'task' || value === 'interaction' ? value : 'all';
}

/** Фильтры раздела «Задачи» из строки запроса. */
function readTaskFilters(params) {
  const size = Number.parseInt(params.get('pageSize') ?? '', 10);
  const limit = Number.parseInt(params.get('limit') ?? '', 10);
  return {
    search: params.get('search') ?? '',
    status: params.get('status') ?? 'all',
    responsible: params.get('responsible') ?? 'all',
    mine: params.get('mine') === 'true',
    kind: readAgendaKind(params.get('kind')),
    dateFrom: params.get('dateFrom') ?? '',
    dateTo: params.get('dateTo') ?? '',
    page: Number.parseInt(params.get('page') ?? '1', 10),
    pageSize: Number.isInteger(size) && size > 0 ? size : AGENDA_PAGE_SIZE,
    offset: Number.parseInt(params.get('offset') ?? '0', 10),
    limit: Number.isInteger(limit) && limit > 0 ? limit : AGENDA_PAGE_SIZE,
  };
}

/**
 * Ограничение фильтров задач: руководитель раздела видит все задачи, остальные
 * пользователи — только свои, поэтому отбор по ответственному не применяется.
 */
function restrictTaskFilters(filters, actorUserId) {
  if (actorUserId === TASKS_SUPERVISOR_USER_ID) return filters;
  return { ...filters, mine: true, responsible: 'all' };
}

/** Список задач: поиск, фильтры и пагинация. */
function handleListTasks(url, res, actorUserId) {
  const filters = restrictTaskFilters(readTaskFilters(url.searchParams), actorUserId);
  // «Мои задачи» — задачи вошедшего пользователя.
  sendJson(
    res,
    200,
    paginate(listTasks(filters, { currentUserId: actorUserId }), filters.page, filters.pageSize),
  );
}

/** Список раздела: задачи и плановые взаимодействия вместе. */
function handleListAgenda(url, res, actorUserId) {
  const params = url.searchParams;
  const filters = restrictTaskFilters(readTaskFilters(params), actorUserId);
  const column = params.get('column');
  if (column) {
    // Канбан: порция карточек одной колонки с общим числом элементов.
    sendJson(
      res,
      200,
      listAgendaColumn(
        filters,
        { column, offset: filters.offset, limit: filters.limit },
        { currentUserId: actorUserId },
      ),
    );
    return;
  }
  sendJson(
    res,
    200,
    params.get('view') === 'kanban'
      ? listAgendaKanban(filters, { currentUserId: actorUserId })
      : listAgenda(filters, { currentUserId: actorUserId }),
  );
}

/** Карточка задачи. */
function handleGetTask(id, res) {
  const found = getTaskById(id);
  if (!found) throw new HttpError(404, 'Задача не найдена');
  sendJson(res, 200, found.task);
}

/** Журнал работы с задачей: только чтение, от новых к старым. */
function handleTaskHistory(res, id) {
  const found = getTaskById(id);
  if (!found) throw new HttpError(404, 'Задача не найдена');
  sendJson(res, 200, { items: listTaskHistory(id) });
}

/** Проверка полей задачи: название и срок обязательны, срок не в прошлом. */
function validateTaskPayload(body, defaultResponsibleUserId = null) {
  const asText = (value) =>
    typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value);
  const fieldErrors = {};

  const title = asText(body.title).trim();
  if (title === '') fieldErrors.title = 'Введите название';
  else if (title.length > 200) fieldErrors.title = 'Не более 200 символов';

  const dueRaw = asText(body.due_at).trim();
  const dueTime = dueRaw === '' ? Number.NaN : Date.parse(dueRaw);
  if (!Number.isFinite(dueTime)) fieldErrors.due_at = 'Укажите срок выполнения';
  else if (dueTime < Date.now() - 60_000) fieldErrors.due_at = 'Срок не может быть в прошлом';

  const description = asText(body.description).trim();
  if (description.length > 1000) fieldErrors.description = 'Не более 1000 символов';

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  // Ответственный по умолчанию — вошедший пользователь.
  const responsibleUserId =
    asText(body.responsible_user_id).trim() || defaultResponsibleUserId || getCurrentUserId();
  if (!isResponsibleSelectable(responsibleUserId)) {
    return { ok: false, fieldErrors: { responsible_user_id: 'Выберите ответственного' } };
  }

  return {
    ok: true,
    data: {
      title,
      description: description === '' ? null : description,
      due_at: new Date(dueTime).toISOString(),
      responsible_user_id: responsibleUserId,
      interaction_id: asText(body.interaction_id).trim() || null,
      client_id: asText(body.client_id).trim() || null,
      supplier_id: asText(body.supplier_id).trim() || null,
      committee_id: asText(body.committee_id).trim() || null,
      deal_id: asText(body.deal_id).trim() || null,
    },
  };
}

/** Создание задачи: контрагент и ответственный берутся из взаимодействия. */
async function handleCreateTask(req, res, actorUserId = null) {
  const body = await readJsonBody(req);
  const validation = validateTaskPayload(body, actorUserId);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }

  const data = { ...validation.data };
  if (data.committee_id && !getCommitteeById(data.committee_id)) {
    throw new HttpError(422, 'Проверьте заполнение полей', { committee_id: 'Комитет не найден' });
  }
  if (data.interaction_id) {
    const found = getInteractionById(data.interaction_id);
    if (!found) {
      throw new HttpError(422, 'Проверьте заполнение полей', {
        interaction_id: 'Взаимодействие не найдено',
      });
    }
    data.client_id = found.interaction.client_id ?? null;
    data.supplier_id = found.interaction.supplier_id ?? null;
    if (!body.responsible_user_id) {
      data.responsible_user_id = found.interaction.responsible_user_id;
    }
  }
  // Предмет взаимодействия: необязательная сделка должна существовать.
  if (data.deal_id && !getDealById(data.deal_id)) {
    throw new HttpError(422, 'Проверьте заполнение полей', { deal_id: 'Сделка не найдена' });
  }

  const result = createTask(data, actorUserId ?? getCurrentUserId());
  sendJson(res, 201, result.task);
}

/** Закрытие задачи: повторный вызов ничего не меняет. */
function handleCloseTask(res, id, actorUserId = null) {
  const result = closeTask(id, { userId: actorUserId });
  if (result.status === 'not_found') throw new HttpError(404, 'Задача не найдена');
  if (result.status === 'invalid_status') {
    throw new HttpError(409, 'Отменённую задачу нельзя выполнить');
  }
  // Задача закрыта: уведомления о её сроке становятся неактуальными — прочитаны.
  markNotificationsReadBySourcePrefix(`task-soon:${id}`);
  markNotificationsReadBySourcePrefix(`task-overdue:${id}`);
  sendJson(res, 200, result.task);
}

/** Отмена задачи: действие доступно только для задачи в работе. */
function handleCancelTask(res, id, actorUserId = null) {
  const result = cancelTask(id, { userId: actorUserId });
  if (result.status === 'not_found') throw new HttpError(404, 'Задача не найдена');
  if (result.status === 'invalid_status') {
    throw new HttpError(409, 'Отменить можно только задачу в работе');
  }
  // У отменённой задачи напоминаний быть не должно: снимаем уже созданные.
  resetTaskNotifications(id);
  sendJson(res, 200, result.task);
}

/** Правка задачи: те же проверки, что при создании; завершённую менять нельзя. */
async function handleUpdateTask(req, res, id, actorUserId = null) {
  const found = getTaskById(id);
  if (!found) throw new HttpError(404, 'Задача не найдена');
  if (found.row.status !== 'open') {
    throw new HttpError(409, 'Завершённую задачу нельзя изменить');
  }

  const body = await readJsonBody(req);
  // Ответственный не редактируется: проверка идёт по текущему значению.
  const validation = validateTaskPayload({
    ...body,
    responsible_user_id: found.task.responsible_user_id,
  });
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }

  const result = updateTask(
    id,
    {
      title: validation.data.title,
      description: validation.data.description,
      due_at: validation.data.due_at,
      deal_id: validation.data.deal_id,
    },
    { userId: actorUserId },
  );
  if (result.status === 'not_found') throw new HttpError(404, 'Задача не найдена');
  if (result.status === 'invalid_status') {
    throw new HttpError(409, 'Завершённую задачу нельзя изменить');
  }

  // Новый срок — уведомления «скоро истекает» и «просрочена» пересчитываются.
  if (result.dueChanged) {
    resetTaskNotifications(id);
  }
  sendJson(res, 200, result.task);
}

/** Пользователь заметок: без него личные записи недоступны. */
function notesUserId() {
  const userId = getCurrentUserId();
  if (!userId) throw new HttpError(401, 'Пользователь не найден');
  return userId;
}

/** Список и создание стикеров текущего пользователя. */
function handleListStickers(res) {
  sendJson(res, 200, { items: listStickers(notesUserId()) });
}

function handleCreateSticker(res) {
  sendJson(res, 201, createSticker(notesUserId()));
}

/** Частичное обновление стикера: текст, шрифт, размер, цвет, положение, скрытие. */
async function handleUpdateSticker(req, res, id) {
  const body = await readJsonBody(req);
  const validation = validateStickerPatch(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const result = updateSticker(id, notesUserId(), validation.data);
  if (result.status === 'not_found') throw new HttpError(404, 'Стикер не найден');
  sendJson(res, 200, result.sticker);
}

function handleDeleteSticker(res, id) {
  const result = deleteSticker(id, notesUserId());
  if (result.status === 'not_found') throw new HttpError(404, 'Стикер не найден');
  sendJson(res, 200, { status: 'ok' });
}

/** Бэклог: активные (без задачи) и переведённые (со ссылкой на задачу). */
function handleListBacklog(url, res) {
  const filter = url.searchParams.get('filter');
  const normalized = filter === 'converted' ? 'converted' : filter === 'all' ? 'all' : 'active';
  sendJson(res, 200, { items: listBacklog(notesUserId(), normalized) });
}

async function handleCreateBacklog(req, res) {
  const body = await readJsonBody(req);
  const validation = validateBacklogPayload(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  sendJson(res, 201, createBacklogCard(notesUserId(), validation.data));
}

async function handleUpdateBacklog(req, res, id) {
  const body = await readJsonBody(req);
  const validation = validateBacklogPayload(body, { partial: true });
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const result = updateBacklogCard(id, notesUserId(), validation.data);
  if (result.status === 'not_found') throw new HttpError(404, 'Карточка не найдена');
  sendJson(res, 200, result.card);
}

function handleDeleteBacklog(res, id) {
  const result = deleteBacklogCard(id, notesUserId());
  if (result.status === 'not_found') throw new HttpError(404, 'Карточка не найдена');
  sendJson(res, 200, { status: 'ok' });
}

/** Перевод в задачу: статус определяется ссылкой task_id. */
async function handleConvertBacklog(req, res, id) {
  const body = await readJsonBody(req);
  const validation = validateConvertPayload(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const result = convertBacklogCard(id, notesUserId(), validation.data.task_id);
  if (result.status === 'not_found') throw new HttpError(404, 'Карточка не найдена');
  if (result.status === 'task_not_found') throw new HttpError(404, 'Задача не найдена');
  sendJson(res, 200, result.card);
}

/** Список сделок выбранной CRM: отбор по дате создания и поиск по полям. */
function handleListDeals(url, res) {
  const crmType = (url.searchParams.get('crmType') ?? '').trim();
  const search = url.searchParams.get('search') ?? '';
  const dateFrom = (url.searchParams.get('dateFrom') ?? '').trim();
  const dateTo = (url.searchParams.get('dateTo') ?? '').trim();
  // Ответственный сделки — её менеджер.
  const responsible = readResponsibleIds(url);
  // Сделки, ждущие перезапуска комитета: карточка в канбане получает жёлтую рамку.
  // Рамка держится, пока сделка стоит на этапе «Комитет» после одобрения, и
  // снимается, когда комитет отправлен на перекомитет.
  const awaitingRestart = dealIdsAwaitingRestart();
  const items = listDeals({ crmType, search, dateFrom, dateTo, responsible }).map((deal) => ({
    ...deal,
    awaiting_committee_restart:
      awaitingRestart.has(deal.id) && deal.status === dealCommitteeStage(deal.crm_type),
  }));
  sendJson(res, 200, { items });
}

/** Зависимости проверки полей сделки: клиент, менеджер, поставщик и справочники. */
function dealValidationDeps() {
  return {
    clientExists: (id) => Boolean(getClientById(id)),
    isManagerSelectable: isResponsibleSelectable,
    currentUserId: getCurrentUserId(),
    supplierExists: (id) => Boolean(getSupplierById(id)),
    dictionaryValueBelongsTo,
    // Предмет лизинга: марка из справочника, модель — из выбранной марки.
    markExists: (id) => Boolean(getVehicleMark(id)),
    modelBelongsToMark: (modelId, markId) => getVehicleModel(modelId)?.mark_id === markId,
  };
}

/**
 * Создание сделки. Дата и время, а также статус по умолчанию задаёт сервер;
 * клиент передаёт наименование, клиента, менеджера, CRM и (необязательно) статус.
 */
async function handleCreateDeal(req, res, actorUserId = null) {
  const body = await readJsonBody(req);
  const validation = validateDealPayload(body, dealValidationDeps());
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  // У новой сделки графика ещё нет, поэтому этап «Комитет» недоступен.
  assertCommitteeStageAllowed(null, validation.data.crm_type, validation.data.status);
  // Автор действия попадает в журнал сделки вместе с самой сделкой.
  const deal = createDeal(validation.data, { userId: getCurrentUserId() });
  maybeCreateCommittee(null, deal, actorUserId);
  sendJson(res, 201, deal);
}

/** Просмотр сделки: дата создания и данные клиента. */
function handleGetDeal(id, res) {
  const deal = getDealById(id);
  if (!deal) throw new HttpError(404, 'Сделка не найдена');
  sendJson(res, 200, deal);
}

/**
 * История изменений сделки: только чтение, от новых к старым, страницами.
 * Права те же, что у самой карточки: нет сделки — нет истории.
 */
function handleDealHistory(url, res, id) {
  const deal = getDealById(id);
  if (!deal) throw new HttpError(404, 'Сделка не найдена');

  const limitParam = Number(url.searchParams.get('limit') ?? '');
  const offsetParam = Number(url.searchParams.get('offset') ?? '');
  sendJson(res, 200, {
    ...listDealHistory(id, {
      limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
      offset: Number.isFinite(offsetParam) && offsetParam > 0 ? offsetParam : 0,
    }),
  });
}

/**
 * Вкладка «Комитет» карточки сделки: комитеты сделки (новые сверху) с голосами.
 * Доступ тот же, что у карточки сделки: нет сделки — нет списка.
 */
function handleDealCommittees(res, dealId) {
  const deal = getDealById(dealId);
  if (!deal) throw new HttpError(404, 'Сделка не найдена');
  sendJson(res, 200, { items: listDealCommittees(dealId) });
}

/**
 * Перезапуск комитета: новое рассмотрение по свежему снимку сделки. Доступно на
 * этапе «Комитет», когда последний комитет уже принял решение (например,
 * одобрение без заполненного предмета лизинга). Прежние комитеты сохраняются.
 */
function handleRestartDealCommittee(res, dealId, actorUserId) {
  const deal = getDealById(dealId);
  if (!deal) throw new HttpError(404, 'Сделка не найдена');
  const stage = dealCommitteeStage(deal.crm_type);
  if (!stage || deal.status !== stage) {
    throw new HttpError(409, 'Перезапуск комитета доступен на этапе «Комитет»');
  }
  if (dealCommitteeOnReview(deal.id)) {
    throw new HttpError(409, 'Комитет ещё не принял решение');
  }
  const committee = createCommitteeForDeal(deal, { userId: actorUserId });
  if (!committee) {
    throw new HttpError(422, 'Проверьте заполнение полей', {
      status: 'Для этапа «Комитет» нужен действующий график',
    });
  }
  sendJson(res, 201, committee);
}

/** Проверенные параметры графика из сохранённой сделки: ошибки — 422. */
function readDealScheduleParams(deal) {
  const fieldErrors = {};
  const fields = validateDealScheduleFields(deal, fieldErrors, { required: true });
  if (Object.keys(fieldErrors).length > 0) {
    throw new HttpError(422, 'Заполните поля вкладки «График»', fieldErrors);
  }
  return fields;
}

/** Список сформированных графиков сделки: только чтение. */
function handleListDealSchedules(res, dealId) {
  const deal = getDealById(dealId);
  if (!deal) throw new HttpError(404, 'Сделка не найдена');
  sendJson(res, 200, { items: listDealSchedules(dealId) });
}

/**
 * Формирование графика: снимок сохранённых и проверенных параметров сделки,
 * сквозной номер и запись в журнал. PDF строится по снимку и не меняется.
 */
function handleCreateDealSchedule(res, dealId) {
  const deal = getDealById(dealId);
  if (!deal) throw new HttpError(404, 'Сделка не найдена');
  if (!dealScheduleAvailable(deal.crm_type, deal.status)) {
    throw new HttpError(422, 'График доступен с этапа «Коммерческое предложение»');
  }

  const params = readDealScheduleParams(deal);
  const schedule = createDealSchedule({ ...deal, ...params }, { userId: getCurrentUserId() });
  sendJson(res, 201, schedule);
}

/** Снимок графика с расчётом: раскрытая строка таблицы строится по снимку. */
function handleGetDealSchedule(res, dealId, scheduleId) {
  const deal = getDealById(dealId);
  if (!deal) throw new HttpError(404, 'Сделка не найдена');
  const schedule = getDealScheduleById(dealId, scheduleId);
  if (!schedule) throw new HttpError(404, 'График не найден');

  const fieldErrors = {};
  validateDealScheduleFields(schedule, fieldErrors, { required: true });
  if (Object.keys(fieldErrors).length > 0) {
    throw new HttpError(422, 'Параметры графика не заполнены', fieldErrors);
  }

  sendJson(res, 200, {
    ...schedule,
    // Расчёт по снимку: текущие значения формы на раскрытый график не влияют.
    calculation: buildDealSchedule(dealScheduleParams(schedule)),
  });
}

/** Смена действующего графика: активным может быть только один. */
function handleSetActiveDealSchedule(res, dealId, scheduleId) {
  const deal = getDealById(dealId);
  if (!deal) throw new HttpError(404, 'Сделка не найдена');
  const schedule = setActiveDealSchedule(dealId, scheduleId, { userId: getCurrentUserId() });
  if (!schedule) throw new HttpError(404, 'График не найден');
  sendJson(res, 200, schedule);
}

/**
 * PDF сформированного графика: строится по снимку параметров, файлы не
 * хранятся. Параметры снимка проверяются повторно — пустой график не отдаётся.
 */
async function handleDealSchedulePdf(res, dealId, scheduleId, download) {
  const deal = getDealById(dealId);
  if (!deal) throw new HttpError(404, 'Сделка не найдена');
  const schedule = getDealScheduleById(dealId, scheduleId);
  if (!schedule) throw new HttpError(404, 'График не найден');

  const fieldErrors = {};
  const params = validateDealScheduleFields(schedule, fieldErrors, { required: true });
  if (Object.keys(fieldErrors).length > 0) {
    throw new HttpError(422, 'Параметры графика не заполнены', fieldErrors);
  }

  const pdf = await renderDealSchedulePdf({
    schedule: buildDealSchedule(dealScheduleParams(schedule)),
    deal,
  });
  sendPdf(res, pdf, dealScheduleFileName(schedule.number, new Date(schedule.created_at)), download);
}

/** Документы сделки: список без содержимого. */
function handleListDealDocuments(res, dealId) {
  const deal = getDealById(dealId);
  if (!deal) throw new HttpError(404, 'Сделка не найдена');
  sendJson(res, 200, { items: listDealDocuments(dealId) });
}

/** Скачивание документа сделки: файл отдаётся вложением. */
function handleDealDocumentPdf(res, dealId, documentId) {
  const deal = getDealById(dealId);
  if (!deal) throw new HttpError(404, 'Сделка не найдена');
  const document = getDealDocumentById(documentId);
  if (!document || document.deal_id !== dealId) throw new HttpError(404, 'Документ не найден');
  const content = getDealDocumentContent(documentId);
  if (!content) throw new HttpError(404, 'Документ не найден');
  // Имя файла с номером версии, если документов этого вида несколько.
  const total = countDealDocuments(dealId, document.kind);
  sendPdf(
    res,
    content,
    dealDocumentFileName(document.name, deal.title, document.version, total),
    true,
  );
}

/**
 * Обновление сделки. Тип CRM не меняется, поэтому статус проверяется по столбцам
 * уже выбранной CRM; проверки полей — те же, что при создании.
 */
async function handleUpdateDeal(req, res, id, actorUserId = null) {
  const existing = getDealById(id);
  if (!existing) throw new HttpError(404, 'Сделка не найдена');

  const body = await readJsonBody(req);
  const validation = validateDealUpdatePayload(body, dealValidationDeps(), existing.crm_type);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }

  // Перевод на этап «Комитет» возможен только при действующем графике.
  assertCommitteeStageAllowed(id, existing.crm_type, validation.data.status);
  // Пока комитет на рассмотрении, сделка только для просмотра: исключения —
  // перевод в «Проиграна» и подготовка параметров графика к пересмотру.
  assertCommitteeReviewLock(existing, validation.data.status, validation.data);
  // «Подготовка документов», «Отгрузка» и «Выиграна» — только после одобрения
  // комитета: без него переход отклоняется.
  assertCommitteeApprovalForMove(existing, validation.data.status);
  // Пока комитет не принял решение, следующие этапы недоступны.
  assertCommitteeDecisionForMove(existing, validation.data.status);

  const updated = updateDeal(id, validation.data, { userId: getCurrentUserId() });
  if (!updated) throw new HttpError(404, 'Сделка не найдена');
  // Переход на этап «Комитет»: новая запись комитета со снимком данных сделки.
  maybeCreateCommittee(existing, updated, actorUserId);
  // Переход на этап «Подготовка документов»: формируется «Договор лизинга».
  const leaseContract = await ensureDealLeaseContract(updated, {
    beforeStatus: existing.status,
    actorUserId,
  });
  sendJson(res, 200, { ...updated, lease_contract: leaseContract });
}

/** Список справочников: интерфейс рисует их универсально, без отдельного кода. */
function handleListDictionaries(res) {
  sendJson(res, 200, { items: listDictionaries() });
}

/** Значения справочника по коду. `includeInactive` нужен карточке сделки. */
function handleListDictionaryValues(url, res, code) {
  const dictionary = getDictionaryByCode(code);
  if (!dictionary) throw new HttpError(404, 'Справочник не найден');
  const includeInactive = url.searchParams.get('includeInactive') === 'true';
  sendJson(res, 200, {
    dictionary,
    items: listDictionaryValues(dictionary.id, { includeInactive }),
  });
}

/** Добавление значения справочника. */
async function handleCreateDictionaryValue(req, res, code) {
  const dictionary = getDictionaryByCode(code);
  if (!dictionary) throw new HttpError(404, 'Справочник не найден');
  const body = await readJsonBody(req);
  const validation = validateDictionaryValue(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  sendJson(res, 201, createDictionaryValue(dictionary.id, validation.data.value));
}

/** Переименование значения справочника. */
async function handleRenameDictionaryValue(req, res, code, id) {
  const dictionary = getDictionaryByCode(code);
  if (!dictionary) throw new HttpError(404, 'Справочник не найден');
  const body = await readJsonBody(req);
  const validation = validateDictionaryValue(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  if (!renameDictionaryValue(dictionary.id, id, validation.data.value)) {
    throw new HttpError(404, 'Значение не найдено');
  }
  sendJson(res, 200, { id, value: validation.data.value, is_active: true });
}

/** Удаление значения — деактивация: старые сделки продолжают его показывать. */
function handleDeleteDictionaryValue(res, code, id) {
  const dictionary = getDictionaryByCode(code);
  if (!dictionary) throw new HttpError(404, 'Справочник не найден');
  if (!deactivateDictionaryValue(dictionary.id, id)) {
    throw new HttpError(404, 'Значение не найдено');
  }
  sendJson(res, 200, { id, is_active: false });
}

/** Справочник марок предмета лизинга: список с поиском по части наименования. */
function handleListVehicleMarks(url, res) {
  sendJson(res, 200, {
    items: listVehicleMarks({ search: url.searchParams.get('search') ?? '' }),
  });
}

/** Модели выбранной марки: список с поиском; неизвестная марка — 404. */
function handleListVehicleModels(url, res, markId) {
  if (!getVehicleMark(markId)) throw new HttpError(404, 'Марка не найдена');
  sendJson(res, 200, {
    items: listVehicleModels(markId, { search: url.searchParams.get('search') ?? '' }),
  });
}

/** Добавление марки: наименование уникально без учёта регистра. */
async function handleCreateVehicleMark(req, res) {
  const body = await readJsonBody(req);
  const validation = validateVehicleName(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  if (vehicleMarkNameTaken(validation.data.name)) {
    throw new HttpError(422, 'Проверьте заполнение полей', { name: 'Такая марка уже есть' });
  }
  sendJson(res, 201, createVehicleMark(validation.data.name));
}

/** Переименование марки. */
async function handleRenameVehicleMark(req, res, id) {
  if (!getVehicleMark(id)) throw new HttpError(404, 'Марка не найдена');
  const body = await readJsonBody(req);
  const validation = validateVehicleName(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  if (vehicleMarkNameTaken(validation.data.name, id)) {
    throw new HttpError(422, 'Проверьте заполнение полей', { name: 'Такая марка уже есть' });
  }
  renameVehicleMark(id, validation.data.name);
  sendJson(res, 200, { id, name: validation.data.name });
}

/** Удаление марки: только пока она не использована ни в одной сделке. */
function handleDeleteVehicleMark(res, id) {
  if (!getVehicleMark(id)) throw new HttpError(404, 'Марка не найдена');
  if (vehicleMarkUsedByDeals(id)) throw new HttpError(409, 'Используется в сделках');
  deleteVehicleMark(id);
  sendJson(res, 200, { id });
}

/** Добавление модели к марке: наименование уникально в пределах марки. */
async function handleCreateVehicleModel(req, res, markId) {
  if (!getVehicleMark(markId)) throw new HttpError(404, 'Марка не найдена');
  const body = await readJsonBody(req);
  const validation = validateVehicleName(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  if (vehicleModelNameTaken(markId, validation.data.name)) {
    throw new HttpError(422, 'Проверьте заполнение полей', { name: 'Такая модель уже есть' });
  }
  sendJson(res, 201, createVehicleModel(markId, validation.data.name));
}

/** Переименование модели. */
async function handleRenameVehicleModel(req, res, id) {
  const model = getVehicleModel(id);
  if (!model) throw new HttpError(404, 'Модель не найдена');
  const body = await readJsonBody(req);
  const validation = validateVehicleName(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  if (vehicleModelNameTaken(model.mark_id, validation.data.name, id)) {
    throw new HttpError(422, 'Проверьте заполнение полей', { name: 'Такая модель уже есть' });
  }
  renameVehicleModel(id, validation.data.name);
  sendJson(res, 200, { id, mark_id: model.mark_id, name: validation.data.name });
}

/** Удаление модели: только пока она не использована ни в одной сделке. */
function handleDeleteVehicleModel(res, id) {
  if (!getVehicleModel(id)) throw new HttpError(404, 'Модель не найдена');
  if (vehicleModelUsedByDeals(id)) throw new HttpError(409, 'Используется в сделках');
  deleteVehicleModel(id);
  sendJson(res, 200, { id });
}

/**
 * Этап «Комитет» без действующего графика недоступен: сделка не переводится,
 * ошибка показывается у поля «Статус» карточки сделки.
 */
function assertCommitteeStageAllowed(dealId, crmType, status) {
  const stage = dealCommitteeStage(crmType);
  if (!stage || status !== stage) return;
  if (dealId && activeDealSchedule(dealId)) return;
  throw new HttpError(422, 'Проверьте заполнение полей', {
    status: 'Для этапа «Комитет» нужен действующий график',
  });
}

/**
 * Комитет на рассмотрении: сделка доступна только для просмотра. Любые
 * изменения полей и этапа отклоняются; перевод в «Проиграна» остаётся
 * разрешённым. Исключение — параметры графика: стоимость предмета лизинга и
 * условия можно подготовить к пересмотру комитета.
 */
function assertCommitteeReviewLock(existing, nextStatus, data = null) {
  const stage = dealCommitteeStage(existing.crm_type);
  if (!stage || existing.status !== stage) return;
  if (nextStatus === dealLossStatus(existing.crm_type)) return;
  if (dealCommitteeOnReview(existing.id)) {
    if (data && onlyScheduleFieldsChanged(existing, data)) return;
    throw new HttpError(409, 'Комитет ещё не принял решение: сделка доступна только для просмотра');
  }
}

/** Поля сделки, которые нельзя менять при комитете на рассмотрении. */
const DEAL_LOCKED_FIELDS = [
  'title',
  'client_id',
  'manager_user_id',
  'status',
  'comment',
  'potential',
  'supplier_id',
  'channel_value_id',
  'loss_reason_value_id',
  'lease_item_mark_id',
  'lease_item_model_id',
  'lease_item_year',
  'lease_item_mileage',
  'lease_item_unknown',
];

/** Изменяются только параметры графика (стоимость, срок, ставка, аванс, НДС). */
function onlyScheduleFieldsChanged(existing, data) {
  return DEAL_LOCKED_FIELDS.every(
    (field) => String(existing[field] ?? '') === String(data[field] ?? ''),
  );
}

/**
 * Переход на «Подготовку документов», «Отгрузку» и «Выиграна» возможен только
 * после одобрения комитета: если сделка проходила комитет, а его итог не
 * одобрен, переход отклоняется. Сделки без комитетов правило не ограничивает.
 */
function assertCommitteeApprovalForMove(existing, nextStatus) {
  if (nextStatus === existing.status) return;
  // У CRM без этапа «Комитет» согласование не предусмотрено.
  if (!dealCommitteeStage(existing.crm_type)) return;
  if (!dealCommitteeApprovalRequired(existing.crm_type, nextStatus)) return;
  const last = lastDealCommitteeStatus(existing.id);
  if (last === null) return;
  // Предмет лизинга должен быть указан: отметка «неизвестен» не считается.
  if (!dealLeaseItemFilled(existing)) {
    throw new HttpError(409, 'Для перехода заполните предмет лизинга');
  }
  if (last === COMMITTEE_STATUS_APPROVED || last === COMMITTEE_STATUS_CONDITIONS) return;
  throw new HttpError(409, 'Переход возможен только после одобрения комитета');
}

/**
 * Переход дальше этапа «Комитет» возможен только после принятого итога: пока
 * последний комитет сделки «На рассмотрении», следующий этап отклоняется.
 * Возврат на прежние этапы и перевод в «Проиграна» вручную не ограничены.
 */
function assertCommitteeDecisionForMove(existing, nextStatus) {
  const stage = dealCommitteeStage(existing.crm_type);
  if (!stage || existing.status !== stage || nextStatus === stage) return;
  const columns = DEAL_CRM_COLUMNS[existing.crm_type] ?? [];
  const stageIndex = columns.indexOf(stage);
  const nextIndex = columns.indexOf(nextStatus);
  // Назад, на тот же этап или в «Проиграна» вручную — переход разрешён.
  if (nextIndex < 0 || nextIndex <= stageIndex) return;
  if (nextStatus === dealLossStatus(existing.crm_type)) return;
  if (dealCommitteePending(existing.id)) {
    throw new HttpError(409, 'Комитет ещё не принял решение');
  }
}

/**
 * Переход сделки на этап «Комитет»: создаётся новая запись комитета со снимком
 * данных клиента, действующего графика, инициатора и состава голосующих.
 * Правка других полей записи не создаёт; повторный переход создаёт новую.
 */
function maybeCreateCommittee(before, after, actorUserId) {
  const stage = dealCommitteeStage(after.crm_type);
  if (!stage || after.status !== stage || before?.status === stage) return null;
  return createCommitteeForDeal(after, { userId: actorUserId });
}

/**
 * Формирование «Договора лизинга» при переходе сделки на этап «Подготовка
 * документов» — единая точка для любого способа смены статуса (карточка,
 * канбан, автоматический перевод после одобрения комитета). Если у сделки нет
 * действующего графика, документ не формируется, но статус уже изменён:
 * пользователю возвращается причина, чтобы он увидел сообщение.
 *
 * @returns {Promise<{ created: boolean, reason: string|null, document: object|null }|null>}
 *   null — перехода на этот этап не было
 */
async function ensureDealLeaseContract(deal, { beforeStatus = null, actorUserId = null } = {}) {
  const stage = dealStatusByTitle(deal.crm_type, DEAL_DOCS_STAGE_TITLE);
  if (!stage || deal.status !== stage || beforeStatus === stage) return null;

  const schedule = activeDealSchedule(deal.id);
  if (!schedule) return { created: false, reason: 'no_schedule', document: null };

  const client = getClientById(deal.client_id);
  const formedAt = new Date().toISOString();
  const pdf = await renderDealContractPdf({
    deal,
    client,
    schedule: buildDealSchedule(dealScheduleParams(schedule)),
    formedAt,
  });
  const document = createDealDocument({
    dealId: deal.id,
    kind: DEAL_DOCUMENT_LEASE_CONTRACT,
    name: DEAL_DOCUMENT_LEASE_CONTRACT_NAME,
    fileName: dealDocumentFileName(DEAL_DOCUMENT_LEASE_CONTRACT_NAME, deal.title, 1, 1),
    content: pdf,
    userId: actorUserId,
  });
  return { created: true, reason: null, document };
}

/** Участники комитета: список справочника и замены участников. */
function handleListCommitteeMembers(res) {
  sendJson(res, 200, { items: listCommitteeMembers(), substitutions: listCommitteeSubstitutions() });
}

/** Журнал справочника «Комитет»: добавление участников, замены и их отмена. */
function handleCommitteeLog(url, res) {
  const limit = Number.parseInt(url.searchParams.get('limit') ?? '', 10);
  sendJson(res, 200, {
    items: listCommitteeMemberLog({
      limit: Number.isFinite(limit) && limit > 0 ? limit : undefined,
    }),
  });
}

/** Добавление участника комитета: пользователь обязателен, период необязателен. */
async function handleCreateCommitteeMember(req, res, actorUserId = null) {
  const body = await readJsonBody(req);
  const validation = validateCommitteeMemberPayload(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  if (!isResponsibleSelectable(validation.data.user_id)) {
    throw new HttpError(422, 'Проверьте заполнение полей', { user_id: 'Пользователь не найден' });
  }
  if (findCommitteeMemberByUser(validation.data.user_id)) {
    throw new HttpError(422, 'Проверьте заполнение полей', {
      user_id: 'Этот пользователь уже в списке',
    });
  }
  sendJson(
    res,
    201,
    createCommitteeMember(
      {
        userId: validation.data.user_id,
        startsAt: validation.data.starts_at,
        endsAt: validation.data.ends_at,
      },
      { actorUserId },
    ),
  );
}

/** Правка периода участия: пользователь записи не меняется. */
async function handleUpdateCommitteeMember(req, res, id) {
  if (!getCommitteeMemberById(id)) throw new HttpError(404, 'Участник не найден');
  const body = await readJsonBody(req);
  const validation = validateCommitteeMemberPayload(body, { partial: true });
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const member = updateCommitteeMember(id, {
    startsAt: validation.data.starts_at,
    endsAt: validation.data.ends_at,
  });
  if (!member) throw new HttpError(404, 'Участник не найден');
  sendJson(res, 200, member);
}

function handleDeleteCommitteeMember(res, id, actorUserId) {
  if (!deleteCommitteeMember(id, { actorUserId })) {
    throw new HttpError(404, 'Участник не найден');
  }
  sendJson(res, 200, { status: 'ok' });
}

/**
 * Новая замена участника: заменяемый должен быть в списке комитета, заменяющий
 * — существующим пользователем, сроки замен одного участника не пересекаются.
 */
async function handleCreateCommitteeSubstitution(req, res, actorUserId) {
  const body = await readJsonBody(req);
  const validation = validateCommitteeSubstitutionPayload(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  assertSubstitutionTargets(validation.data);
  assertSubstitutionPeriodFree({
    replacedUserId: validation.data.replaced_user_id,
    startsAt: validation.data.starts_at,
    endsAt: validation.data.ends_at,
  });
  sendJson(
    res,
    201,
    createCommitteeSubstitution(
      {
        replacedUserId: validation.data.replaced_user_id,
        substituteUserId: validation.data.substitute_user_id,
        startsAt: validation.data.starts_at,
        endsAt: validation.data.ends_at,
      },
      { actorUserId },
    ),
  );
}

/** Правка замены: пользователь записи не меняется, срок и заменяющий — можно. */
async function handleUpdateCommitteeSubstitution(req, res, id, actorUserId) {
  const existing = getCommitteeSubstitutionById(id);
  if (!existing) throw new HttpError(404, 'Замена не найдена');

  const body = await readJsonBody(req);
  const validation = validateCommitteeSubstitutionPayload(body, { partial: true });
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  assertSubstitutionTargets({ ...validation.data, replaced_user_id: existing.replaced_user_id });
  assertSubstitutionPeriodFree({
    replacedUserId: existing.replaced_user_id,
    startsAt: validation.data.starts_at,
    endsAt: validation.data.ends_at,
    excludeId: id,
  });

  const result = updateCommitteeSubstitution(
    id,
    {
      substituteUserId: validation.data.substitute_user_id,
      startsAt: validation.data.starts_at,
      endsAt: validation.data.ends_at,
    },
    { actorUserId },
  );
  if (result.status === 'not_found') throw new HttpError(404, 'Замена не найдена');
  sendJson(res, 200, result.substitution);
}

/** Отмена замены: подмена перестаёт действовать сразу. */
function handleDeleteCommitteeSubstitution(res, id, actorUserId) {
  const result = deleteCommitteeSubstitution(id, { actorUserId });
  if (result.status === 'not_found') throw new HttpError(404, 'Замена не найдена');
  sendJson(res, 200, { status: 'ok' });
}

/** Проверяет участников замены: заменяемый — из списка, заменяющий существует. */
function assertSubstitutionTargets({ replaced_user_id: replacedUserId, substitute_user_id: substituteUserId }) {
  if (!findCommitteeMemberByUser(replacedUserId)) {
    throw new HttpError(422, 'Проверьте заполнение полей', {
      replaced_user_id: 'Пользователь не в списке комитета',
    });
  }
  if (!isResponsibleSelectable(substituteUserId)) {
    throw new HttpError(422, 'Проверьте заполнение полей', {
      substitute_user_id: 'Пользователь не найден',
    });
  }
}

/** Проверяет, что на этот срок у участника ещё нет замены. */
function assertSubstitutionPeriodFree({ replacedUserId, startsAt, endsAt, excludeId = null }) {
  const overlap = findOverlappingSubstitution({
    replacedUserId,
    startsAt,
    endsAt,
    excludeId,
  });
  if (overlap) {
    throw new HttpError(422, 'Проверьте заполнение полей', {
      starts_at: 'На этот срок уже есть замена',
    });
  }
}

/**
 * Идентификаторы инициаторов из параметров отбора: `initiator=id1,id2`.
 * Пустой список означает «все инициаторы» — отбор не применяется.
 */
function readInitiatorIds(url) {
  return url.searchParams
    .getAll('initiator')
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter((value) => value !== '' && value !== 'all');
}

/** Список комитетов: отбор по дате, инициатору и статусу, поиск по тексту. */
function handleListCommittees(url, res, actorUserId) {
  sendJson(res, 200, {
    items: listCommittees(
      {
        search: url.searchParams.get('search') ?? '',
        dateFrom: (url.searchParams.get('dateFrom') ?? '').trim(),
        dateTo: (url.searchParams.get('dateTo') ?? '').trim(),
        initiator: readInitiatorIds(url),
        status: (url.searchParams.get('status') ?? '').trim(),
      },
      { userId: actorUserId },
    ),
  });
}

/**
 * Карточка комитета для ответа: чат участников скрыт от инициатора, счётчики
 * новых сообщений считаются по пользователю.
 */
function committeePayload(committee, actorUserId) {
  const access = committeeAccess(committee, actorUserId);
  return {
    ...committee,
    messages: {
      members: access.can_view_members_chat ? committee.messages.members : [],
      general: committee.messages.general,
    },
    unread: {
      members: access.can_view_members_chat
        ? committeeChatUnread(committee.id, COMMITTEE_CHAT_MEMBERS, actorUserId)
        : 0,
      general: committeeChatUnread(committee.id, COMMITTEE_CHAT_GENERAL, actorUserId),
    },
    // Чат открывается на первом непрочитанном сообщении.
    unread_message_ids: {
      members: access.can_view_members_chat
        ? listCommitteeUnreadMessageIds(committee.id, COMMITTEE_CHAT_MEMBERS, actorUserId)
        : [],
      general: listCommitteeUnreadMessageIds(committee.id, COMMITTEE_CHAT_GENERAL, actorUserId),
    },
    access,
    // Свой голос участника: форма голосования предзаполняется им.
    my_vote: committee.votes.find((vote) => vote.user_id === actorUserId) ?? null,
  };
}

/** Карточка комитета: доступ открыт только участникам комитета. */
function handleGetCommittee(res, id, actorUserId) {
  const committee = getCommitteeById(id);
  if (!committee) throw new HttpError(404, 'Комитет не найден');
  if (!committeeAccess(committee, actorUserId).can_view) {
    throw new HttpError(403, 'Комитет доступен только его участникам');
  }
  sendJson(res, 200, committeePayload(committee, actorUserId));
}

/**
 * Отметка прочитанными показанных сообщений: клиент присылает те, что попали
 * в зону отображения, — непоказанные остаются непрочитанными.
 */
async function handleCommitteeChatRead(req, res, id, actorUserId) {
  const committee = getCommitteeById(id);
  if (!committee) throw new HttpError(404, 'Комитет не найден');

  const body = await readJsonBody(req);
  const chat = typeof body.chat === 'string' ? body.chat.trim() : '';
  if (!COMMITTEE_CHATS.includes(chat)) {
    throw new HttpError(422, 'Проверьте заполнение полей', { chat: 'Неизвестный чат' });
  }

  const access = committeeAccess(committee, actorUserId);
  if (!access.can_view) throw new HttpError(403, 'Комитет доступен только его участникам');
  if (chat === COMMITTEE_CHAT_MEMBERS && !access.can_view_members_chat) {
    throw new HttpError(403, 'Чат участников комитета недоступен');
  }

  const messageIds = Array.isArray(body.message_ids) ? body.message_ids : [];
  const unread = markCommitteeMessagesRead(id, chat, messageIds, actorUserId);
  sendJson(res, 200, { chat, unread });
}

/** Голос участника: только участники комитета и только до принятого итога. */
async function handleCommitteeVote(req, res, id, actorUserId) {
  const body = await readJsonBody(req);
  const validation = validateCommitteeVotePayload(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const result = castCommitteeVote(id, {
    userId: actorUserId,
    decision: validation.data.decision,
    conditions: validation.data.conditions,
  });
  if (result.status === 'not_found') throw new HttpError(404, 'Комитет не найден');
  if (result.status === 'forbidden') {
    throw new HttpError(403, 'Голосовать могут только участники комитета');
  }
  if (result.status === 'decided') throw new HttpError(409, 'Итог комитета уже принят');
  // Одобрение переводит сделку на «Подготовку документов»: договор формируется
  // автоматически, тем же серверным кодом, что и при ручной смене статуса.
  if (result.decided) {
    const deal = getDealById(result.committee.deal_id);
    if (deal) {
      await ensureDealLeaseContract(deal, {
        beforeStatus: dealCommitteeStage(deal.crm_type),
        actorUserId,
      });
    }
  }
  sendJson(res, 200, committeePayload(result.committee, actorUserId));
}

/** Сообщение чата: в чат участников пишут только участники, в общий — ещё инициатор. */
async function handleCommitteeMessage(req, res, id, actorUserId) {
  const body = await readJsonBody(req);
  const validation = validateCommitteeMessagePayload(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const result = createCommitteeMessage(id, {
    userId: actorUserId,
    chat: validation.data.chat,
    body: validation.data.body,
  });
  if (result.status === 'not_found') throw new HttpError(404, 'Комитет не найден');
  if (result.status === 'forbidden') {
    throw new HttpError(403, 'В этот чат пишут только участники комитета');
  }
  if (result.status === 'decided') {
    throw new HttpError(409, 'После итога комитета переписка доступна только для чтения');
  }
  sendJson(res, 201, result.message);
}

export async function handleApiRequest(req, res, url) {
  const { pathname } = url;
  if (!pathname.startsWith('/api/')) return false;

  try {
    if (pathname === '/api/health') {
      getDb();
      sendJson(res, 200, { status: 'ok' });
      return true;
    }
    if (pathname === '/api/auth/login' && req.method === 'POST') {
      await handleLogin(req, res);
      return true;
    }
    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      handleLogout(req, res);
      return true;
    }
    if (pathname === '/api/auth/me' && req.method === 'GET') {
      handleCurrentUser(req, res);
      return true;
    }
    // Остальные запросы API требуют активной сессии: без неё — 401.
    // Текущий пользователь нужен модулю «Комитет»: голоса и чаты привязаны к нему.
    const sessionUser = findSessionUser(readSessionToken(req));
    if (!sessionUser) {
      throw new HttpError(401, 'Требуется авторизация');
    }
    if (pathname === '/api/users' && req.method === 'GET') {
      handleListUsers(url, res);
      return true;
    }

    // Service Desk: направления и шаблоны справочников.
    if (SD_DIRECTIONS_PATTERN.test(pathname)) {
      if (req.method === 'GET') {
        handleListServiceDeskDirections(url, res, sessionUser.id);
        return true;
      }
      if (req.method === 'POST') {
        await handleCreateServiceDeskDirection(req, res, sessionUser.id);
        return true;
      }
    }

    // Service Desk: справочник типов запросов (порядок — до шаблона с id).
    if (SD_REQUEST_TYPES_PATTERN.test(pathname)) {
      if (req.method === 'GET') {
        handleListServiceDeskRequestTypes(url, res, sessionUser.id);
        return true;
      }
      if (req.method === 'POST') {
        await handleCreateServiceDeskRequestType(req, res, sessionUser.id);
        return true;
      }
    }

    if (SD_REQUEST_TYPE_ORDER_PATTERN.test(pathname) && req.method === 'POST') {
      await handleReorderServiceDeskRequestTypes(req, res, sessionUser.id);
      return true;
    }

    const sdRequestTypeItemMatch = SD_REQUEST_TYPE_ITEM_PATTERN.exec(pathname);
    if (sdRequestTypeItemMatch && req.method === 'PATCH') {
      await handleUpdateServiceDeskRequestType(
        req,
        res,
        decodeURIComponent(sdRequestTypeItemMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    if (sdRequestTypeItemMatch && req.method === 'DELETE') {
      handleDeleteServiceDeskRequestType(
        res,
        decodeURIComponent(sdRequestTypeItemMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    // Service Desk: страница типа — SLA и статусы.
    if (sdRequestTypeItemMatch && req.method === 'GET') {
      handleGetServiceDeskRequestType(
        res,
        decodeURIComponent(sdRequestTypeItemMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    const sdTypeSlaMatch = SD_REQUEST_TYPE_SLA_PATTERN.exec(pathname);
    if (sdTypeSlaMatch && req.method === 'PATCH') {
      await handleUpdateServiceDeskTypeSla(
        req,
        res,
        decodeURIComponent(sdTypeSlaMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    const sdTypeStatusesOrderMatch = SD_TYPE_STATUSES_ORDER_PATTERN.exec(pathname);
    if (sdTypeStatusesOrderMatch && req.method === 'POST') {
      await handleReorderServiceDeskStatuses(
        req,
        res,
        decodeURIComponent(sdTypeStatusesOrderMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    const sdTypeStatusesMatch = SD_TYPE_STATUSES_PATTERN.exec(pathname);
    if (sdTypeStatusesMatch && req.method === 'POST') {
      await handleCreateServiceDeskStatus(
        req,
        res,
        decodeURIComponent(sdTypeStatusesMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    const sdStatusItemMatch = SD_STATUS_ITEM_PATTERN.exec(pathname);
    if (sdStatusItemMatch && req.method === 'PATCH') {
      await handleUpdateServiceDeskStatus(
        req,
        res,
        decodeURIComponent(sdStatusItemMatch[1]),
        sessionUser.id,
      );
      return true;
    }
    if (sdStatusItemMatch && req.method === 'DELETE') {
      handleDeleteServiceDeskStatus(res, decodeURIComponent(sdStatusItemMatch[1]), sessionUser.id);
      return true;
    }

    // Service Desk: рабочий календарь.
    if (SD_CALENDAR_PATTERN.test(pathname)) {
      if (req.method === 'GET') {
        handleGetServiceDeskCalendar(url, res, sessionUser.id);
        return true;
      }
      if (req.method === 'PATCH') {
        await handleUpdateServiceDeskCalendar(req, res, sessionUser.id);
        return true;
      }
    }

    if (SD_CALENDAR_EXCEPTIONS_PATTERN.test(pathname) && req.method === 'POST') {
      await handleCreateServiceDeskCalendarException(req, res, sessionUser.id);
      return true;
    }

    const sdCalendarExceptionMatch = SD_CALENDAR_EXCEPTION_ITEM_PATTERN.exec(pathname);
    if (sdCalendarExceptionMatch && req.method === 'PATCH') {
      await handleUpdateServiceDeskCalendarException(
        req,
        res,
        decodeURIComponent(sdCalendarExceptionMatch[1]),
        sessionUser.id,
      );
      return true;
    }
    if (sdCalendarExceptionMatch && req.method === 'DELETE') {
      handleDeleteServiceDeskCalendarException(
        res,
        decodeURIComponent(sdCalendarExceptionMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    if (SD_DIRECTION_ORDER_PATTERN.test(pathname) && req.method === 'POST') {
      await handleReorderServiceDeskDirections(req, res, sessionUser.id);
      return true;
    }

    const sdTemplateOrderMatch = SD_TEMPLATE_ORDER_PATTERN.exec(pathname);
    if (sdTemplateOrderMatch && req.method === 'POST') {
      await handleReorderServiceDeskTemplates(
        req,
        res,
        decodeURIComponent(sdTemplateOrderMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    const sdDirectionTemplatesMatch = SD_DIRECTION_TEMPLATES_PATTERN.exec(pathname);
    if (sdDirectionTemplatesMatch && req.method === 'POST') {
      await handleCreateServiceDeskTemplate(
        req,
        res,
        decodeURIComponent(sdDirectionTemplatesMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    const sdTemplateItemMatch = SD_TEMPLATE_ITEM_PATTERN.exec(pathname);
    if (sdTemplateItemMatch && req.method === 'PATCH') {
      await handleUpdateServiceDeskTemplate(
        req,
        res,
        decodeURIComponent(sdTemplateItemMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    if (sdTemplateItemMatch && req.method === 'DELETE') {
      handleDeleteServiceDeskTemplate(
        res,
        decodeURIComponent(sdTemplateItemMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    const sdDirectionItemMatch = SD_DIRECTION_ITEM_PATTERN.exec(pathname);
    if (sdDirectionItemMatch && req.method === 'PATCH') {
      await handleUpdateServiceDeskDirection(
        req,
        res,
        decodeURIComponent(sdDirectionItemMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    if (sdDirectionItemMatch && req.method === 'DELETE') {
      handleDeleteServiceDeskDirection(
        res,
        decodeURIComponent(sdDirectionItemMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    // Service Desk: заявки и вложения.
    if (SD_REQUESTS_PATTERN.test(pathname)) {
      if (req.method === 'GET') {
        handleListServiceDeskRequests(url, res, sessionUser.id);
        return true;
      }
      if (req.method === 'POST') {
        await handleCreateServiceDeskRequest(req, res, sessionUser.id);
        return true;
      }
    }

    if (SD_REQUESTS_NEW_COUNT_PATTERN.test(pathname) && req.method === 'GET') {
      handleServiceDeskNewRequestsCount(res, sessionUser.id);
      return true;
    }

    if (SD_STATUSES_PATTERN.test(pathname) && req.method === 'GET') {
      handleListServiceDeskStatuses(res);
      return true;
    }

    // Service Desk: проекты заявок.
    if (SD_PROJECTS_PATTERN.test(pathname)) {
      if (req.method === 'GET') {
        handleListServiceDeskProjects(res, sessionUser.id);
        return true;
      }
      if (req.method === 'POST') {
        await handleCreateServiceDeskProject(req, res, sessionUser.id);
        return true;
      }
    }

    const sdProjectItemMatch = SD_PROJECT_ITEM_PATTERN.exec(pathname);
    if (sdProjectItemMatch && req.method === 'GET') {
      handleGetServiceDeskProject(res, decodeURIComponent(sdProjectItemMatch[1]), sessionUser.id);
      return true;
    }

    const sdRequestFileMatch = SD_REQUEST_FILE_PATTERN.exec(pathname);
    if (sdRequestFileMatch && req.method === 'GET') {
      handleServiceDeskRequestFile(
        res,
        decodeURIComponent(sdRequestFileMatch[1]),
        sessionUser.id,
        url.searchParams.get('download') === '1',
      );
      return true;
    }

    const sdRequestFilesMatch = SD_REQUEST_FILES_PATTERN.exec(pathname);
    if (sdRequestFilesMatch && req.method === 'POST') {
      await handleAddServiceDeskRequestFiles(
        req,
        res,
        decodeURIComponent(sdRequestFilesMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    const sdRequestObserversMatch = SD_REQUEST_OBSERVERS_PATTERN.exec(pathname);
    if (sdRequestObserversMatch && req.method === 'POST') {
      await handleAddServiceDeskRequestObservers(
        req,
        res,
        decodeURIComponent(sdRequestObserversMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    const sdRequestObserverItemMatch = SD_REQUEST_OBSERVER_ITEM_PATTERN.exec(pathname);
    if (sdRequestObserverItemMatch && req.method === 'DELETE') {
      handleRemoveServiceDeskRequestObserver(
        res,
        decodeURIComponent(sdRequestObserverItemMatch[1]),
        decodeURIComponent(sdRequestObserverItemMatch[2]),
        sessionUser.id,
      );
      return true;
    }

    const sdRequestMessagesMatch = SD_REQUEST_MESSAGES_PATTERN.exec(pathname);
    if (sdRequestMessagesMatch) {
      const requestId = decodeURIComponent(sdRequestMessagesMatch[1]);
      if (req.method === 'GET') {
        handleListServiceDeskMessages(res, requestId, sessionUser.id);
        return true;
      }
      if (req.method === 'POST') {
        await handleCreateServiceDeskMessage(req, res, requestId, sessionUser.id);
        return true;
      }
    }

    const sdRequestItemMatch = SD_REQUEST_ITEM_PATTERN.exec(pathname);
    if (sdRequestItemMatch && req.method === 'GET') {
      handleGetServiceDeskRequest(res, decodeURIComponent(sdRequestItemMatch[1]), sessionUser.id);
      return true;
    }
    if (sdRequestItemMatch && req.method === 'PATCH') {
      await handlePatchServiceDeskRequest(
        req,
        res,
        decodeURIComponent(sdRequestItemMatch[1]),
        sessionUser.id,
      );
      return true;
    }
    if (pathname === '/api/clients' && req.method === 'GET') {
      handleListClients(url, res);
      return true;
    }
    if (pathname === '/api/clients' && req.method === 'POST') {
      await handleCreateClient(req, res);
      return true;
    }
    // Регистрируется до шаблона /api/clients/{id}, иначе путь приняли бы за id.
    if (pathname === '/api/clients/phone-check' && req.method === 'GET') {
      handlePhoneCheck(url, res);
      return true;
    }

    const clientMatch = CLIENT_ITEM_PATTERN.exec(pathname);
    if (clientMatch) {
      const id = decodeURIComponent(clientMatch[1]);
      if (req.method === 'GET') {
        handleGetClient(id, res);
        return true;
      }
      if (req.method === 'PATCH') {
        await handleUpdateClient(req, res, id);
        return true;
      }
    }

    // Справочники: список, значения, добавление, переименование и удаление.
    if (pathname === '/api/dictionaries' && req.method === 'GET') {
      handleListDictionaries(res);
      return true;
    }

    const dictionaryValuesMatch = DICTIONARY_VALUES_PATTERN.exec(pathname);
    if (dictionaryValuesMatch) {
      const code = decodeURIComponent(dictionaryValuesMatch[1]);
      if (req.method === 'GET') {
        handleListDictionaryValues(url, res, code);
        return true;
      }
      if (req.method === 'POST') {
        await handleCreateDictionaryValue(req, res, code);
        return true;
      }
    }

    const dictionaryValueMatch = DICTIONARY_VALUE_ITEM_PATTERN.exec(pathname);
    if (dictionaryValueMatch) {
      const code = decodeURIComponent(dictionaryValueMatch[1]);
      const valueId = decodeURIComponent(dictionaryValueMatch[2]);
      if (req.method === 'PATCH') {
        await handleRenameDictionaryValue(req, res, code, valueId);
        return true;
      }
      if (req.method === 'DELETE') {
        handleDeleteDictionaryValue(res, code, valueId);
        return true;
      }
    }

    // Справочник марок и моделей предмета лизинга.
    if (VEHICLE_MARKS_PATTERN.test(pathname)) {
      if (req.method === 'GET') {
        handleListVehicleMarks(url, res);
        return true;
      }
      if (req.method === 'POST') {
        await handleCreateVehicleMark(req, res);
        return true;
      }
    }

    const vehicleMarkModelsMatch = VEHICLE_MARK_MODELS_PATTERN.exec(pathname);
    if (vehicleMarkModelsMatch) {
      const markId = decodeURIComponent(vehicleMarkModelsMatch[1]);
      if (req.method === 'GET') {
        handleListVehicleModels(url, res, markId);
        return true;
      }
      if (req.method === 'POST') {
        await handleCreateVehicleModel(req, res, markId);
        return true;
      }
    }

    const vehicleMarkMatch = VEHICLE_MARK_ITEM_PATTERN.exec(pathname);
    if (vehicleMarkMatch) {
      const markId = decodeURIComponent(vehicleMarkMatch[1]);
      if (req.method === 'PATCH') {
        await handleRenameVehicleMark(req, res, markId);
        return true;
      }
      if (req.method === 'DELETE') {
        handleDeleteVehicleMark(res, markId);
        return true;
      }
    }

    const vehicleModelMatch = VEHICLE_MODEL_ITEM_PATTERN.exec(pathname);
    if (vehicleModelMatch) {
      const modelId = decodeURIComponent(vehicleModelMatch[1]);
      if (req.method === 'PATCH') {
        await handleRenameVehicleModel(req, res, modelId);
        return true;
      }
      if (req.method === 'DELETE') {
        handleDeleteVehicleModel(res, modelId);
        return true;
      }
    }

    if (pathname === '/api/suppliers' && req.method === 'GET') {
      handleListSuppliers(url, res);
      return true;
    }
    if (pathname === '/api/suppliers' && req.method === 'POST') {
      await handleCreateSupplier(req, res);
      return true;
    }
    // Проверки дублей регистрируются до шаблона /api/suppliers/{id}.
    if (pathname === '/api/suppliers/unp-check' && req.method === 'GET') {
      handleSupplierUnpCheck(url, res);
      return true;
    }
    if (pathname === '/api/suppliers/phone-check' && req.method === 'GET') {
      handleSupplierPhoneCheck(url, res);
      return true;
    }

    // Контакты поставщика: список и создание. Шаблон со своим сегментом пути.
    const contactsMatch = SUPPLIER_CONTACTS_PATTERN.exec(pathname);
    if (contactsMatch) {
      const supplierId = decodeURIComponent(contactsMatch[1]);
      if (req.method === 'GET') {
        handleListSupplierContacts(supplierId, res);
        return true;
      }
      if (req.method === 'POST') {
        await handleCreateSupplierContact(req, res, supplierId);
        return true;
      }
    }

    const contactMatch = SUPPLIER_CONTACT_ITEM_PATTERN.exec(pathname);
    if (contactMatch && req.method === 'PATCH') {
      await handleUpdateSupplierContact(req, res, decodeURIComponent(contactMatch[1]));
      return true;
    }

    const supplierMatch = SUPPLIER_ITEM_PATTERN.exec(pathname);
    if (supplierMatch) {
      const id = decodeURIComponent(supplierMatch[1]);
      if (req.method === 'GET') {
        handleGetSupplier(id, res);
        return true;
      }
      if (req.method === 'PATCH') {
        await handleUpdateSupplier(req, res, id);
        return true;
      }
    }

    // Задачи: список, раздел «Задачи» и карточка.
    if (pathname === '/api/tasks' && req.method === 'GET') {
      handleListTasks(url, res, sessionUser.id);
      return true;
    }

    if (pathname === '/api/tasks' && req.method === 'POST') {
      await handleCreateTask(req, res, sessionUser.id);
      return true;
    }

    // Блоки «Главной»: отбор по текущему пользователю на сервере.
    if (pathname === '/api/home/tasks' && req.method === 'GET') {
      sendJson(res, 200, { items: homeTasks(sessionUser.id) });
      return true;
    }

    if (pathname === '/api/home/committees' && req.method === 'GET') {
      sendJson(res, 200, homeCommittees(sessionUser.id));
      return true;
    }

    if (pathname === '/api/home/interactions' && req.method === 'GET') {
      const scope = url.searchParams.get('scope') === 'other' ? 'other' : 'today';
      sendJson(res, 200, { items: homeInteractions(sessionUser.id, scope) });
      return true;
    }

    if (pathname === '/api/home/deals' && req.method === 'GET') {
      // Без доступа к CRM блок «Сделки без движения» недоступен.
      const actor = getUserById(sessionUser.id);
      if (!actor || !actor.has_crm_access) {
        throw new HttpError(403, 'Страница CRM недоступна');
      }
      sendJson(res, 200, { items: homeStaleDeals(sessionUser.id) });
      return true;
    }

    // Сделки CRM: список по CRM, создание и просмотр.
    if (pathname === '/api/deals' && req.method === 'GET') {
      handleListDeals(url, res);
      return true;
    }

    if (pathname === '/api/deals' && req.method === 'POST') {
      await handleCreateDeal(req, res, sessionUser.id);
      return true;
    }

    // История сделки и график регистрируются до шаблона /api/deals/{id}.
    const dealHistoryMatch = DEAL_HISTORY_PATTERN.exec(pathname);
    if (dealHistoryMatch && req.method === 'GET') {
      handleDealHistory(url, res, decodeURIComponent(dealHistoryMatch[1]));
      return true;
    }

    const dealCommitteesMatch = DEAL_COMMITTEES_PATTERN.exec(pathname);
    if (dealCommitteesMatch && req.method === 'GET') {
      handleDealCommittees(res, decodeURIComponent(dealCommitteesMatch[1]));
      return true;
    }
    // Перезапуск комитета: новое рассмотрение по свежему снимку сделки.
    if (dealCommitteesMatch && req.method === 'POST') {
      handleRestartDealCommittee(res, decodeURIComponent(dealCommitteesMatch[1]), sessionUser.id);
      return true;
    }

    const dealSchedulePdfMatch = DEAL_SCHEDULE_PDF_PATTERN.exec(pathname);
    if (dealSchedulePdfMatch && req.method === 'GET') {
      await handleDealSchedulePdf(
        res,
        decodeURIComponent(dealSchedulePdfMatch[1]),
        decodeURIComponent(dealSchedulePdfMatch[2]),
        url.searchParams.get('download') === '1',
      );
      return true;
    }

    const dealDocumentsMatch = DEAL_DOCUMENTS_PATTERN.exec(pathname);
    if (dealDocumentsMatch && req.method === 'GET') {
      handleListDealDocuments(res, decodeURIComponent(dealDocumentsMatch[1]));
      return true;
    }

    const dealDocumentPdfMatch = DEAL_DOCUMENT_PDF_PATTERN.exec(pathname);
    if (dealDocumentPdfMatch && req.method === 'GET') {
      handleDealDocumentPdf(
        res,
        decodeURIComponent(dealDocumentPdfMatch[1]),
        decodeURIComponent(dealDocumentPdfMatch[2]),
      );
      return true;
    }

    const dealSchedulesMatch = DEAL_SCHEDULES_PATTERN.exec(pathname);
    if (dealSchedulesMatch && req.method === 'GET') {
      handleListDealSchedules(res, decodeURIComponent(dealSchedulesMatch[1]));
      return true;
    }

    if (dealSchedulesMatch && req.method === 'POST') {
      handleCreateDealSchedule(res, decodeURIComponent(dealSchedulesMatch[1]));
      return true;
    }

    const dealScheduleMatch = DEAL_SCHEDULE_ITEM_PATTERN.exec(pathname);
    if (dealScheduleMatch && req.method === 'GET') {
      handleGetDealSchedule(
        res,
        decodeURIComponent(dealScheduleMatch[1]),
        decodeURIComponent(dealScheduleMatch[2]),
      );
      return true;
    }

    if (dealScheduleMatch && req.method === 'PATCH') {
      handleSetActiveDealSchedule(
        res,
        decodeURIComponent(dealScheduleMatch[1]),
        decodeURIComponent(dealScheduleMatch[2]),
      );
      return true;
    }

    const dealMatch = DEAL_ITEM_PATTERN.exec(pathname);
    if (dealMatch && req.method === 'GET') {
      handleGetDeal(decodeURIComponent(dealMatch[1]), res);
      return true;
    }

    if (dealMatch && req.method === 'PATCH') {
      await handleUpdateDeal(req, res, decodeURIComponent(dealMatch[1]), sessionUser.id);
      return true;
    }

    // Модуль «Комитет»: участники в «Справочнике» и карточки комитетов.
    if (COMMITTEE_MEMBERS_PATTERN.test(pathname)) {
      if (req.method === 'GET') {
        handleListCommitteeMembers(res);
        return true;
      }
      if (req.method === 'POST') {
        await handleCreateCommitteeMember(req, res, sessionUser.id);
        return true;
      }
    }

    const committeeMemberMatch = COMMITTEE_MEMBER_ITEM_PATTERN.exec(pathname);
    if (committeeMemberMatch) {
      const memberId = decodeURIComponent(committeeMemberMatch[1]);
      if (req.method === 'PATCH') {
        await handleUpdateCommitteeMember(req, res, memberId);
        return true;
      }
      if (req.method === 'DELETE') {
        handleDeleteCommitteeMember(res, memberId, sessionUser.id);
        return true;
      }
    }

    // Замены участников и журнал справочника «Комитет».
    if (COMMITTEE_SUBSTITUTIONS_PATTERN.test(pathname)) {
      if (req.method === 'POST') {
        await handleCreateCommitteeSubstitution(req, res, sessionUser.id);
        return true;
      }
    }

    const committeeSubstitutionMatch = COMMITTEE_SUBSTITUTION_ITEM_PATTERN.exec(pathname);
    if (committeeSubstitutionMatch) {
      const substitutionId = decodeURIComponent(committeeSubstitutionMatch[1]);
      if (req.method === 'PATCH') {
        await handleUpdateCommitteeSubstitution(req, res, substitutionId, sessionUser.id);
        return true;
      }
      if (req.method === 'DELETE') {
        handleDeleteCommitteeSubstitution(res, substitutionId, sessionUser.id);
        return true;
      }
    }

    if (COMMITTEE_LOG_PATTERN.test(pathname) && req.method === 'GET') {
      handleCommitteeLog(url, res);
      return true;
    }

    if (pathname === '/api/committees' && req.method === 'GET') {
      handleListCommittees(url, res, sessionUser.id);
      return true;
    }

    // Отметка чата прочитанным регистрируется до шаблона сообщений.
    const committeeReadMatch = COMMITTEE_MESSAGES_READ_PATTERN.exec(pathname);
    if (committeeReadMatch && req.method === 'POST') {
      await handleCommitteeChatRead(
        req,
        res,
        decodeURIComponent(committeeReadMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    // Голос и чаты регистрируются до шаблона /api/committees/{id}.
    const committeeVoteMatch = COMMITTEE_VOTE_PATTERN.exec(pathname);
    if (committeeVoteMatch && req.method === 'POST') {
      await handleCommitteeVote(req, res, decodeURIComponent(committeeVoteMatch[1]), sessionUser.id);
      return true;
    }

    const committeeMessagesMatch = COMMITTEE_MESSAGES_PATTERN.exec(pathname);
    if (committeeMessagesMatch && req.method === 'POST') {
      await handleCommitteeMessage(
        req,
        res,
        decodeURIComponent(committeeMessagesMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    const committeeMatch = COMMITTEE_ITEM_PATTERN.exec(pathname);
    if (committeeMatch && req.method === 'GET') {
      handleGetCommittee(res, decodeURIComponent(committeeMatch[1]), sessionUser.id);
      return true;
    }

    if (pathname === '/api/agenda' && req.method === 'GET') {
      handleListAgenda(url, res, sessionUser.id);
      return true;
    }

    // Журнал задачи регистрируется до шаблона /api/tasks/{id}.
    const taskHistoryMatch = TASK_HISTORY_PATTERN.exec(pathname);
    if (taskHistoryMatch && req.method === 'GET') {
      handleTaskHistory(res, decodeURIComponent(taskHistoryMatch[1]));
      return true;
    }

    const taskCloseMatch = TASK_CLOSE_PATTERN.exec(pathname);
    if (taskCloseMatch && req.method === 'POST') {
      handleCloseTask(res, decodeURIComponent(taskCloseMatch[1]), sessionUser.id);
      return true;
    }

    const taskCancelMatch = TASK_CANCEL_PATTERN.exec(pathname);
    if (taskCancelMatch && req.method === 'POST') {
      handleCancelTask(res, decodeURIComponent(taskCancelMatch[1]), sessionUser.id);
      return true;
    }

    const taskMatch = TASK_ITEM_PATTERN.exec(pathname);
    if (taskMatch && req.method === 'GET') {
      handleGetTask(decodeURIComponent(taskMatch[1]), res);
      return true;
    }

    if (taskMatch && req.method === 'PATCH') {
      await handleUpdateTask(req, res, decodeURIComponent(taskMatch[1]), sessionUser.id);
      return true;
    }

    // «Мои заметки»: стикеры и бэклог текущего пользователя.
    if (pathname === '/api/notes/stickers' && req.method === 'GET') {
      handleListStickers(res);
      return true;
    }

    if (pathname === '/api/notes/stickers' && req.method === 'POST') {
      handleCreateSticker(res);
      return true;
    }

    const stickerMatch = STICKER_ITEM_PATTERN.exec(pathname);
    if (stickerMatch && req.method === 'PATCH') {
      await handleUpdateSticker(req, res, decodeURIComponent(stickerMatch[1]));
      return true;
    }

    if (stickerMatch && req.method === 'DELETE') {
      handleDeleteSticker(res, decodeURIComponent(stickerMatch[1]));
      return true;
    }

    if (pathname === '/api/notes/backlog' && req.method === 'GET') {
      handleListBacklog(url, res);
      return true;
    }

    if (pathname === '/api/notes/backlog' && req.method === 'POST') {
      await handleCreateBacklog(req, res);
      return true;
    }

    const backlogConvertMatch = BACKLOG_CONVERT_PATTERN.exec(pathname);
    if (backlogConvertMatch && req.method === 'POST') {
      await handleConvertBacklog(req, res, decodeURIComponent(backlogConvertMatch[1]));
      return true;
    }

    const backlogMatch = BACKLOG_ITEM_PATTERN.exec(pathname);
    if (backlogMatch && req.method === 'PATCH') {
      await handleUpdateBacklog(req, res, decodeURIComponent(backlogMatch[1]));
      return true;
    }

    if (backlogMatch && req.method === 'DELETE') {
      handleDeleteBacklog(res, decodeURIComponent(backlogMatch[1]));
      return true;
    }

    // Уведомления колокольчика в шапке: только текущий пользователь.
    if (pathname === '/api/notifications' && req.method === 'GET') {
      handleListNotifications(url, res, sessionUser.id);
      return true;
    }

    if (pathname === '/api/notifications/unread-count' && req.method === 'GET') {
      handleNotificationsUnread(res, sessionUser.id);
      return true;
    }

    if (pathname === '/api/notifications/read-all' && req.method === 'POST') {
      handleNotificationsReadAll(res, sessionUser.id);
      return true;
    }

    const notificationReadMatch = NOTIFICATION_READ_PATTERN.exec(pathname);
    if (notificationReadMatch && req.method === 'POST') {
      handleNotificationRead(res, decodeURIComponent(notificationReadMatch[1]), sessionUser.id);
      return true;
    }

    // Напоминания регистрируются до шаблона /api/interactions/{id}.
    if (pathname === '/api/interactions/reminders' && req.method === 'GET') {
      handleListReminders(res, sessionUser.id);
      return true;
    }

    const interactionActionMatch = INTERACTION_ACTION_PATTERN.exec(pathname);
    if (interactionActionMatch && req.method === 'POST') {
      const id = decodeURIComponent(interactionActionMatch[1]);
      const action = interactionActionMatch[2];
      if (action === 'reschedule') {
        await handleRescheduleInteraction(req, res, id);
        return true;
      }
      if (action === 'result') {
        await handleInteractionResult(req, res, id);
        return true;
      }
      if (action === 'cancel') {
        await handleCancelInteraction(req, res, id);
        return true;
      }
      if (action === 'reminder') {
        await handleInteractionReminder(req, res, id);
        return true;
      }
    }

    const interactionMatch = INTERACTION_ITEM_PATTERN.exec(pathname);
    if (interactionMatch) {
      const id = decodeURIComponent(interactionMatch[1]);
      if (req.method === 'GET') {
        handleGetInteraction(id, res);
        return true;
      }
      if (req.method === 'PATCH') {
        await handleUpdateInteraction(req, res, id);
        return true;
      }
    }

    if (pathname === '/api/interactions' && req.method === 'GET') {
      handleListAllInteractions(url, res);
      return true;
    }

    if (pathname === '/api/interactions' && req.method === 'POST') {
      await handleCreateInteraction(req, res);
      return true;
    }

    const clientInteractionsMatch = CLIENT_INTERACTIONS_PATTERN.exec(pathname);
    if (clientInteractionsMatch && req.method === 'GET') {
      handleListInteractions('client', decodeURIComponent(clientInteractionsMatch[1]), url, res);
      return true;
    }

    const supplierInteractionsMatch = SUPPLIER_INTERACTIONS_PATTERN.exec(pathname);
    if (supplierInteractionsMatch && req.method === 'GET') {
      handleListInteractions('supplier', decodeURIComponent(supplierInteractionsMatch[1]), url, res);
      return true;
    }

    throw new HttpError(404, 'Метод API не найден');
  } catch (error) {
    sendError(res, error);
    return true;
  }
}
