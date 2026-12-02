import { rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DB_FILE = join(PROJECT_ROOT, 'data', `_sd3-${process.pid}.db`);
process.env.FINCODE_DB = DB_FILE;
for (const suffix of ['', '-wal', '-shm']) rmSync(`${DB_FILE}${suffix}`, { force: true });

const { startAppServer } = await import('../server/index.mjs');
const server = await startAppServer({ port: 0, host: '127.0.0.1' });
const base = server.url;

async function call(path, { method = 'GET', body, cookie } = {}) {
  const response = await fetch(`${base}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }
  return { status: response.status, payload, cookie: response.headers.get('set-cookie') };
}

const minich = (await call('/auth/login', { method: 'POST', body: { login: 'minich', password: '111111' } }))
  .cookie?.split(';')[0];
const dikan = (await call('/auth/login', { method: 'POST', body: { login: 'dikan', password: '444444' } }))
  .cookie?.split(';')[0];

const users = await call('/users', { cookie: minich });
const byName = new Map(users.payload.items.map((user) => [user.full_name, user.id]));
const dikanId = byName.get('Дикан Владимир Владимирович');

const created = await call('/service-desk/tickets', {
  method: 'POST',
  cookie: dikan,
  body: { title: 'Не печатает принтер', description: 'Принтер в бухгалтерии не печатает' },
});
console.log(JSON.stringify({ create: created.status, number: created.payload?.number_label, status: created.payload?.status_code }));
const ticketId = created.payload?.id;

const missing = await call('/service-desk/tickets', {
  method: 'POST',
  cookie: dikan,
  body: { title: '', description: '' },
});
console.log(JSON.stringify({ validation: missing.status, fields: Object.keys(missing.payload?.error?.fieldErrors ?? {}) }));

const initiatorList = await call('/service-desk/tickets', { cookie: dikan });
const fullList = await call('/service-desk/tickets', { cookie: minich });
console.log(JSON.stringify({ initiatorList: initiatorList.payload?.items?.length, fullList: fullList.payload?.items?.length }));

const second = await call('/service-desk/tickets', {
  method: 'POST',
  cookie: minich,
  body: { title: 'Заявка IT', description: 'Внутренняя заявка' },
});
const hidden = await call(`/service-desk/tickets/${second.payload.id}`, { cookie: dikan });
console.log(JSON.stringify({ hiddenTicket: hidden.status, message: hidden.payload?.error?.message }));

const comment = await call(`/service-desk/tickets/${ticketId}/comments`, {
  method: 'POST',
  cookie: minich,
  body: { text: 'Возьму в работу', mention_user_ids: [dikanId] },
});
console.log(JSON.stringify({ comment: comment.status, author: comment.payload?.author_full_name, mentions: comment.payload?.mentions?.length }));

const observer = await call(`/service-desk/tickets/${second.payload.id}/observers`, {
  method: 'POST',
  cookie: minich,
  body: { user_id: dikanId },
});
const observed = await call(`/service-desk/tickets/${second.payload.id}`, { cookie: dikan });
console.log(JSON.stringify({ observer: observer.status, observers: observer.payload?.items?.length, nowVisible: observed.status }));

const attachment = await call('/service-desk/attachments', {
  method: 'POST',
  cookie: dikan,
  body: {
    ticket_id: ticketId,
    file_name: 'screen.png',
    mime_type: 'image/png',
    data_base64: Buffer.from('test-file').toString('base64'),
  },
});
const fileResponse = await fetch(`${base}/api/service-desk/attachments/${attachment.payload?.item?.id}`, {
  headers: { Cookie: dikan },
});
console.log(JSON.stringify({ attachment: attachment.status, size: attachment.payload?.item?.size, file: fileResponse.status, type: fileResponse.headers.get('content-type') }));

const project = await call('/service-desk/projects', {
  method: 'POST',
  cookie: dikan,
  body: { title: 'Внутренние доработки', code: 'INT', description: '' },
});
const archive = await call(`/service-desk/projects/${project.payload?.id}`, {
  method: 'PATCH',
  cookie: dikan,
  body: { state: 'archived' },
});
const archiveFull = await call(`/service-desk/projects/${project.payload?.id}`, {
  method: 'PATCH',
  cookie: minich,
  body: { state: 'archived' },
});
console.log(JSON.stringify({ project: project.status, archiveByUser: archive.status, archiveByFull: archiveFull.status }));

const titlePatch = await call(`/service-desk/tickets/${ticketId}`, {
  method: 'PATCH',
  cookie: dikan,
  body: { title: 'Принтер не печатает' },
});
const classification = await call(`/service-desk/tickets/${ticketId}`, {
  method: 'PATCH',
  cookie: dikan,
  body: { ticket_type_code: 'hardware' },
});
const classificationFull = await call(`/service-desk/tickets/${ticketId}`, {
  method: 'PATCH',
  cookie: minich,
  body: { ticket_type_code: 'hardware', equipment_kind_code: 'printer', work_kind_code: 'repair' },
});
console.log(JSON.stringify({ titlePatch: titlePatch.status, classificationByUser: classification.status, classificationByFull: classificationFull.status, type: classificationFull.payload?.ticket_type_code }));

const history = await call(`/service-desk/tickets/${ticketId}/history`, { cookie: dikan });
console.log(JSON.stringify({ history: history.status, entries: history.payload?.items?.map((item) => item.description) }));

await server.close();
for (const suffix of ['', '-wal', '-shm']) rmSync(`${DB_FILE}${suffix}`, { force: true });
