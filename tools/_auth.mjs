/**
 * Общий помощник тестов: вход на тестовом сервере.
 * Возвращает строку Cookie для последующих запросов к API.
 */

/** Вход и сессионная cookie; по умолчанию — Минич Антон Андреевич. */
export async function loginCookie(base, login = 'minich', password = '111111') {
  const response = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login, password }),
  });
  if (!response.ok) {
    throw new Error(`Не удалось войти в тестовом сервере: статус ${response.status}`);
  }
  const setCookie = response.headers.get('set-cookie') ?? '';
  const match = /fincode_session=([^;]*)/.exec(setCookie);
  if (!match) throw new Error('Сервер не выдал сессионную cookie');
  return `fincode_session=${match[1]}`;
}
