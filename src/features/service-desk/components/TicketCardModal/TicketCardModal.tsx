/**
 * Карточка заявки Service Desk. Руководителям (Минич, Никитин) доступно поле
 * «Тип запроса»; остальным — только просмотр.
 * Чужая заявка по прямой ссылке не открывается — показывается «Нет доступа».
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '../../../auth/AuthContext';
import { fetchResponsibleUsers } from '../../../clients/api/clientsApi';
import type { ResponsibleUser } from '../../../clients/types';
import { SearchSelect } from '../../../crm/components/SearchSelect/SearchSelect';
import { formatDateTime } from '../../../interactions/utils/interactionDisplay';
import {
  ServiceDeskApiError,
  addServiceDeskObservers,
  addServiceDeskRequestFiles,
  fetchServiceDeskMessages,
  fetchServiceDeskProjects,
  fetchServiceDeskRequest,
  fetchServiceDeskRequestTypes,
  removeServiceDeskObserver,
  sendServiceDeskMessage,
  serviceDeskFileUrl,
  updateServiceDeskTicketAssignee,
  updateServiceDeskTicketProject,
  updateServiceDeskTicketStatus,
  updateServiceDeskTicketType,
} from '../../api/serviceDeskApi';
import { isServiceDeskManager } from '../../config/access';
import type {
  ServiceDeskMessage,
  ServiceDeskObserver,
  ServiceDeskProject,
  ServiceDeskRequest,
  ServiceDeskRequestType,
  ServiceDeskUploadFile,
} from '../../types';
import { AttachmentsField, formatFileSize, readServiceDeskFiles } from '../AttachmentsField/AttachmentsField';
import { ObserversField } from '../ObserversField/ObserversField';
import '../../../clients/components/ClientForm/ClientForm.css';
import './TicketCardModal.css';

interface TicketCardModalProps {
  /** Идентификатор открытой заявки; null — окно закрыто. */
  requestId: string | null;
  onClose: () => void;
  /** Заявка сохранена: список заявок обновляется без перезагрузки страницы. */
  onChanged?: () => void;
}

type Status = 'loading' | 'ready' | 'error' | 'denied';

/** Вариант поля «Проект»: идентификатор и наименование. */
interface ProjectOption {
  id: string;
  title: string;
}

/** Плановый срок «04.12 15:24». */
function formatDeadline(value: string): string {
  const date = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/* --- Лента чата: группировка и оформление сообщений --- */

/** Пауза, после которой начинается новая серия сообщений одного автора. */
const CHAT_SERIES_GAP_MS = 5 * 60 * 1000;

/** Время сообщения «ЧЧ:ММ». */
function chatTime(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Полная дата и время для подсказки: «ДД.ММ.ГГГГ ЧЧ:ММ». */
function chatFullTime(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Ключ дня (локальная дата) сообщения. */
function chatDayKey(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const CHAT_MONTHS = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

/** Подпись дня: «Сегодня», «Вчера», иначе «4 декабря» (с годом для другого года). */
function chatDayLabel(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const key = chatDayKey(iso);
  if (key === chatDayKey(now.toISOString())) return 'Сегодня';
  if (key === chatDayKey(new Date(now.getTime() - 24 * 3600 * 1000).toISOString())) return 'Вчера';
  const label = `${date.getDate()} ${CHAT_MONTHS[date.getMonth()]}`;
  return date.getFullYear() === now.getFullYear() ? label : `${label} ${date.getFullYear()}`;
}

/** Инициалы для аватара: первые буквы слов «Фамилия Имя». */
function chatInitials(fullName: string): string {
  return fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');
}

/** Номер цвета аватара по имени: 0–3 из палитры темы, новых цветов нет. */
function chatAvatarTone(name: string): number {
  let sum = 0;
  for (const char of name) sum += char.charCodeAt(0);
  return sum % 4;
}

/** Метка типа вложения: PDF, Картинка или Файл. */
function chatFileKind(mimeType: string): string {
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.startsWith('image/')) return 'Картинка';
  return 'Файл';
}

/** Серия сообщений одного автора. */
type ChatSeries = {
  kind: 'series';
  id: string;
  own: boolean;
  author: string;
  messages: ServiceDeskMessage[];
};

/** Элемент ленты: разделитель дня или серия сообщений. */
type ChatFeedEntry = { kind: 'day'; id: string; label: string } | ChatSeries;

/** Сборка ленты: разделители дней и серии сообщений одного автора (пауза ≤ 5 мин). */
function buildChatFeed(
  messages: ServiceDeskMessage[],
  currentUserId: string | null,
): ChatFeedEntry[] {
  const entries: ChatFeedEntry[] = [];
  let dayKey = '';
  let series: ChatSeries | null = null;
  for (const message of messages) {
    const messageDay = chatDayKey(message.createdAt);
    if (messageDay !== dayKey) {
      dayKey = messageDay;
      series = null;
      entries.push({ kind: 'day', id: `day-${messageDay}`, label: chatDayLabel(message.createdAt) });
    }
    const own = message.userId !== null && message.userId === currentUserId;
    const author = message.userId ?? message.userFullName;
    const last = series ? series.messages[series.messages.length - 1] : undefined;
    const gap = last
      ? new Date(message.createdAt).getTime() - new Date(last.createdAt).getTime()
      : 0;
    if (series !== null && series.author === author && last !== undefined && gap <= CHAT_SERIES_GAP_MS) {
      series.messages.push(message);
    } else {
      series = { kind: 'series', id: `series-${message.id}`, own, author, messages: [message] };
      entries.push(series);
    }
  }
  return entries;
}

/**
 * Ячейка «Реакция»: пока заявку не приняли в работу — ориентировочное (плановое)
 * время реакции; после принятия (любой статус кроме «Новая») — фактическое время.
 */
function reactionCell(ticket: ServiceDeskRequest) {
  if (ticket.reactionAt) {
    return (
      <>
        <span className="sd-card__sla-value sd-card__sla-value--ok">
          {formatDeadline(ticket.reactionAt)}
        </span>
        <span className="sd-card__sla-due">фактическое</span>
      </>
    );
  }
  if (!ticket.reactionDueAt) return <span className="sd-card__fact-muted">не задан</span>;
  return (
    <>
      <span className="sd-card__sla-value">{formatDeadline(ticket.reactionDueAt)}</span>
      <span className="sd-card__sla-due">ориентировочное</span>
    </>
  );
}

/**
 * Ячейка «Решение»: прогнозируемое время решения по SLA. Если в текущем статусе
 * SLA не учитывается, срок пересчитывается с добавлением пройденных пауз при
 * каждом открытии карточки.
 */
function resolutionCell(ticket: ServiceDeskRequest) {
  if (!ticket.resolutionDueAt) return <span className="sd-card__fact-muted">не задан</span>;
  const overdue = new Date(ticket.resolutionDueAt).getTime() <= Date.now();
  return (
    <>
      <span className={`sd-card__sla-value${overdue ? ' sd-card__sla-value--overdue' : ''}`}>
        {formatDeadline(ticket.resolutionDueAt)}
      </span>
      <span className="sd-card__sla-due">прогнозируемое</span>
    </>
  );
}

export function TicketCardModal({ requestId, onClose, onChanged }: TicketCardModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [ticket, setTicket] = useState<ServiceDeskRequest | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [reloadToken, setReloadToken] = useState(0);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  const { user } = useAuth();
  /** Руководитель Service Desk: может задать тип запроса. */
  const isManager = isServiceDeskManager(user?.id);
  const [requestTypes, setRequestTypes] = useState<ServiceDeskRequestType[]>([]);
  /** Проекты для поля «Проект»: только у тех, кто видит все заявки. */
  const [projects, setProjects] = useState<ServiceDeskProject[]>([]);
  /** Проект заявки — черновик поля; сохраняется сразу при выборе или очистке. */
  const [projectDraft, setProjectDraft] = useState<ProjectOption | null>(null);
  /** Активная вкладка карточки: «Общая», «Чат», «Файлы» или «История». */
  const [activeTab, setActiveTab] = useState<'main' | 'chat' | 'files' | 'history'>('main');

  /** Правка заявки: инициатор, исполнитель и руководители Service Desk. */
  const canEdit =
    isManager ||
    (user !== null &&
      ticket !== null &&
      (ticket.initiatorUserId === user.id || ticket.assigneeUserId === user.id));

  /** Общее состояние сохранения всех правок карточки одной кнопкой. */
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  /**
   * Черновики полей карточки: тип запроса, исполнитель, статус и наблюдатели.
   * Все правки применяются общей кнопкой «Сохранить» в боковом меню.
   */
  const [typeDraft, setTypeDraft] = useState('');
  const [assigneeDraft, setAssigneeDraft] = useState<ResponsibleUser | null>(null);
  const [observersDraft, setObserversDraft] = useState<ServiceDeskObserver[]>([]);
  const [statusDraft, setStatusDraft] = useState('');
  const [statusComment, setStatusComment] = useState('');
  /** Заявка, для которой черновики полей уже заполнены. */
  const draftInitRef = useRef<string | null>(null);
  /** Чат заявки: сообщения, черновик отправки и вложения к нему. */
  const [messages, setMessages] = useState<ServiceDeskMessage[]>([]);
  const [messagesStatus, setMessagesStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [messageText, setMessageText] = useState('');
  const [messageFiles, setMessageFiles] = useState<ServiceDeskUploadFile[]>([]);
  const [sending, setSending] = useState(false);
  const [messageError, setMessageError] = useState<string | null>(null);
  const chatListRef = useRef<HTMLUListElement | null>(null);
  const chatFileInputRef = useRef<HTMLInputElement | null>(null);
  /** Файлы перетаскиваются прямо в область чата. */
  const [chatDragging, setChatDragging] = useState(false);
  /** Лента чата: прокрутка вниз и кнопка «Новые сообщения». */
  const chatAtBottomRef = useRef(true);
  const chatLastIdRef = useRef<string | null | undefined>(undefined);
  const [showNewButton, setShowNewButton] = useState(false);


  // Типы запроса для поля руководителя: только активные.
  useEffect(() => {
    if (!requestId || !isManager) return;
    const controller = new AbortController();
    void fetchServiceDeskRequestTypes({}, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setRequestTypes(list);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [requestId, isManager]);

  // Проекты для поля «Проект»: грузятся при открытии карточки руководителем.
  useEffect(() => {
    if (!requestId || !isManager) return;
    const controller = new AbortController();
    void fetchServiceDeskProjects(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setProjects(list);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [requestId, isManager]);

  useEffect(() => {
    if (!requestId) return;
    const controller = new AbortController();
    setStatus('loading');
    void fetchServiceDeskRequest(requestId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setTicket(data);
        setStatus('ready');
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setTicket(null);
        setStatus(error instanceof ServiceDeskApiError && error.status === 403 ? 'denied' : 'error');
      });
    return () => controller.abort();
  }, [requestId, reloadToken]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (requestId && !dialog.open) dialog.showModal();
    if (!requestId && dialog.open) dialog.close();
  }, [requestId]);

  // Открытие другой заявки: активная вкладка сбрасывается на «Общая».
  useEffect(() => {
    setActiveTab('main');
  }, [requestId]);

  // Черновики полей заполняются один раз на заявку. Руководителю для заявки без
  // исполнителя подставляется он сам; значения применяются кнопкой «Сохранить».
  useEffect(() => {
    if (!requestId || status !== 'ready' || !ticket) return;
    if (draftInitRef.current === requestId) return;
    draftInitRef.current = requestId;
    setTypeDraft(ticket.requestTypeId ?? '');
    if (ticket.assigneeUserId) {
      setAssigneeDraft({ id: ticket.assigneeUserId, fullName: ticket.assigneeFullName });
    } else if (isManager && user) {
      setAssigneeDraft({ id: user.id, fullName: user.fullName });
    } else {
      setAssigneeDraft(null);
    }
    setObserversDraft(ticket.observers);
    setProjectDraft(ticket.projectId ? { id: ticket.projectId, title: ticket.projectTitle } : null);
    setStatusDraft('');
    setStatusComment('');
  }, [requestId, status, ticket, isManager, user]);

  // Чат заявки: сообщения загружаются при открытии вкладки, а пока вкладка
  // активна — список периодически обновляется, чтобы участники видели новое.
  useEffect(() => {
    if (!requestId || activeTab !== 'chat') return;
    const controller = new AbortController();
    setMessagesStatus('loading');
    void fetchServiceDeskMessages(requestId, controller.signal)
      .then((list) => {
        if (controller.signal.aborted) return;
        setMessages(list);
        setMessagesStatus('ready');
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setMessagesStatus('error');
      });
    const timer = setInterval(() => {
      void fetchServiceDeskMessages(requestId)
        .then((list) => setMessages(list))
        .catch(() => undefined);
    }, 8000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [requestId, activeTab]);

  // Смена вкладки или заявки: лента чата открывается внизу, кнопка скрыта.
  useEffect(() => {
    chatLastIdRef.current = undefined;
    chatAtBottomRef.current = true;
    setShowNewButton(false);
  }, [activeTab, requestId]);

  // Лента: при открытии — вниз; новое сообщение при прокрутке выше конца
  // показывает кнопку «Новые сообщения».
  useEffect(() => {
    const list = chatListRef.current;
    if (!list) return;
    const last = messages[messages.length - 1];
    const lastId = last?.id ?? null;
    if (chatLastIdRef.current === undefined || chatAtBottomRef.current) {
      list.scrollTop = list.scrollHeight;
      setShowNewButton(false);
    } else if (lastId !== null && lastId !== chatLastIdRef.current) {
      setShowNewButton(true);
    }
    chatLastIdRef.current = lastId;
  }, [messages, activeTab]);

  /** Прокрутка ленты: признак «внизу» и скрытие кнопки у конца. */
  const handleChatScroll = () => {
    const list = chatListRef.current;
    if (!list) return;
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 24;
    chatAtBottomRef.current = atBottom;
    if (atBottom) setShowNewButton(false);
  };

  /** Кнопка «Новые сообщения»: прокрутка ленты вниз и скрытие кнопки. */
  const scrollChatToBottom = () => {
    const list = chatListRef.current;
    if (list) list.scrollTop = list.scrollHeight;
    chatAtBottomRef.current = true;
    setShowNewButton(false);
  };


  /** Варианты поля «Тип запроса»: активные типы и, при необходимости, текущий. */
  const typeOptions = useMemo(() => {
    const active = requestTypes.filter((item) => item.isActive);
    const currentId = ticket?.requestTypeId ?? '';
    if (currentId && !active.some((item) => item.id === currentId)) {
      const current = requestTypes.find((item) => item.id === currentId);
      if (current) return [...active, current];
    }
    return active;
  }, [requestTypes, ticket]);

  /** Варианты поля «Исполнитель»: поиск по ФИО среди пользователей системы. */
  const loadUserOptions = useCallback(async (search: string, signal?: AbortSignal) => {
    const list = await fetchResponsibleUsers(signal);
    const query = search.trim().toLocaleLowerCase('ru');
    return query === ''
      ? list
      : list.filter((item) => item.fullName.toLocaleLowerCase('ru').includes(query));
  }, []);

  /** Варианты поля «Проект»: фильтр по вхождению подстроки без учёта регистра. */
  const loadProjectOptions = useCallback(
    async (search: string) => {
      const query = search.trim().toLocaleLowerCase('ru');
      return query === ''
        ? projects
        : projects.filter((item) => item.title.toLocaleLowerCase('ru').includes(query));
    },
    [projects],
  );

  /** Тип запроса — черновик: отличается от сохранённого значения. */
  const typeDirty = isManager && (typeDraft || null) !== (ticket?.requestTypeId ?? null);
  /** Исполнитель — черновик: отличается от сохранённого значения. */
  const assigneeDirty =
    isManager && (assigneeDraft?.id ?? null) !== (ticket?.assigneeUserId ?? null);
  /** Выбран статус для перехода (пустая строка — «не менять»). */
  const statusDirty = canEdit && statusDraft !== '';
  /** Наблюдатели — черновик: состав отличается от сохранённого. */
  const observersDirty = useMemo(() => {
    const draftIds = observersDraft.map((item) => item.userId).sort();
    const savedIds = (ticket?.observers ?? []).map((item) => item.userId).sort();
    return draftIds.length !== savedIds.length || draftIds.some((id, index) => id !== savedIds[index]);
  }, [observersDraft, ticket]);
  /** Есть несохранённые правки карточки. */
  const dirty = typeDirty || assigneeDirty || statusDirty || (canEdit && observersDirty);
  /** Целевой статус перехода; требуется комментарий — появится поле ввода. */
  const statusTargetOption =
    ticket?.nextStatuses.find((item) => item.id === statusDraft) ?? null;

  /** Наблюдатель добавляется в черновик; сохраняется общей кнопкой. */
  const addObserverDraft = (person: ResponsibleUser) => {
    setObserversDraft((list) =>
      list.some((item) => item.userId === person.id)
        ? list
        : [...list, { userId: person.id, fullName: person.fullName }],
    );
  };

  /** Наблюдатель убирается из черновика; сохраняется общей кнопкой. */
  const removeObserverDraft = (observerId: string) => {
    setObserversDraft((list) => list.filter((item) => item.userId !== observerId));
  };

  /**
   * Единое сохранение карточки: применяет все черновики — статус, наблюдателей,
   * исполнителя и тип запроса. Статус меняется первым: он проверяется по набору
   * переходов текущего типа, поэтому тип запроса применяется последним.
   */
  const save = async () => {
    if (!requestId || !ticket) return;
    const snapshot = ticket;
    setSaving(true);
    setActionError(null);
    let updated = ticket;
    try {
      if (statusDirty) {
        updated = await updateServiceDeskTicketStatus(
          requestId,
          statusDraft,
          statusComment.trim() || null,
        );
        setStatusDraft('');
        setStatusComment('');
      }
      if (canEdit && observersDirty) {
        const addedIds = observersDraft
          .filter((item) => !snapshot.observers.some((saved) => saved.userId === item.userId))
          .map((item) => item.userId);
        const removedIds = snapshot.observers
          .filter((saved) => !observersDraft.some((item) => item.userId === saved.userId))
          .map((saved) => saved.userId);
        if (addedIds.length > 0) updated = await addServiceDeskObservers(requestId, addedIds);
        for (const observerId of removedIds) {
          updated = await removeServiceDeskObserver(requestId, observerId);
        }
      }
      if (assigneeDirty) {
        updated = await updateServiceDeskTicketAssignee(
          requestId,
          assigneeDraft ? assigneeDraft.id : null,
        );
      }
      if (typeDirty) {
        updated = await updateServiceDeskTicketType(requestId, typeDraft === '' ? null : typeDraft);
      }
      setTicket(updated);
      // Таблица заявок обновляется тихо, без перезагрузки страницы.
      onChanged?.();
    } catch (caught) {
      // Показываем то, что успело сохраниться, чтобы поля не «съезжали».
      setTicket(updated);
      setActionError(
        caught instanceof ServiceDeskApiError &&
          caught.status === 422 &&
          caught.fieldErrors?.comment
          ? 'Укажите комментарий к смене статуса'
          : 'Не удалось сохранить изменения',
      );
    } finally {
      setSaving(false);
    }
  };

  /** Смена проекта заявки: сохраняется сразу при выборе значения или очистке. */
  const saveProject = async (next: ProjectOption | null) => {
    if (!requestId || !ticket) return;
    const previous = projectDraft;
    setProjectDraft(next);
    setSaving(true);
    setActionError(null);
    try {
      const updated = await updateServiceDeskTicketProject(requestId, next ? next.id : null);
      setTicket(updated);
      // Список заявок, страница проекта и счётчик проектов обновляются сразу.
      onChanged?.();
    } catch {
      setProjectDraft(previous);
      setActionError('Не удалось сохранить изменения');
    } finally {
      setSaving(false);
    }
  };

  /** Добавление вложений к заявке: файлы уже подготовлены AttachmentsField. */
  const uploadFiles = async (list: ServiceDeskUploadFile[]) => {
    if (!requestId || list.length === 0) return;
    setUploading(true);
    setActionError(null);
    try {
      setTicket(await addServiceDeskRequestFiles(requestId, list));
      // Список заявок обновляется тихо, без перезагрузки страницы.
      onChanged?.();
    } catch {
      setActionError('Не удалось добавить вложение');
    } finally {
      setUploading(false);
    }
  };
  /** Вложения сообщения чата: подготовка выбранных файлов. */
  const addMessageFiles = async (list: File[]) => {
    if (list.length === 0) return;
    setMessageError(null);
    try {
      const prepared = await readServiceDeskFiles(list);
      setMessageFiles((prev) => [...prev, ...prepared]);
    } catch {
      setMessageError('Не удалось прочитать файл');
    }
  };

  /** Удаление вложения из черновика сообщения. */
  const removeMessageFile = (index: number) => {
    setMessageFiles((prev) => prev.filter((_, position) => position !== index));
  };

  /**
   * Отправка сообщения чата: текст и вложения одной операцией. Вложения
   * попадают и во вкладку «Файлы», поэтому список файлов заявки дополняется.
   */
  const sendMessage = async () => {
    if (!requestId) return;
    const text = messageText.trim();
    if (text === '' && messageFiles.length === 0) return;
    setSending(true);
    setMessageError(null);
    try {
      const message = await sendServiceDeskMessage(requestId, { text, files: messageFiles });
      setMessages((prev) => [...prev, message]);
      setMessageText('');
      setMessageFiles([]);
      if (message.files.length > 0) {
        setTicket((prev) => (prev ? { ...prev, files: [...prev.files, ...message.files] } : prev));
      }
    } catch {
      setMessageError('Не удалось отправить сообщение');
    } finally {
      setSending(false);
    }
  };



  return (
    <dialog
      ref={dialogRef}
      className="client-modal sd-card"
      aria-labelledby="sd-card-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <button type="button" className="client-modal__close" aria-label="Закрыть" onClick={onClose}>
        ×
      </button>

      {status === 'loading' ? <p className="client-table-state">Загрузка…</p> : null}
      {status === 'denied' ? <p className="client-table-state">Нет доступа</p> : null}

      {status === 'error' ? (
        <div className="client-table-state client-table-state--error">
          <p className="client-table-state__text">Не удалось загрузить заявку</p>
          <button type="button" className="client-retry" onClick={reload}>
            Повторить
          </button>
        </div>
      ) : null}

      {status === 'ready' && ticket ? (
        <>
          <header className="sd-card__head">
            <span className="sd-card__number">{ticket.numberLabel}</span>
            <h2 className="sd-card__title" id="sd-card-title">
              {ticket.title}
            </h2>
            <span className="sd-card__status">{ticket.statusTitle}</span>
          </header>

          <div className="crm-tabs sd-card__tabs" role="tablist" aria-label="Карточка заявки">
            <button
              type="button"
              role="tab"
              className={`crm-tab${activeTab === 'main' ? ' crm-tab--active' : ''}`}
              aria-selected={activeTab === 'main'}
              onClick={() => setActiveTab('main')}
            >
              Общая
            </button>
            <button
              type="button"
              role="tab"
              className={`crm-tab${activeTab === 'chat' ? ' crm-tab--active' : ''}`}
              aria-selected={activeTab === 'chat'}
              onClick={() => setActiveTab('chat')}
            >
              Чат
            </button>
            <button
              type="button"
              role="tab"
              className={`crm-tab${activeTab === 'files' ? ' crm-tab--active' : ''}`}
              aria-selected={activeTab === 'files'}
              onClick={() => setActiveTab('files')}
            >
              Файлы
            </button>
            <button
              type="button"
              role="tab"
              className={`crm-tab${activeTab === 'history' ? ' crm-tab--active' : ''}`}
              aria-selected={activeTab === 'history'}
              onClick={() => setActiveTab('history')}
            >
              История
            </button>
          </div>

          {activeTab === 'main' ? (
            <div className="sd-card__body">
              <div className="sd-card__main">
              <dl className="sd-card__facts">
                <div className="sd-card__fact">
                  <dt>Направление</dt>
                  <dd>{ticket.directionTitle}</dd>
                </div>
                <div className="sd-card__fact">
                  <dt>Инициатор</dt>
                  <dd>{ticket.initiatorFullName}</dd>
                </div>
                <div className="sd-card__fact">
                  <dt>Дата создания</dt>
                  <dd>{formatDateTime(ticket.createdAt)}</dd>
                </div>
                <div className="sd-card__fact sd-card__fact--half">
                  <dt>Реакция</dt>
                  <dd>{reactionCell(ticket)}</dd>
                </div>
                <div className="sd-card__fact sd-card__fact--last">
                  <dt>Решение</dt>
                  <dd>{resolutionCell(ticket)}</dd>
                </div>
              </dl>

              <div className="sd-card__row">
                <label className="client-field sd-card__type" htmlFor="sd-card-type">
                  <span className="client-field__label">Тип запроса</span>
                  {isManager ? (
                    <select
                      id="sd-card-type"
                      className="client-field__input"
                      value={typeDraft}
                      onChange={(event) => {
                        setTypeDraft(event.target.value);
                        // Набор переходов зависит от типа: выбранный статус сбрасываем.
                        setStatusDraft('');
                        setStatusComment('');
                      }}
                      disabled={saving}
                    >
                      <option value="">Не выбран</option>
                      {typeOptions.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.title}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="sd-card__type-value">{ticket.requestTypeTitle || 'не задан'}</span>
                  )}
                </label>

                <div className="client-field sd-card__assignee">
                  <span className="client-field__label">Исполнитель</span>
                  {isManager ? (
                    <span className="sd-card__assignee-field">
                      <SearchSelect<ResponsibleUser>
                        id="sd-card-assignee"
                        value={assigneeDraft}
                        placeholder="Не назначен"
                        ariaLabel="Исполнитель"
                        getKey={(item) => item.id}
                        getLabel={(item) => item.fullName}
                        loadOptions={loadUserOptions}
                        disabled={saving}
                        onSelect={setAssigneeDraft}
                      />
                      {assigneeDraft ? (
                        <button
                          type="button"
                          className="sd-card__assignee-clear"
                          aria-label="Снять исполнителя"
                          title="Снять исполнителя"
                          onClick={() => setAssigneeDraft(null)}
                          disabled={saving}
                        >
                          ×
                        </button>
                      ) : null}
                    </span>
                  ) : (
                    <span className="sd-card__type-value">
                      {ticket.assigneeFullName || 'не назначен'}
                    </span>
                  )}
                </div>
              </div>

              {/* Поле «Проект»: под строкой «Тип запроса», во всю ширину, только для
                  тех, кто видит все заявки. Значение сохраняется сразу. */}
              {isManager ? (
                <div className="client-field sd-card__project">
                  <span className="client-field__label">Проект</span>
                  <span className="sd-card__project-field">
                    <SearchSelect<ProjectOption>
                      id="sd-card-project"
                      value={projectDraft}
                      placeholder="Не выбран"
                      ariaLabel="Проект"
                      getKey={(item) => item.id}
                      getLabel={(item) => item.title}
                      loadOptions={loadProjectOptions}
                      disabled={saving}
                      onSelect={(item) => {
                        // Очистка — только крестиком; ввод текста значение не сбрасывает.
                        if (item) void saveProject(item);
                      }}
                    />
                    {projectDraft ? (
                      <button
                        type="button"
                        className="sd-card__project-clear"
                        aria-label="Очистить проект"
                        title="Очистить проект"
                        onClick={() => void saveProject(null)}
                        disabled={saving}
                      >
                        ×
                      </button>
                    ) : null}
                  </span>
                </div>
              ) : null}

              <div className="client-field sd-card__observers">
                <span className="client-field__label">Наблюдатели</span>
                {canEdit ? (
                  <ObserversField
                    observers={observersDraft}
                    disabled={saving}
                    onAdd={addObserverDraft}
                    onRemove={removeObserverDraft}
                  />
                ) : (
                  <span className="sd-card__type-value">
                    {ticket.observers.length > 0
                      ? ticket.observers.map((item) => item.fullName).join(', ')
                      : 'нет'}
                  </span>
                )}
              </div>

          <section className="sd-card__description">
            <h3 className="sd-card__description-title">Описание</h3>
            <p
              className={`sd-card__description-text${
                ticket.description.trim() === '' ? ' sd-card__description-text--empty' : ''
              }`}
            >
              {ticket.description.trim() === '' ? 'Описание не указано' : ticket.description}
            </p>
          </section>
              </div>

              <aside className="sd-card__side">
                <div className="sd-card__side-block">
                  <h3 className="sd-card__side-title">Статус</h3>
                  <span className="sd-card__side-status">{ticket.statusTitle}</span>
                </div>

                {canEdit ? (
                  <div className="sd-card__side-block">
                    <h3 className="sd-card__side-title">Перевести в</h3>
                    {typeDirty ? (
                      <p className="sd-card__side-hint">
                        Сначала сохраните тип запроса — от него зависят статусы.
                      </p>
                    ) : ticket.nextStatuses.length > 0 ? (
                      <select
                        id="sd-card-status"
                        className="client-field__input"
                        aria-label="Новый статус заявки"
                        value={statusDraft}
                        onChange={(event) => {
                          setStatusDraft(event.target.value);
                          setStatusComment('');
                        }}
                        disabled={saving}
                      >
                        <option value="">Не менять</option>
                        {ticket.nextStatuses.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.title}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <p className="sd-card__side-hint">
                        {ticket.requestTypeId
                          ? 'Нет доступных переходов: у типа запроса не настроены статусы.'
                          : 'Нет доступных переходов: у заявки не выбран тип запроса.'}
                      </p>
                    )}
                  </div>
                ) : null}

                {statusTargetOption?.requiresComment ? (
                  <label
                    className="client-field sd-card__side-comment"
                    htmlFor="sd-card-status-comment"
                  >
                    <span className="client-field__label">
                      Комментарий <span className="client-field__required">*</span>
                    </span>
                    <textarea
                      id="sd-card-status-comment"
                      className="client-field__input client-field__textarea"
                      rows={2}
                      value={statusComment}
                      onChange={(event) => setStatusComment(event.target.value)}
                      disabled={saving}
                    />
                  </label>
                ) : null}

                {canEdit ? (
                  <div className="sd-card__side-block">
                    <button
                      type="button"
                      className="client-button client-button--primary sd-card__save"
                      onClick={() => void save()}
                      disabled={
                        saving ||
                        !dirty ||
                        (statusTargetOption?.requiresComment === true &&
                          statusComment.trim() === '')
                      }
                    >
                      {saving ? 'Сохранение…' : 'Сохранить'}
                    </button>
                    {actionError ? (
                      <p className="client-form__error" role="alert">
                        {actionError}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </aside>
            </div>
          ) : null}

          {activeTab === 'chat' ? (
            <div className="sd-chat">
              <div className="sd-chat__stream">
                {messagesStatus === 'loading' ? (
                  <p className="sd-card__empty">Загрузка сообщений…</p>
                ) : null}
                {messagesStatus === 'error' ? (
                  <p className="sd-card__empty">Не удалось загрузить сообщения</p>
                ) : null}
                {messagesStatus === 'ready' ? (
                  messages.length === 0 ? (
                    <p className="sd-card__empty">Сообщений пока нет</p>
                  ) : (
                    <ul className="sd-chat__list" ref={chatListRef} onScroll={handleChatScroll}>
                      {buildChatFeed(messages, user?.id ?? null).map((entry) => {
                        if (entry.kind === 'day') {
                          return (
                            <li className="sd-chat__day" key={entry.id}>
                              <span className="sd-chat__day-line" aria-hidden="true" />
                              <span className="sd-chat__day-label">{entry.label}</span>
                              <span className="sd-chat__day-line" aria-hidden="true" />
                            </li>
                          );
                        }
                        return (
                          <li
                            className={`sd-chat__series${entry.own ? ' sd-chat__series--own' : ''}`}
                            key={entry.id}
                          >
                            {entry.own ? null : (
                              <span
                                className={`sd-chat__avatar sd-chat__avatar--${chatAvatarTone(
                                  entry.messages[0].userFullName,
                                )}`}
                                aria-hidden="true"
                              >
                                {chatInitials(entry.messages[0].userFullName)}
                              </span>
                            )}
                            <div className="sd-chat__series-body">
                              {entry.own ? null : (
                                <span className="sd-chat__series-author">
                                  {entry.messages[0].userFullName}
                                </span>
                              )}
                              {entry.messages.map((message, messageIndex) => (
                                <div
                                  className={`sd-chat__msg${
                                    messageIndex === 0 ? ' sd-chat__msg--first' : ''
                                  }`}
                                  key={message.id}
                                >
                                  <div className="sd-chat__bubble">
                                    {message.text ? (
                                      <p className="sd-chat__text">{message.text}</p>
                                    ) : null}
                                    {message.files.length > 0 ? (
                                      <ul className="sd-chat__files">
                                        {message.files.map((file) => (
                                          <li className="sd-chat__file" key={file.id}>
                                            <span className="sd-chat__file-kind">
                                              {chatFileKind(file.mimeType)}
                                            </span>
                                            {file.mimeType.startsWith('image/') ? (
                                              <a
                                                className="sd-chat__file-thumb"
                                                href={serviceDeskFileUrl(file.id, false)}
                                                target="_blank"
                                                rel="noreferrer"
                                                title={file.fileName}
                                              >
                                                <img
                                                  src={serviceDeskFileUrl(file.id, false)}
                                                  alt={file.fileName}
                                                />
                                              </a>
                                            ) : null}
                                            <a
                                              className="sd-chat__file-name"
                                              href={
                                                file.mimeType.startsWith('image/')
                                                  ? serviceDeskFileUrl(file.id, false)
                                                  : serviceDeskFileUrl(file.id, true)
                                              }
                                              target="_blank"
                                              rel="noreferrer"
                                              title={file.fileName}
                                            >
                                              {file.fileName}
                                            </a>
                                            <span className="sd-chat__file-size">
                                              {formatFileSize(file.size)}
                                            </span>
                                            <a
                                              className="sd-chat__file-download"
                                              href={serviceDeskFileUrl(file.id, true)}
                                              title="Скачать"
                                              aria-label={`Скачать «${file.fileName}»`}
                                            >
                                              <svg
                                                viewBox="0 0 24 24"
                                                width="16"
                                                height="16"
                                                fill="none"
                                                stroke="currentColor"
                                                strokeWidth={1.6}
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                                aria-hidden="true"
                                              >
                                                <path d="M12 4v10m0 0 4-4m-4 4-4-4M5 20h14" />
                                              </svg>
                                            </a>
                                          </li>
                                        ))}
                                      </ul>
                                    ) : null}
                                    <span
                                      className="sd-chat__time"
                                      title={chatFullTime(message.createdAt)}
                                    >
                                      {chatTime(message.createdAt)}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )
                ) : null}
                {showNewButton ? (
                  <button type="button" className="sd-chat__new" onClick={scrollChatToBottom}>
                    ↓ Новые сообщения
                  </button>
                ) : null}
              </div>

              <div
                className={`sd-chat__composer${chatDragging ? ' sd-chat__composer--active' : ''}`}
                onDragOver={(event) => {
                  event.preventDefault();
                  if (!sending) setChatDragging(true);
                }}
                onDragLeave={() => setChatDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setChatDragging(false);
                  if (sending) return;
                  const list = Array.from(event.dataTransfer.files ?? []);
                  if (list.length > 0) void addMessageFiles(list);
                }}
              >
                <span className="sd-chat__hint">
                  Перетащите файлы сюда или прикрепите кнопкой. Файл можно отправить без текста.
                </span>
                <textarea
                  className="client-field__input client-field__textarea"
                  rows={2}
                  value={messageText}
                  placeholder="Написать сообщение…"
                  aria-label="Сообщение"
                  disabled={sending}
                  onChange={(event) => setMessageText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      void sendMessage();
                    }
                  }}
                />
                {messageFiles.length > 0 ? (
                  <ul className="sd-chat__pending">
                    {messageFiles.map((file, index) => (
                      <li className="sd-chat__pending-item" key={`${file.fileName}-${index}`}>
                        <span className="sd-chat__pending-name">{file.fileName}</span>
                        <button
                          type="button"
                          className="sd-chat__pending-remove"
                          aria-label={`Убрать файл: ${file.fileName}`}
                          onClick={() => removeMessageFile(index)}
                          disabled={sending}
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className="sd-chat__actions">
                  <button
                    type="button"
                    className="client-button client-button--secondary"
                    onClick={() => chatFileInputRef.current?.click()}
                    disabled={sending}
                  >
                    Прикрепить файл
                  </button>
                  <input
                    ref={chatFileInputRef}
                    className="sd-chat__file-input"
                    type="file"
                    multiple
                    aria-label="Прикрепить файл"
                    onChange={(event) => {
                      const list = Array.from(event.target.files ?? []);
                      event.target.value = '';
                      if (list.length > 0) void addMessageFiles(list);
                    }}
                  />
                  <button
                    type="button"
                    className="client-button client-button--primary"
                    onClick={() => void sendMessage()}
                    disabled={sending || (messageText.trim() === '' && messageFiles.length === 0)}
                  >
                    {sending ? 'Отправка…' : 'Отправить'}
                  </button>
                </div>
                {messageError ? (
                  <p className="client-form__error" role="alert">
                    {messageError}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}

          {activeTab === 'files' ? (
            <div className="sd-card__files-tab">
              <section className="sd-card__block">
                <h3 className="sd-card__block-title">Файлы заявки</h3>
                {ticket.files.length === 0 ? (
                  <p className="sd-card__empty">Вложений нет</p>
                ) : (
                  <ul className="sd-card__file-list">
                    {ticket.files.map((file) => (
                      <li className="sd-card__file-row" key={file.id}>
                        <a
                          className="sd-card__file-name"
                          href={serviceDeskFileUrl(file.id, false)}
                          target="_blank"
                          rel="noreferrer"
                          title="Открыть без скачивания"
                        >
                          {file.fileName}
                        </a>
                        <span className="sd-card__file-size">{formatFileSize(file.size)}</span>
                        <span className="sd-card__file-author">{file.userFullName || '—'}</span>
                        <span className="sd-card__file-date">{formatDateTime(file.createdAt)}</span>
                        <span className="sd-card__file-actions">
                          <a
                            className="sd-card__file-action"
                            href={serviceDeskFileUrl(file.id, false)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Открыть
                          </a>
                          <a
                            className="sd-card__file-action"
                            href={serviceDeskFileUrl(file.id, true)}
                          >
                            Скачать
                          </a>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {canEdit ? (
                <section className="sd-card__block">
                  <h3 className="sd-card__block-title">Добавить файлы</h3>
                  <AttachmentsField
                    files={[]}
                    disabled={uploading}
                    onChange={(list) => {
                      if (list.length > 0) void uploadFiles(list);
                    }}
                  />
                  {uploading ? <p className="sd-card__empty">Загрузка…</p> : null}
                </section>
              ) : null}
            </div>
          ) : null}

          {activeTab === 'history' ? (
            <ul className="sd-card__history">
              {(ticket.history ?? []).length === 0 ? (
                <li className="sd-card__history-empty">Записей нет</li>
              ) : (
                (ticket.history ?? []).map((entry) => (
                  <li className="sd-card__history-item" key={entry.id}>
                    <span className="sd-card__history-date">
                      {formatDateTime(entry.createdAt)}
                    </span>
                    <span className="sd-card__history-text">
                      {entry.userFullName} — {entry.description}
                    </span>
                  </li>
                ))
              )}
            </ul>
          ) : null}
        </>
      ) : null}
    </dialog>
  );
}
