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
  SD_CATALOG_KINDS,
  SD_EDITABLE_CATALOG_KINDS,
  SD_SETTING_RISK_THRESHOLD,
  SD_SETTING_WEEKDAYS,
  SD_SETTING_WORKDAY,
  SERVICE_DESK_ROLES,
  catalogItemUsedInOpenTicket,
  catalogTitleTaken,
  createCalendarException,
  createCatalogItem,
  deleteCalendarException,
  findCalendarExceptionByDate,
  getCatalogItem,
  insertJournal,
  listCalendarExceptions,
  listCatalogItems,
  listServiceDeskJournal,
  listServiceDeskUsers,
  listSlaGoals,
  listStatusChains,
  readSetting,
  reorderCatalogItems,
  setServiceDeskRole,
  slaRiskThreshold,
  updateCalendarException,
  updateCatalogItem,
  updateSlaGoal,
  writeSetting,
} from './serviceDeskRepository.mjs';
import { canEditDictionaries, canEditComment, canEditTicketContent, canEditTicketFields, canViewTicket, isFinalStatus, isServiceDeskStaff } from './serviceDeskAccess.mjs';
import {
  validateAttachmentPayload,
  validateCalendarException,
  validateCatalogTitle,
  validateCommentPayload,
  validateProjectPayload,
  validateRiskThreshold,
  validateSlaHours,
  validateStatusPayload,
  validateSubtaskPayload,
  validateTakeToWork,
  validateTicketDue,
  validateTicketCreate,
  validateTicketPatch,
} from './serviceDeskValidation.mjs';
import {
  boardColumns,
  canTakeTicket,
  statusTitle,
} from './serviceDeskWorkflow.mjs';
import {
  canManageSubtasks,
  createSubtask,
  getSubtaskById,
  listSubtasks,
  setSubtaskStatus,
  updateSubtask,
} from './serviceDeskSubtasksRepository.mjs';
import { recalculateTicketsForCalendarChange } from './serviceDeskSlaRepository.mjs';
import {
  notifyAssignment,
  notifyComment,
  notifyInitiatorReply,
  notifyNewTicket,
  notifySlaIssues,
  notifyStatusChange,
} from './serviceDeskNotifications.mjs';
import {
  addTicketObserver,
  changeTicketStatus,
  closeExpiredDoneTickets,
  createAttachment,
  createProject,
  createTicket,
  createTicketComment,
  getAttachmentContent,
  getProjectById,
  getTicketById,
  getTicketComment,
  listAttachments,
  listProjects,
  listTicketComments,
  listTicketHistory,
  listTicketObservers,
  listTickets,
  projectTitleTaken,
  readTicketFilters,
  removeTicketObserver,
  setTicketPlannedDue,
  takeTicketToWork,
  ticketTransitions,
  updateProject,
  updateTicketComment,
  updateTicketFields,
} from './serviceDeskTicketsRepository.mjs';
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

/** Service Desk: пользователи с признаком и отдельный пользователь. */
const SERVICE_DESK_USERS_PATTERN = /^\/api\/service-desk\/users$/;
const SERVICE_DESK_USER_ITEM_PATTERN = /^\/api\/service-desk\/users\/([^/]+)$/;

/** Service Desk: справочники, цели SLA, настройки, календарь и журнал. */
const SD_CATALOGS_PATTERN = /^\/api\/service-desk\/catalogs$/;
const SD_CATALOG_VALUES_PATTERN = /^\/api\/service-desk\/catalogs\/([^/]+)$/;
const SD_CATALOG_ORDER_PATTERN = /^\/api\/service-desk\/catalogs\/([^/]+)\/order$/;
const SD_CATALOG_ITEM_PATTERN = /^\/api\/service-desk\/catalogs\/([^/]+)\/([^/]+)$/;
const SD_SLA_GOAL_PATTERN = /^\/api\/service-desk\/sla-goals\/([^/]+)$/;
const SD_SETTINGS_PATTERN = /^\/api\/service-desk\/settings$/;
const SD_CALENDAR_PATTERN = /^\/api\/service-desk\/calendar-exceptions$/;
const SD_CALENDAR_ITEM_PATTERN = /^\/api\/service-desk\/calendar-exceptions\/([^/]+)$/;
const SD_JOURNAL_PATTERN = /^\/api\/service-desk\/journal$/;

/** Service Desk: заявки, проекты, комментарии, наблюдатели и вложения. */
const SD_TICKETS_PATTERN = /^\/api\/service-desk\/tickets$/;
const SD_TICKET_ITEM_PATTERN = /^\/api\/service-desk\/tickets\/([^/]+)$/;
const SD_TICKET_HISTORY_PATTERN = /^\/api\/service-desk\/tickets\/([^/]+)\/history$/;
const SD_TICKET_COMMENTS_PATTERN = /^\/api\/service-desk\/tickets\/([^/]+)\/comments$/;
const SD_TICKET_OBSERVERS_PATTERN = /^\/api\/service-desk\/tickets\/([^/]+)\/observers$/;
const SD_TICKET_OBSERVER_ITEM_PATTERN = /^\/api\/service-desk\/tickets\/([^/]+)\/observers\/([^/]+)$/;
const SD_TICKET_TAKE_PATTERN = /^\/api\/service-desk\/tickets\/([^/]+)\/take$/;
const SD_TICKET_DUE_PATTERN = /^\/api\/service-desk\/tickets\/([^/]+)\/due$/;
const SD_TICKET_STATUS_PATTERN = /^\/api\/service-desk\/tickets\/([^/]+)\/status$/;
const SD_TICKET_TRANSITIONS_PATTERN = /^\/api\/service-desk\/tickets\/([^/]+)\/transitions$/;
const SD_BOARD_PATTERN = /^\/api\/service-desk\/board$/;

/** Подзадачи заявки и отдельная подзадача. */
const SD_TICKET_SUBTASKS_PATTERN = /^\/api\/service-desk\/tickets\/([^/]+)\/subtasks$/;
const SD_SUBTASK_ITEM_PATTERN = /^\/api\/service-desk\/subtasks\/([^/]+)$/;
const SD_COMMENT_ITEM_PATTERN = /^\/api\/service-desk\/comments\/([^/]+)$/;
const SD_ATTACHMENTS_PATTERN = /^\/api\/service-desk\/attachments$/;
const SD_ATTACHMENT_ITEM_PATTERN = /^\/api\/service-desk\/attachments\/([^/]+)$/;
const SD_PROJECTS_PATTERN = /^\/api\/service-desk\/projects$/;
const SD_PROJECT_ITEM_PATTERN = /^\/api\/service-desk\/projects\/([^/]+)$/;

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

/** Список пользователей с признаком «Service Desk»: только полный доступ. */
function handleListServiceDeskUsers(res, actorUserId) {
  if (!canEditDictionaries(actorUserId)) {
    throw new HttpError(403, 'Нет доступа к настройкам Service Desk');
  }
  sendJson(res, 200, { items: listServiceDeskUsers() });
}

/** Смена признака «Service Desk» пользователя: только полный доступ. */
async function handleUpdateServiceDeskUser(req, res, userId, actorUserId) {
  if (!canEditDictionaries(actorUserId)) {
    throw new HttpError(403, 'Нет доступа к настройкам Service Desk');
  }
  const body = await readJsonBody(req);
  const role = typeof body.sd_role === 'string' ? body.sd_role : '';
  if (!SERVICE_DESK_ROLES.includes(role)) {
    throw new HttpError(422, 'Проверьте заполнение полей', { sd_role: 'Выберите значение' });
  }
  const updated = setServiceDeskRole(userId, role);
  if (!updated) throw new HttpError(404, 'Пользователь не найден');
  sendJson(res, 200, updated);
}

/** Строка из значения тела запроса. */
function serviceDeskText(value) {
  return typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value);
}

/** Изменения настроек Service Desk: только полный доступ. */
function assertServiceDeskSettings(actorUserId) {
  if (!canEditDictionaries(actorUserId)) {
    throw new HttpError(403, 'Нет доступа к настройкам Service Desk');
  }
}

/** Запись изменения настроек в журнал Service Desk. */
function journalServiceDesk({ entity, entityId = null, userId, action, description, changes = [] }) {
  insertJournal(getDb(), { entity, entityId, userId, action, description, changes });
}

/** Справочники Service Desk: значения, цели SLA, настройки и цепочки статусов. */
function handleListServiceDeskCatalogs(res) {
  sendJson(res, 200, {
    ticket_types: listCatalogItems('ticket_type'),
    statuses: listCatalogItems('status'),
    platforms: listCatalogItems('platform'),
    sections: listCatalogItems('section'),
    equipment_kinds: listCatalogItems('equipment_kind'),
    work_kinds: listCatalogItems('work_kind'),
    sla_goals: listSlaGoals(),
    settings: {
      workday: readSetting(SD_SETTING_WORKDAY),
      weekdays: readSetting(SD_SETTING_WEEKDAYS),
      timezone: readSetting('timezone'),
      risk_threshold: slaRiskThreshold(),
    },
    chains: listStatusChains(),
  });
}

/** Добавление значения справочника: доступно только для разделов и модулей. */
async function handleCreateServiceDeskCatalogValue(req, res, kind, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  if (!SD_CATALOG_KINDS.includes(kind)) throw new HttpError(404, 'Метод API не найден');
  if (!SD_EDITABLE_CATALOG_KINDS.includes(kind)) {
    throw new HttpError(409, 'Значения этого справочника добавлять нельзя');
  }
  const body = await readJsonBody(req);
  const title = serviceDeskText(body.title).trim();
  const validation = validateCatalogTitle(title, { titleTaken: catalogTitleTaken(kind, title) });
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const created = createCatalogItem(kind, {
    title: validation.data,
    platformId: serviceDeskText(body.platform_id).trim() || null,
  });
  journalServiceDesk({
    entity: `catalog:${kind}`,
    entityId: created.id,
    userId: actorUserId,
    action: 'create',
    description: `Добавлено значение справочника «${validation.data}»`,
  });
  sendJson(res, 201, created);
}

/** Правка значения справочника: название, порядок, активность, цвет и платформа. */
async function handleUpdateServiceDeskCatalogValue(req, res, kind, id, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  if (!SD_CATALOG_KINDS.includes(kind)) throw new HttpError(404, 'Метод API не найден');
  const current = getCatalogItem(kind, id);
  if (!current) throw new HttpError(404, 'Значение справочника не найдено');

  const body = await readJsonBody(req);
  const patch = {};
  const changes = [];
  if (body.title !== undefined) {
    const title = serviceDeskText(body.title).trim();
    const validation = validateCatalogTitle(title, {
      titleTaken: catalogTitleTaken(kind, title, id),
    });
    if (!validation.ok) {
      throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
    }
    patch.title = validation.data;
    if (validation.data !== current.title) {
      changes.push({ field: 'Название', before: current.title, after: validation.data });
    }
  }
  if (body.is_active !== undefined) {
    const isActive = body.is_active === true;
    if (!isActive && current.is_active && catalogItemUsedInOpenTicket(kind, id)) {
      throw new HttpError(409, 'Значение используется в открытой заявке');
    }
    patch.isActive = isActive;
    if (isActive !== current.is_active) {
      changes.push({
        field: 'Активность',
        before: current.is_active ? 'Активно' : 'Неактивно',
        after: isActive ? 'Активно' : 'Неактивно',
      });
    }
  }
  if (body.color !== undefined) {
    const color = serviceDeskText(body.color).trim() || null;
    if (color !== null && !/^#[0-9A-Fa-f]{6}$/.test(color)) {
      throw new HttpError(422, 'Проверьте заполнение полей', {
        color: 'Укажите цвет в формате #RRGGBB',
      });
    }
    patch.color = color;
    if (color !== current.color) {
      changes.push({ field: 'Цвет', before: current.color ?? '—', after: color ?? '—' });
    }
  }
  if (body.platform_id !== undefined) {
    const platformId = serviceDeskText(body.platform_id).trim() || null;
    patch.platformId = platformId;
    if (platformId !== current.platform_id) {
      changes.push({
        field: 'Платформа',
        before: platformTitle(current.platform_id),
        after: platformTitle(platformId),
      });
    }
  }
  if (body.sort_order !== undefined) {
    const sortOrder = Number.parseInt(serviceDeskText(body.sort_order), 10);
    if (Number.isInteger(sortOrder) && sortOrder > 0) patch.sortOrder = sortOrder;
  }

  const updated = updateCatalogItem(kind, id, patch);
  if (changes.length > 0) {
    journalServiceDesk({
      entity: `catalog:${kind}`,
      entityId: id,
      userId: actorUserId,
      action: 'update',
      description: `Изменено значение справочника «${updated.title}»`,
      changes,
    });
  }
  sendJson(res, 200, updated);
}

/** Название платформы по идентификатору: для журнала изменений. */
function platformTitle(platformId) {
  if (!platformId) return '—';
  return getCatalogItem('platform', platformId)?.title ?? '—';
}

/** Новый порядок значений справочника: перетаскивание строк в настройках. */
async function handleReorderServiceDeskCatalog(req, res, kind, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  if (!SD_CATALOG_KINDS.includes(kind)) throw new HttpError(404, 'Метод API не найден');
  const body = await readJsonBody(req);
  const ids = Array.isArray(body.ids) ? body.ids.map((id) => serviceDeskText(id)) : [];
  if (ids.length === 0) {
    throw new HttpError(422, 'Проверьте заполнение полей', { ids: 'Передайте порядок значений' });
  }
  const items = reorderCatalogItems(kind, ids);
  journalServiceDesk({
    entity: `catalog:${kind}`,
    userId: actorUserId,
    action: 'reorder',
    description: 'Изменён порядок отображения справочника',
  });
  sendJson(res, 200, { items });
}

/** Правка цели SLA: реакция (общая) или решение по типу заявки. */
async function handleUpdateServiceDeskSlaGoal(req, res, id, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const body = await readJsonBody(req);
  const validation = validateSlaHours(body.hours);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const current = listSlaGoals().find((goal) => goal.id === id);
  if (!current) throw new HttpError(404, 'Цель SLA не найдена');
  const updated = updateSlaGoal(id, validation.data);
  journalServiceDesk({
    entity: 'sla_goal',
    entityId: id,
    userId: actorUserId,
    action: 'update',
    description: 'Изменена цель SLA',
    changes: [
      {
        field: current.scope === 'reaction' ? 'Цель реакции, ч' : 'Цель решения, ч',
        before: String(current.hours),
        after: String(updated.hours),
      },
    ],
  });
  sendJson(res, 200, updated);
}

/** Настройки SLA: порог риска нарушения. */
async function handleUpdateServiceDeskSettings(req, res, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const body = await readJsonBody(req);
  const changes = [];
  if (body.risk_threshold !== undefined) {
    const validation = validateRiskThreshold(body.risk_threshold);
    if (!validation.ok) {
      throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
    }
    const before = slaRiskThreshold();
    writeSetting(SD_SETTING_RISK_THRESHOLD, validation.data);
    if (before !== validation.data) {
      changes.push({
        field: 'Порог риска нарушения',
        before: `${Math.round(before * 100)}%`,
        after: `${Math.round(validation.data * 100)}%`,
      });
    }
  }
  if (changes.length > 0) {
    journalServiceDesk({
      entity: 'settings',
      userId: actorUserId,
      action: 'update',
      description: 'Изменены настройки SLA',
      changes,
    });
  }
  sendJson(res, 200, { risk_threshold: slaRiskThreshold() });
}

/** Исключения рабочего календаря. */
function handleListServiceDeskCalendar(res) {
  sendJson(res, 200, {
    items: listCalendarExceptions(),
    settings: {
      workday: readSetting(SD_SETTING_WORKDAY),
      weekdays: readSetting(SD_SETTING_WEEKDAYS),
      timezone: readSetting('timezone'),
    },
  });
}

/** Добавление исключения календаря: один день — одна запись. */
async function handleCreateServiceDeskCalendarException(req, res, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const body = await readJsonBody(req);
  const validation = validateCalendarException(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  if (findCalendarExceptionByDate(validation.data.date)) {
    throw new HttpError(409, 'На эту дату уже есть исключение календаря');
  }
  const created = createCalendarException({ ...validation.data, source: 'Вручную' });
  journalServiceDesk({
    entity: 'calendar',
    entityId: created.id,
    userId: actorUserId,
    action: 'create',
    description: `Добавлено исключение календаря на ${created.date}`,
  });
  const recalculated = recalculateTicketsForCalendarChange();
  sendJson(res, 201, { item: created, recalculated });
}

/** Правка исключения календаря. */
async function handleUpdateServiceDeskCalendarException(req, res, id, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const current = listCalendarExceptions().find((item) => item.id === id);
  if (!current) throw new HttpError(404, 'Исключение календаря не найдено');
  const body = await readJsonBody(req);
  const validation = validateCalendarException({
    date: body.date ?? current.date,
    kind: body.kind ?? current.kind,
    start_time: body.start_time ?? current.start_time,
    end_time: body.end_time ?? current.end_time,
    title: body.title ?? current.title,
  });
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const sameDate = findCalendarExceptionByDate(validation.data.date);
  if (sameDate && sameDate.id !== id) {
    throw new HttpError(409, 'На эту дату уже есть исключение календаря');
  }
  const updated = updateCalendarException(id, { ...validation.data, source: 'Вручную' });
  const changes = [];
  if (current.date !== updated.date) {
    changes.push({ field: 'Дата', before: current.date, after: updated.date });
  }
  if (current.kind !== updated.kind) {
    changes.push({
      field: 'Тип дня',
      before: current.kind === 'off' ? 'Нерабочий' : 'Рабочий',
      after: updated.kind === 'off' ? 'Нерабочий' : 'Рабочий',
    });
  }
  if (current.title !== updated.title) {
    changes.push({ field: 'Название', before: current.title || '—', after: updated.title || '—' });
  }
  journalServiceDesk({
    entity: 'calendar',
    entityId: id,
    userId: actorUserId,
    action: 'update',
    description: `Изменено исключение календаря на ${updated.date}`,
    changes,
  });
  const recalculated = recalculateTicketsForCalendarChange();
  sendJson(res, 200, { item: updated, recalculated });
}

/** Отмена исключения календаря. */
function handleDeleteServiceDeskCalendarException(res, id, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const current = listCalendarExceptions().find((item) => item.id === id);
  if (!current) throw new HttpError(404, 'Исключение календаря не найдено');
  deleteCalendarException(id);
  journalServiceDesk({
    entity: 'calendar',
    entityId: id,
    userId: actorUserId,
    action: 'delete',
    description: `Отменено исключение календаря на ${current.date}`,
  });
  const recalculated = recalculateTicketsForCalendarChange();
  sendJson(res, 200, { ok: true, recalculated });
}

/** Журнал изменений справочников и календаря. */
function handleServiceDeskJournal(url, res, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const limit = Number.parseInt(url.searchParams.get('limit') ?? '', 10);
  sendJson(res, 200, { items: listServiceDeskJournal(Number.isInteger(limit) ? limit : 100) });
}

/** Заявка видна пользователю: иначе «Нет доступа». */
function assertTicketVisible(id, actorUserId) {
  const found = getTicketById(id);
  if (!found) throw new HttpError(404, 'Заявка не найдена');
  if (!canViewTicket(actorUserId, found.ticket)) throw new HttpError(403, 'Нет доступа');
  return found;
}

/** Поля классификации заявки: код в запросе и имя в репозитории. */
const TICKET_CLASSIFICATION_FIELDS = [
  ['ticket_type_code', 'ticketTypeCode'],
  ['platform_code', 'platformCode'],
  ['section_code', 'sectionCode'],
  ['equipment_kind_code', 'equipmentKindCode'],
  ['work_kind_code', 'workKindCode'],
  ['location', 'location'],
  ['inventory_number', 'inventoryNumber'],
  ['project_id', 'projectId'],
];

/** Список заявок: состав строк по функции видимости. */
function handleListServiceDeskTickets(url, res, actorUserId) {
  // Заявки «Выполнена» без ответа инициатора за 5 рабочих дней закрываются.
  closeExpiredDoneTickets();
  const items = listTickets(readTicketFilters(url.searchParams), actorUserId);
  // Риск и нарушение SLA, просрочка планового срока: уведомления ответственным.
  notifySlaIssues(items);
  sendJson(res, 200, { items });
}

/** Карточка заявки: чужая заявка по прямой ссылке не открывается. */
function handleGetServiceDeskTicket(res, id, actorUserId) {
  const found = assertTicketVisible(id, actorUserId);
  sendJson(res, 200, { ...found.ticket, attachments: listAttachments({ ticketId: id }) });
}

/** Создание заявки: только наименование, описание проблемы и вложения. */
async function handleCreateServiceDeskTicket(req, res, actorUserId) {
  const body = await readJsonBody(req, MAX_ATTACHMENT_BODY_BYTES);
  const validation = validateTicketCreate(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const ticket = createTicket(validation.data, actorUserId);
  // Новая заявка: уведомления сотрудникам IT и полному доступу.
  notifyNewTicket(ticket);
  sendJson(res, 201, ticket);
}

/** Правка заявки: содержание — по правам, классификация — ответственным. */
async function handleUpdateServiceDeskTicket(req, res, id, actorUserId) {
  const found = assertTicketVisible(id, actorUserId);
  const body = await readJsonBody(req);
  const validation = validateTicketPatch(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const data = validation.data;
  const patch = {};
  if (data.title !== undefined || data.description !== undefined) {
    if (!canEditTicketContent(actorUserId, found.ticket)) {
      throw new HttpError(403, 'Нет прав на изменение наименования и описания');
    }
    if (data.title !== undefined) patch.title = data.title;
    if (data.description !== undefined) patch.description = data.description;
  }

  const hasClassification = TICKET_CLASSIFICATION_FIELDS.some(
    ([code]) => data[code] !== undefined,
  );
  if (hasClassification || data.subjectType !== undefined) {
    if (!canEditTicketFields(actorUserId, found.ticket)) {
      throw new HttpError(403, 'Нет прав на изменение классификации заявки');
    }
    for (const [code, key] of TICKET_CLASSIFICATION_FIELDS) {
      if (data[code] !== undefined) patch[key] = data[code];
    }
    if (data.subjectType !== undefined) {
      patch.subjectType = data.subjectType;
      patch.subjectId = data.subjectId ?? null;
    }
  }

  const result = updateTicketFields(id, patch, actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Заявка не найдена');
  if (result.status === 'type_locked') throw new HttpError(409, result.message);
  sendJson(res, 200, result.ticket);
}

/** История заявки: только чтение, от новых к старым. */
function handleServiceDeskTicketHistory(res, id, actorUserId) {
  assertTicketVisible(id, actorUserId);
  sendJson(res, 200, { items: listTicketHistory(id) });
}

/** Комментарии заявки: видящий заявку пользователь читает их все. */
function handleListServiceDeskComments(res, id, actorUserId) {
  assertTicketVisible(id, actorUserId);
  sendJson(res, 200, { items: listTicketComments(id) });
}

/** Добавление комментария: в закрытую заявку новые комментарии не пишутся. */
async function handleCreateServiceDeskComment(req, res, id, actorUserId) {
  const found = assertTicketVisible(id, actorUserId);
  if (isFinalStatus(found.ticket.status_code)) {
    throw new HttpError(409, 'В закрытую заявку комментарии не добавляются');
  }
  const body = await readJsonBody(req, MAX_ATTACHMENT_BODY_BYTES);
  const validation = validateCommentPayload(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const comment = createTicketComment({ ticketId: id, ...validation.data }, actorUserId);
  // Новый комментарий и упоминания: уведомления участникам заявки.
  notifyComment(found.ticket, {
    authorUserId: actorUserId,
    mentionUserIds: validation.data.mentionUserIds,
    text: validation.data.text,
  });
  // Ответ инициатора в паузе «Ожидаем ответ автора» возвращает заявку в работу.
  if (
    found.ticket.status_code === 'awaiting_author' &&
    found.ticket.initiator_user_id === actorUserId
  ) {
    notifyInitiatorReply(found.ticket);
  }
  sendJson(res, 201, comment);
}

/** Правка комментария: автор, пока заявка не в итоговом статусе. */
async function handleUpdateServiceDeskComment(req, res, commentId, actorUserId) {
  const comment = getTicketComment(commentId);
  if (!comment) throw new HttpError(404, 'Комментарий не найден');
  const found = assertTicketVisible(comment.ticket_id, actorUserId);
  if (!canEditComment(actorUserId, comment, found.ticket)) {
    throw new HttpError(403, 'Нет прав на изменение комментария');
  }
  const body = await readJsonBody(req);
  const validation = validateCommentPayload({ text: body.text });
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  sendJson(res, 200, updateTicketComment(commentId, validation.data.text, actorUserId));
}

/** Наблюдатели заявки. */
function handleListServiceDeskObservers(res, id, actorUserId) {
  assertTicketVisible(id, actorUserId);
  sendJson(res, 200, { items: listTicketObservers(id) });
}

/** Добавление наблюдателя: доступно любому, кто видит заявку. */
async function handleAddServiceDeskObserver(req, res, id, actorUserId) {
  assertTicketVisible(id, actorUserId);
  const body = await readJsonBody(req);
  const userId = serviceDeskText(body.user_id).trim();
  if (userId === '') {
    throw new HttpError(422, 'Проверьте заполнение полей', { user_id: 'Выберите пользователя' });
  }
  const result = addTicketObserver(id, userId, actorUserId);
  if (result.status === 'user_not_found') {
    throw new HttpError(422, 'Проверьте заполнение полей', { user_id: 'Пользователь не найден' });
  }
  if (result.status === 'not_found') throw new HttpError(404, 'Заявка не найдена');
  sendJson(res, 200, { items: listTicketObservers(id) });
}

/** Удаление наблюдателя заявки. */
function handleRemoveServiceDeskObserver(res, id, observerUserId, actorUserId) {
  assertTicketVisible(id, actorUserId);
  const result = removeTicketObserver(id, observerUserId, actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Наблюдатель не найден');
  sendJson(res, 200, { items: listTicketObservers(id) });
}

/** Загрузка вложения к заявке: файл передаётся в base64. */
async function handleCreateServiceDeskAttachment(req, res, actorUserId) {
  const body = await readJsonBody(req, MAX_ATTACHMENT_BODY_BYTES);
  const ticketId = serviceDeskText(body.ticket_id).trim();
  if (ticketId === '') {
    throw new HttpError(422, 'Проверьте заполнение полей', { ticket_id: 'Заявка не указана' });
  }
  assertTicketVisible(ticketId, actorUserId);
  const validation = validateAttachmentPayload(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const attachment = createAttachment(getDb(), {
    ticketId,
    commentId: null,
    ...validation.data,
    userId: actorUserId,
  });
  sendJson(res, 201, { item: attachment });
}

/** Отдача вложения: файл доступен тем, кто видит заявку. */
function handleServiceDeskAttachment(res, id, actorUserId, download = false) {
  const attachment = getAttachmentContent(id);
  if (!attachment) throw new HttpError(404, 'Файл не найден');
  const found = getTicketById(attachment.ticket_id);
  if (!found || !canViewTicket(actorUserId, found.ticket)) {
    throw new HttpError(403, 'Нет доступа');
  }
  res.writeHead(200, {
    'Content-Type': attachment.mime_type,
    'Content-Length': attachment.content.length,
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(attachment.file_name)}`,
    'Cache-Control': 'no-store',
  });
  res.end(attachment.content);
}

/** Проекты: архивные показываются только по запросу. */
function handleListServiceDeskProjects(url, res) {
  const includeArchived = url.searchParams.get('includeArchived') !== 'false';
  sendJson(res, 200, { items: listProjects({ includeArchived }) });
}

/** Создание проекта: доступно любому пользователю. */
async function handleCreateServiceDeskProject(req, res, actorUserId) {
  const body = await readJsonBody(req);
  const validation = validateProjectPayload(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  if (projectTitleTaken(validation.data.title)) {
    throw new HttpError(422, 'Проверьте заполнение полей', {
      title: 'Такое название уже есть',
    });
  }
  const project = createProject(validation.data, actorUserId);
  journalServiceDesk({
    entity: 'project',
    entityId: project.id,
    userId: actorUserId,
    action: 'create',
    description: `Создан проект «${project.title}»`,
  });
  sendJson(res, 201, project);
}

/** Правка проекта и перевод в архив: только полный доступ. */
async function handleUpdateServiceDeskProject(req, res, id, actorUserId) {
  assertServiceDeskSettings(actorUserId);
  const current = getProjectById(id);
  if (!current) throw new HttpError(404, 'Проект не найден');
  const body = await readJsonBody(req);
  const validation = validateProjectPayload(body, { partial: true });
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  if (validation.data.title && projectTitleTaken(validation.data.title, id)) {
    throw new HttpError(422, 'Проверьте заполнение полей', {
      title: 'Такое название уже есть',
    });
  }
  const result = updateProject(id, validation.data, actorUserId);
  const project = result.project;
  const changes = [];
  if (current.title !== project.title) {
    changes.push({ field: 'Название', before: current.title, after: project.title });
  }
  if (current.state !== project.state) {
    changes.push({
      field: 'Состояние',
      before: current.state === 'archived' ? 'Архивный' : 'Активный',
      after: project.state === 'archived' ? 'Архивный' : 'Активный',
    });
  }
  journalServiceDesk({
    entity: 'project',
    entityId: id,
    userId: actorUserId,
    action: 'update',
    description: `Изменён проект «${project.title}»`,
    changes,
  });
  sendJson(res, 200, project);
}

/** Взятие заявки в работу: доступно сотруднику IT и полному доступу. */
async function handleTakeServiceDeskTicket(req, res, id, actorUserId) {
  const found = assertTicketVisible(id, actorUserId);
  if (!canTakeTicket(found.ticket, actorUserId)) {
    throw new HttpError(403, 'Нет прав на взятие заявки в работу');
  }
  const body = await readJsonBody(req);
  const validation = validateTakeToWork(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const data = validation.data;
  if (!isServiceDeskStaff(data.responsibleUserId)) {
    throw new HttpError(422, 'Проверьте заполнение полей', {
      responsible_user_id: 'Ответственным может быть сотрудник IT или полный доступ',
    });
  }
  if (!getProjectById(data.projectId)) {
    throw new HttpError(422, 'Проверьте заполнение полей', { project_id: 'Проект не найден' });
  }

  const result = takeTicketToWork(id, data, actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Заявка не найдена');
  if (result.status === 'invalid_status') throw new HttpError(409, result.message);
  if (result.status === 'no_chain') {
    throw new HttpError(409, 'Для выбранного типа не настроена цепочка статусов');
  }
  // Назначение ответственного и взятие в работу: уведомления участникам.
  notifyAssignment(result.ticket, result.ticket.responsible_user_id);
  notifyStatusChange(result.ticket, {
    actorUserId,
    statusTitle: `взята в работу: ${result.ticket.status_title}`,
  });
  sendJson(res, 200, result.ticket);
}

/** Смена планового срока вручную: ответственный и полный доступ. */
async function handleChangeServiceDeskTicketDue(req, res, id, actorUserId) {
  const found = assertTicketVisible(id, actorUserId);
  if (!canEditTicketFields(actorUserId, found.ticket)) {
    throw new HttpError(403, 'Нет прав на изменение планового срока');
  }
  const body = await readJsonBody(req);
  const validation = validateTicketDue(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const result = setTicketPlannedDue(id, validation.data, actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Заявка не найдена');
  sendJson(res, 200, result.ticket);
}

/** Допустимые переходы заявки: список отдаётся интерфейсу. */
function handleServiceDeskTicketTransitions(res, id, actorUserId) {
  const found = assertTicketVisible(id, actorUserId);
  sendJson(res, 200, { items: ticketTransitions(found.ticket, actorUserId) });
}

/** Смена статуса заявки: только по разрешённым переходам. */
async function handleChangeServiceDeskTicketStatus(req, res, id, actorUserId) {
  assertTicketVisible(id, actorUserId);
  const body = await readJsonBody(req);
  const validation = validateStatusPayload(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const result = changeTicketStatus(id, validation.data, actorUserId);
  if (result.status === 'not_found') throw new HttpError(404, 'Заявка не найдена');
  if (result.status === 'forbidden') throw new HttpError(403, result.message);
  if (result.status === 'invalid') {
    throw new HttpError(422, 'Проверьте заполнение полей', result.fieldErrors);
  }
  // Смена статуса: уведомления инициатору, ответственному и наблюдателям.
  notifyStatusChange(result.ticket, { actorUserId });
  sendJson(res, 200, result.ticket);
}

/** Канбан заявок: колонки по статусам выбранного типа. */
function handleServiceDeskBoard(url, res, actorUserId) {
  const filters = readTicketFilters(url.searchParams);
  const items = listTickets(filters, actorUserId);
  const columns = boardColumns(filters.type === 'all' ? null : filters.type).map((code) => ({
    status_code: code,
    title: statusTitle(code),
    items: items.filter((ticket) => ticket.status_code === code),
  }));
  sendJson(res, 200, { columns });
}

/** Подзадачи заявки: список и признак права на изменение. */
function handleListServiceDeskSubtasks(res, ticketId, actorUserId) {
  const found = assertTicketVisible(ticketId, actorUserId);
  sendJson(res, 200, {
    items: listSubtasks(found.ticket.id),
    can_manage: canManageSubtasks(actorUserId, found.ticket),
  });
}

/** Создание подзадачи: ответственный заявки и полный доступ. */
async function handleCreateServiceDeskSubtask(req, res, ticketId, actorUserId) {
  const found = assertTicketVisible(ticketId, actorUserId);
  if (!canManageSubtasks(actorUserId, found.ticket)) {
    throw new HttpError(403, 'Нет прав на изменение подзадач заявки');
  }
  const body = await readJsonBody(req);
  const validation = validateSubtaskPayload(body);
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const data = validation.data;
  if (!isServiceDeskStaff(data.responsibleUserId)) {
    throw new HttpError(422, 'Проверьте заполнение полей', {
      responsible_user_id: 'Ответственным может быть сотрудник IT или полный доступ',
    });
  }
  assertSubtaskDueWithinTicket(data.plannedDueAt, found.ticket);

  const subtask = createSubtask(found.ticket.id, data, actorUserId);
  // Назначение ответственным в подзадаче: уведомляется назначенный.
  notifyAssignment(found.ticket, subtask.responsible_user_id, { subtaskTitle: subtask.title });
  sendJson(res, 201, subtask);
}

/** Плановый срок подзадачи не позже планового срока заявки. */
function assertSubtaskDueWithinTicket(plannedDueAt, ticket) {
  if (!plannedDueAt || !ticket.planned_due_at) return;
  if (Date.parse(plannedDueAt) > Date.parse(ticket.planned_due_at)) {
    throw new HttpError(422, 'Проверьте заполнение полей', {
      planned_due_at: 'Срок подзадачи позже планового срока заявки',
    });
  }
}

/** Правка подзадачи и смена её статуса. */
async function handleUpdateServiceDeskSubtask(req, res, subtaskId, actorUserId) {
  const found = getSubtaskById(subtaskId);
  if (!found) throw new HttpError(404, 'Подзадача не найдена');
  const ticket = assertTicketVisible(found.subtask.ticket_id, actorUserId).ticket;
  const body = await readJsonBody(req);
  const validation = validateSubtaskPayload(body, { partial: true });
  if (!validation.ok) {
    throw new HttpError(422, 'Проверьте заполнение полей', validation.fieldErrors);
  }
  const data = validation.data;
  const wantsFields =
    data.title !== undefined ||
    data.description !== undefined ||
    data.responsibleUserId !== undefined ||
    data.plannedDueAt !== undefined;

  if (wantsFields) {
    if (!canManageSubtasks(actorUserId, ticket)) {
      throw new HttpError(403, 'Нет прав на изменение подзадачи');
    }
    if (data.responsibleUserId && !isServiceDeskStaff(data.responsibleUserId)) {
      throw new HttpError(422, 'Проверьте заполнение полей', {
        responsible_user_id: 'Ответственным может быть сотрудник IT или полный доступ',
      });
    }
    assertSubtaskDueWithinTicket(data.plannedDueAt, ticket);
    const updated = updateSubtask(subtaskId, data, actorUserId);
    if (updated.status === 'not_found') throw new HttpError(404, 'Подзадача не найдена');
    // Новый ответственный подзадачи: уведомляется назначенный.
    if (
      data.responsibleUserId &&
      data.responsibleUserId !== found.subtask.responsible_user_id
    ) {
      notifyAssignment(ticket, data.responsibleUserId, { subtaskTitle: found.subtask.title });
    }
  }

  if (data.status !== undefined) {
    // Статус своей подзадачи меняет её ответственный; полный доступ — любой.
    const isOwnSubtask = found.subtask.responsible_user_id === actorUserId;
    if (!isOwnSubtask && !canEditDictionaries(actorUserId)) {
      throw new HttpError(403, 'Статус подзадачи меняет её ответственный');
    }
    const updated = setSubtaskStatus(subtaskId, data.status, actorUserId);
    if (updated.status === 'not_found') throw new HttpError(404, 'Подзадача не найдена');
    // Смена статуса подзадачи: уведомления участникам заявки.
    notifyStatusChange(ticket, {
      actorUserId,
      statusTitle: `подзадача «${found.subtask.title}»: ${updated.subtask.status_title}`,
    });
  }

  sendJson(res, 200, getSubtaskById(subtaskId).subtask);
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
    // Service Desk: настройки раздела — только «Полный доступ».
    if (SERVICE_DESK_USERS_PATTERN.test(pathname) && req.method === 'GET') {
      handleListServiceDeskUsers(res, sessionUser.id);
      return true;
    }

    const serviceDeskUserMatch = SERVICE_DESK_USER_ITEM_PATTERN.exec(pathname);
    if (serviceDeskUserMatch && req.method === 'PATCH') {
      await handleUpdateServiceDeskUser(
        req,
        res,
        decodeURIComponent(serviceDeskUserMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    // Справочники и настройки Service Desk.
    if (SD_CATALOGS_PATTERN.test(pathname) && req.method === 'GET') {
      handleListServiceDeskCatalogs(res);
      return true;
    }

    const sdCatalogOrderMatch = SD_CATALOG_ORDER_PATTERN.exec(pathname);
    if (sdCatalogOrderMatch && req.method === 'POST') {
      await handleReorderServiceDeskCatalog(
        req,
        res,
        decodeURIComponent(sdCatalogOrderMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    const sdCatalogValuesMatch = SD_CATALOG_VALUES_PATTERN.exec(pathname);
    if (sdCatalogValuesMatch && req.method === 'POST') {
      await handleCreateServiceDeskCatalogValue(
        req,
        res,
        decodeURIComponent(sdCatalogValuesMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    const sdCatalogItemMatch = SD_CATALOG_ITEM_PATTERN.exec(pathname);
    if (sdCatalogItemMatch && req.method === 'PATCH') {
      await handleUpdateServiceDeskCatalogValue(
        req,
        res,
        decodeURIComponent(sdCatalogItemMatch[1]),
        decodeURIComponent(sdCatalogItemMatch[2]),
        sessionUser.id,
      );
      return true;
    }

    const sdSlaGoalMatch = SD_SLA_GOAL_PATTERN.exec(pathname);
    if (sdSlaGoalMatch && req.method === 'PATCH') {
      await handleUpdateServiceDeskSlaGoal(
        req,
        res,
        decodeURIComponent(sdSlaGoalMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    if (SD_SETTINGS_PATTERN.test(pathname) && req.method === 'PATCH') {
      await handleUpdateServiceDeskSettings(req, res, sessionUser.id);
      return true;
    }

    if (SD_CALENDAR_PATTERN.test(pathname)) {
      if (req.method === 'GET') {
        handleListServiceDeskCalendar(res);
        return true;
      }
      if (req.method === 'POST') {
        await handleCreateServiceDeskCalendarException(req, res, sessionUser.id);
        return true;
      }
    }

    const sdCalendarItemMatch = SD_CALENDAR_ITEM_PATTERN.exec(pathname);
    if (sdCalendarItemMatch) {
      const exceptionId = decodeURIComponent(sdCalendarItemMatch[1]);
      if (req.method === 'PATCH') {
        await handleUpdateServiceDeskCalendarException(req, res, exceptionId, sessionUser.id);
        return true;
      }
      if (req.method === 'DELETE') {
        handleDeleteServiceDeskCalendarException(res, exceptionId, sessionUser.id);
        return true;
      }
    }

    if (SD_JOURNAL_PATTERN.test(pathname) && req.method === 'GET') {
      handleServiceDeskJournal(url, res, sessionUser.id);
      return true;
    }

    // Заявки Service Desk: список, создание, карточка, история, комментарии и наблюдатели.
    if (SD_TICKETS_PATTERN.test(pathname)) {
      if (req.method === 'GET') {
        handleListServiceDeskTickets(url, res, sessionUser.id);
        return true;
      }
      if (req.method === 'POST') {
        await handleCreateServiceDeskTicket(req, res, sessionUser.id);
        return true;
      }
    }

    const sdTicketHistoryMatch = SD_TICKET_HISTORY_PATTERN.exec(pathname);
    if (sdTicketHistoryMatch && req.method === 'GET') {
      handleServiceDeskTicketHistory(
        res,
        decodeURIComponent(sdTicketHistoryMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    const sdTicketCommentsMatch = SD_TICKET_COMMENTS_PATTERN.exec(pathname);
    if (sdTicketCommentsMatch) {
      const ticketId = decodeURIComponent(sdTicketCommentsMatch[1]);
      if (req.method === 'GET') {
        handleListServiceDeskComments(res, ticketId, sessionUser.id);
        return true;
      }
      if (req.method === 'POST') {
        await handleCreateServiceDeskComment(req, res, ticketId, sessionUser.id);
        return true;
      }
    }

    const sdTicketObserversMatch = SD_TICKET_OBSERVERS_PATTERN.exec(pathname);
    if (sdTicketObserversMatch) {
      const ticketId = decodeURIComponent(sdTicketObserversMatch[1]);
      if (req.method === 'GET') {
        handleListServiceDeskObservers(res, ticketId, sessionUser.id);
        return true;
      }
      if (req.method === 'POST') {
        await handleAddServiceDeskObserver(req, res, ticketId, sessionUser.id);
        return true;
      }
    }

    const sdTicketObserverItemMatch = SD_TICKET_OBSERVER_ITEM_PATTERN.exec(pathname);
    if (sdTicketObserverItemMatch && req.method === 'DELETE') {
      handleRemoveServiceDeskObserver(
        res,
        decodeURIComponent(sdTicketObserverItemMatch[1]),
        decodeURIComponent(sdTicketObserverItemMatch[2]),
        sessionUser.id,
      );
      return true;
    }

    const sdCommentItemMatch = SD_COMMENT_ITEM_PATTERN.exec(pathname);
    if (sdCommentItemMatch && req.method === 'PATCH') {
      await handleUpdateServiceDeskComment(
        req,
        res,
        decodeURIComponent(sdCommentItemMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    if (SD_ATTACHMENTS_PATTERN.test(pathname) && req.method === 'POST') {
      await handleCreateServiceDeskAttachment(req, res, sessionUser.id);
      return true;
    }

    const sdAttachmentItemMatch = SD_ATTACHMENT_ITEM_PATTERN.exec(pathname);
    if (sdAttachmentItemMatch && req.method === 'GET') {
      handleServiceDeskAttachment(
        res,
        decodeURIComponent(sdAttachmentItemMatch[1]),
        sessionUser.id,
        url.searchParams.get('download') === '1',
      );
      return true;
    }

    const sdTicketSubtasksMatch = SD_TICKET_SUBTASKS_PATTERN.exec(pathname);
    if (sdTicketSubtasksMatch) {
      const ticketId = decodeURIComponent(sdTicketSubtasksMatch[1]);
      if (req.method === 'GET') {
        handleListServiceDeskSubtasks(res, ticketId, sessionUser.id);
        return true;
      }
      if (req.method === 'POST') {
        await handleCreateServiceDeskSubtask(req, res, ticketId, sessionUser.id);
        return true;
      }
    }

    const sdSubtaskItemMatch = SD_SUBTASK_ITEM_PATTERN.exec(pathname);
    if (sdSubtaskItemMatch && req.method === 'PATCH') {
      await handleUpdateServiceDeskSubtask(
        req,
        res,
        decodeURIComponent(sdSubtaskItemMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    const sdTicketTakeMatch = SD_TICKET_TAKE_PATTERN.exec(pathname);
    if (sdTicketTakeMatch && req.method === 'POST') {
      await handleTakeServiceDeskTicket(
        req,
        res,
        decodeURIComponent(sdTicketTakeMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    const sdTicketDueMatch = SD_TICKET_DUE_PATTERN.exec(pathname);
    if (sdTicketDueMatch && req.method === 'POST') {
      await handleChangeServiceDeskTicketDue(
        req,
        res,
        decodeURIComponent(sdTicketDueMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    const sdTicketStatusMatch = SD_TICKET_STATUS_PATTERN.exec(pathname);
    if (sdTicketStatusMatch && req.method === 'POST') {
      await handleChangeServiceDeskTicketStatus(
        req,
        res,
        decodeURIComponent(sdTicketStatusMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    const sdTicketTransitionsMatch = SD_TICKET_TRANSITIONS_PATTERN.exec(pathname);
    if (sdTicketTransitionsMatch && req.method === 'GET') {
      handleServiceDeskTicketTransitions(
        res,
        decodeURIComponent(sdTicketTransitionsMatch[1]),
        sessionUser.id,
      );
      return true;
    }

    if (SD_BOARD_PATTERN.test(pathname) && req.method === 'GET') {
      handleServiceDeskBoard(url, res, sessionUser.id);
      return true;
    }

    const sdTicketItemMatch = SD_TICKET_ITEM_PATTERN.exec(pathname);
    if (sdTicketItemMatch) {
      const ticketId = decodeURIComponent(sdTicketItemMatch[1]);
      if (req.method === 'GET') {
        handleGetServiceDeskTicket(res, ticketId, sessionUser.id);
        return true;
      }
      if (req.method === 'PATCH') {
        await handleUpdateServiceDeskTicket(req, res, ticketId, sessionUser.id);
        return true;
      }
    }

    if (SD_PROJECTS_PATTERN.test(pathname)) {
      if (req.method === 'GET') {
        handleListServiceDeskProjects(url, res);
        return true;
      }
      if (req.method === 'POST') {
        await handleCreateServiceDeskProject(req, res, sessionUser.id);
        return true;
      }
    }

    const sdProjectItemMatch = SD_PROJECT_ITEM_PATTERN.exec(pathname);
    if (sdProjectItemMatch && req.method === 'PATCH') {
      await handleUpdateServiceDeskProject(
        req,
        res,
        decodeURIComponent(sdProjectItemMatch[1]),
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
