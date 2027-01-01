/**
 * OWNER: Common (shared by all members)
 * PURPOSE: One fetch wrapper for every screen.
 *   - Base URL `/api` (Vite proxies it to the Express server in dev).
 *   - Adds `Authorization: Bearer <access token>` (token kept in memory only).
 *   - On 401 INVALID_TOKEN it calls POST /auth/refresh once (httpOnly cookie)
 *     and retries the original request.
 *   - Coordinates refreshes across browser tabs (navigator.locks + BroadcastChannel)
 *     so simultaneous tab expiries share one refresh instead of racing.
 *   - Throws ApiError carrying the server's `{ error, code, details }` shape.
 */






// ============================================================================
// SETTINGS
// ============================================================================
const BASE = import.meta.env.VITE_API_BASE || '/api';




// Unauthenticated auth endpoints that should never trigger a 401 refresh-and-retry.
// Bearer-protected endpoints (/auth/me, /auth/sessions, /auth/logout-all) DO refresh & retry (#6).
export const NO_REFRESH_AUTH_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/verify-otp',
  '/auth/resend-otp',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/logout',
]);




export function shouldSkipAuthRefresh(path) {
  const clean = String(path || '').split('?')[0].replace(/\/+$/, '');
  return NO_REFRESH_AUTH_PATHS.has(clean);
}






// ============================================================================
// LOGIN TOKEN KEPT IN MEMORY
// ============================================================================
// The token is not in localStorage, because any script on the page could read it there.
let accessToken = null;
let currentUserId = null;
let lastRefreshed = null; // { data, at }
let refreshing = null; // shared promise so parallel 401s trigger one refresh




let onSessionExpired = () => {};




let onUserChanged = () => {};






// ============================================================================
// KEEP SEVERAL BROWSER TABS IN STEP
// ============================================================================
const AUTH_CHANNEL_NAME = 'alokdaar:auth';
const REFRESH_LOCK_NAME = 'alokdaar:auth:refresh';
const CROSS_TAB_FRESH_MS = 10_000;




/** Auth failures that mean the refresh session itself is dead (never network/429/5xx). */
export function isAuthFailure(err) {
  return Boolean(err && (err.status === 401 || err.status === 403));
}




let authChannel = null;




if (typeof BroadcastChannel !== 'undefined') {
  try {
    authChannel = new BroadcastChannel(AUTH_CHANNEL_NAME);

    authChannel.onmessage = (ev) => {
      const msg = ev?.data;

      if (msg?.type === 'logout') {
        accessToken = null;
        currentUserId = null;
        lastRefreshed = null;
        onSessionExpired();
        return;
      }

      if (msg?.type === 'refreshed' && msg.data?.accessToken) {
        const nextUserId = msg.data.user?.id ?? null;
        const switched = currentUserId !== null && nextUserId !== null && Number(nextUserId) !== Number(currentUserId);
        accessToken = msg.data.accessToken;
        if (nextUserId !== null) currentUserId = nextUserId;
        lastRefreshed = { data: msg.data, at: Date.now() };

        // Another tab signed into a different account: update React user state so
        // this tab never shows one identity while sending requests as another.
        if (switched && msg.data.user) onUserChanged(msg.data.user);
      }
    };
  } catch {
    authChannel = null;
  }
}




// Called after login, refresh and logout.
export function setAccessToken(token, userId = undefined) {
  accessToken = token;

  if (!token) {
    lastRefreshed = null;
    currentUserId = null;
  } else if (userId !== undefined) {
    currentUserId = userId;
  }
}




export function broadcastLogout() {
  try {
    authChannel?.postMessage({ type: 'logout' });
  } catch {
    /* channel closed or unsupported */
  }
}




export function setSessionExpiredHandler(fn) {
  onSessionExpired = fn;
}




export function setUserChangedHandler(fn) {
  onUserChanged = fn;
}






// ============================================================================
// ERROR TYPE AND URL BUILDER
// ============================================================================
// Every failed request throws this. err.code is the short code from the server.
export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error || `Request failed (${status})`);
    this.status = status;
    this.code = body?.code || 'UNKNOWN';
    this.details = body?.details;
  }
}




// Skips empty filters, so ?search=&page=1 becomes ?page=1.
function buildUrl(path, query) {
  const url = `${BASE}${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  Object.entries(query).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  });
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}






// ============================================================================
// TOKEN FOR LIVE NOTIFICATIONS
// ============================================================================
/**
 * A token good for at least `minSeconds` more, for the live-notification socket
 * (it is sent as the socket's first message, never in the URL). Refreshes first
 * when the current one is missing or about to expire.
 */
export async function getFreshAccessToken(minSeconds = 30) {
  const exp = tokenExpiry(accessToken);
  if (accessToken && exp && exp - Date.now() / 1000 > minSeconds) return accessToken;
  const data = await refreshAccessToken();
  return data.accessToken;
}




function tokenExpiry(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part)).exp || null;
  } catch {
    return null;
  }
}




/** ws(s)://…/api/ws: VITE_WS_URL when the API lives on another host (Vercel can't proxy sockets). */
export function socketUrl() {
  if (import.meta.env.VITE_WS_URL) return import.meta.env.VITE_WS_URL;
  if (/^https?:\/\//.test(BASE)) return `${BASE.replace(/^http/, 'ws')}/ws`;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${BASE}/ws`;
}






// ============================================================================
// GET A NEW TOKEN WHEN THE OLD ONE EXPIRES
// ============================================================================
async function performRefreshFetch() {
  const r = await fetch(`${BASE}/auth/refresh`, { method: 'POST', credentials: 'include' });

  // Check first: stop with an error if this is wrong.
  if (!r.ok) throw new ApiError(r.status, await r.json().catch(() => null));
  const data = await r.json();
  const nextUserId = data.user?.id ?? null;
  const switched = currentUserId !== null && nextUserId !== null && Number(nextUserId) !== Number(currentUserId);
  accessToken = data.accessToken;
  if (nextUserId !== null) currentUserId = nextUserId;
  lastRefreshed = { data, at: Date.now() };
  if (switched && data.user) onUserChanged(data.user);

  try {
    authChannel?.postMessage({ type: 'refreshed', data });
  } catch {
    /* channel closed or unsupported */
  }

  return data;
}




async function coordinatedRefresh() {
  const tokenBeforeLock = accessToken;


  const run = async () => {
    // If another tab refreshed while we waited for the lock and broadcast a
    // fresh token with >30s left, reuse it instead of issuing a second refresh (#5).
    if (
      lastRefreshed &&
      Date.now() - lastRefreshed.at < CROSS_TAB_FRESH_MS &&
      accessToken &&
      accessToken !== tokenBeforeLock
    ) {
      const exp = tokenExpiry(accessToken);
      if (exp && exp - Date.now() / 1000 > 30) {
        return lastRefreshed.data;
      }
    }

    return performRefreshFetch();
  };


  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request(REFRESH_LOCK_NAME, run);
  }
  return run();
}




// If ten requests fail together, they all wait for the same one refresh.
export async function refreshAccessToken() {
  if (!refreshing) {
    refreshing = coordinatedRefresh().finally(() => {
      refreshing = null;
    });
  }

  return refreshing;
}






// ============================================================================
// MAIN FUNCTION: CALL THE SERVER
// CODE SEGMENT 135 - call the server from any page:
//          const data = await api('/my-feature', { method: 'POST', body: { name } });
// ============================================================================
/**
 * @param {string} path  e.g. '/discovery/programs'
 * @param {{ method?, body?, query?, raw?, auth? }} opts
 *   raw: return the Response (CSV downloads, HTML)
 */
export async function api(path, opts = {}, retried = false) {
  const { method = 'GET', body, query, raw = false } = opts;
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const res = await fetch(buildUrl(path, query), {
    method,
    headers,
    credentials: 'include',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401 && !retried && !shouldSkipAuthRefresh(path)) {
    try {
      await refreshAccessToken();
      return api(path, opts, true);
    } catch (refreshErr) {
      // Only treat real auth failures (401/403) as an expired session; keep the
      // session intact on network errors, 429 or 5xx so the user can retry.
      if (isAuthFailure(refreshErr)) {
        accessToken = null;
        currentUserId = null;
        lastRefreshed = null;
        onSessionExpired();
      } else {
        throw refreshErr;
      }
    }
  }

  if (raw) {
    // Check first: stop with an error if this is wrong.
    if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
    return res;
  }

  const data = res.status === 204 ? null : await res.json().catch(() => null);

  // Check first: stop with an error if this is wrong.
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}






// ============================================================================
// DOWNLOAD A FILE
// CODE SEGMENT 136 - a "Download CSV / PDF" button: downloadFile('/path', filters, 'name.csv').
// ============================================================================
/** Download a CSV (or any file) from an authenticated endpoint. */
export async function downloadFile(path, query, filename) {
  const res = await api(path, { query, raw: true });
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
