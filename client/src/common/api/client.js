/**
 * OWNER: Common (shared by all members)
 * PURPOSE: One fetch wrapper for every screen.
 *   - Base URL `/api` (Vite proxies it to the Express server in dev).
 *   - Adds `Authorization: Bearer <access token>` (token kept in memory only).
 *   - On 401 INVALID_TOKEN it calls POST /auth/refresh once (httpOnly cookie)
 *     and retries the original request.
 *   - Throws ApiError carrying the server's `{ error, code, details }` shape.
 */

const BASE = import.meta.env.VITE_API_BASE || '/api';

let accessToken = null;
let refreshing = null; // shared promise so parallel 401s trigger one refresh
let onSessionExpired = () => {};

export function setAccessToken(token) {
  accessToken = token;
}

export function setSessionExpiredHandler(fn) {
  onSessionExpired = fn;
}

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error || `Request failed (${status})`);
    this.status = status;
    this.code = body?.code || 'UNKNOWN';
    this.details = body?.details;
  }
}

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

export async function refreshAccessToken() {
  if (!refreshing) {
    refreshing = fetch(`${BASE}/auth/refresh`, { method: 'POST', credentials: 'include' })
      .then(async (r) => {
        if (!r.ok) throw new ApiError(r.status, await r.json().catch(() => null));
        const data = await r.json();
        accessToken = data.accessToken;
        return data;
      })
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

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

  if (res.status === 401 && !retried && !path.startsWith('/auth/')) {
    try {
      await refreshAccessToken();
      return api(path, opts, true);
    } catch {
      accessToken = null;
      onSessionExpired();
    }
  }

  if (raw) {
    if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
    return res;
  }

  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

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
