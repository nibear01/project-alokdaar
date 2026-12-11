/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Tiny data-fetching hook → { data, error, loading, reload, setData }.
 *   Every fetched screen uses it so loading / error / empty states are uniform.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './client.js';

// Stale-while-revalidate cache for public, non-personal reads (opt-in via
// { cache: true }). Kept in sessionStorage so a reload paints instantly too.
const STORE = 'alokdaar.apiCache';
const memory = new Map(Object.entries(readStore()));
function readStore() {
  try { return JSON.parse(sessionStorage.getItem(STORE) || '{}'); } catch { return {}; }
}
function remember(key, value) {
  memory.set(key, value);
  try { sessionStorage.setItem(STORE, JSON.stringify(Object.fromEntries(memory))); } catch { /* quota / private mode */ }
}

/**
 * @param {string|null} path   null = skip (e.g. waiting for an id)
 * @param {object} query       query params; refetches when they change
 * @param {{cache?: boolean}} [options]  cache: show the last response at once,
 *        then refresh in the background (loading stays false while cached).
 */
export function useApi(path, query, options) {
  const queryKey = JSON.stringify(query || {});
  const cacheKey = options?.cache && path ? `${path}?${queryKey}` : null;
  const cached = cacheKey ? memory.get(cacheKey) : undefined;
  const [data, setData] = useState(cached ?? null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(Boolean(path) && cached === undefined);
  const reqId = useRef(0);

  const load = useCallback(async () => {
    if (!path) return;
    const id = ++reqId.current;
    if (!cacheKey || !memory.has(cacheKey)) setLoading(true);
    setError(null);
    try {
      const result = await api(path, { query: JSON.parse(queryKey) });
      if (cacheKey) remember(cacheKey, result);
      if (id === reqId.current) setData(result);
    } catch (err) {
      if (id === reqId.current) setError(err);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [path, queryKey, cacheKey]);

  useEffect(() => {
    load();
  }, [load]);

  return { data, error, loading, reload: load, setData };
}
