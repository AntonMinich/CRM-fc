/**
 * Проверки видимости заявок Service Desk.
 * Запуск: node tools/check-service-desk-access.mjs
 */

import {
  SERVICE_DESK_ADMIN_USER_ID,
  canViewTicket,
} from '../server/serviceDeskAccess.mjs';

let failures = 0;
let checks = 0;

function check(ok, label) {
  checks += 1;
  console.log(`${ok ? '  ✓' : '  ✗'} ${label}`);
  if (!ok) failures += 1;
}

const INITIATOR = 'usr-initiator';
const STRANGER = 'usr-stranger';
const ticket = { id: 'sd-1', initiator_user_id: INITIATOR };

check(canViewTicket(INITIATOR, ticket) === true, 'Инициатор видит свою заявку');
check(canViewTicket(STRANGER, ticket) === false, 'Чужой пользователь заявку не видит');
check(
  canViewTicket(SERVICE_DESK_ADMIN_USER_ID, ticket) === true,
  'Администратор видит любую заявку',
);

console.log('');
console.log(failures === 0 ? `Все проверки пройдены (${checks}).` : `Ошибок: ${failures} из ${checks}.`);
if (failures > 0) process.exitCode = 1;
