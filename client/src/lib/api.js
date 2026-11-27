// One shared API helper keeps auth tokens out of components and frontend .env files.
let accessToken = null;
let refreshPending = null;
export function getAccessToken() { return accessToken; }
export function setAccessToken(token) { accessToken = token; }

async function readResponse(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

// Reuse one refresh request when several components load at once.
async function refreshSession() {
  if (!refreshPending) {
    refreshPending = fetch('/api/auth/refresh', { method: 'POST', credentials: 'same-origin' })
      .then(readResponse).catch(() => null).finally(() => { refreshPending = null; });
  }
  return refreshPending;
}

export async function api(path, options = {}, retry = true) {
  const headers = { ...options.headers };
  if (options.body && !(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  let response;
  try {
    response = await fetch(path, { ...options, headers, credentials: 'same-origin' });
  } catch {
    throw new Error('Cannot reach the backend. Check MongoDB and start the project with npm run dev.');
  }
  if (response.status === 401 && retry && path !== '/api/auth/refresh') {
    const session = await refreshSession();
    if (session?.token) {
      accessToken = session.token;
      return api(path, options, false);
    }
  }
  return readResponse(response);
}

export async function restoreSession() {
  const session = await refreshSession();
  if (session?.token) accessToken = session.token;
  return session?.user || null;
}
