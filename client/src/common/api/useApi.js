/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Tiny data-fetching hook → { data, error, loading, reload, setData }.
 *   Every fetched screen uses it so loading / error / empty states are uniform.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './client.js';






// ============================================================================
// SMALL CACHE FOR PUBLIC PAGES
// ============================================================================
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






// ============================================================================
// HOOK: LOAD DATA FOR A PAGE
// CODE SEGMENT 137 - load data on any page: const { data, error, loading, reload } = useApi('/my-feature', { page });
//          Call reload() after saving, so the page shows the new data.
// ============================================================================
/**
 * @param {string|null} path   null = skip (e.g. waiting for an id)
 * @param {object} query       query params; refetches when they change
 * @param {{cache?: boolean}} [options]  cache: show the last response at once,
 *        then refresh in the background (loading stays false while cached).
 */
export function useApi(path, query, options) {
  const queryKey = JSON.stringify(query || {});
  const requestKey = path ? `${path}?${queryKey}` : null;
  const cacheKey = options?.cache && requestKey ? requestKey : null;
  const cached = cacheKey ? memory.get(cacheKey) : undefined;
  // Remembered while the page is open (changing one redraws it): data, error, loading.
  const [data, setData] = useState(cached ?? null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(Boolean(path) && cached === undefined);

  // Counts the requests. An answer from an older request is ignored, so a slow old answer cannot
  // replace a newer one.
  const reqId = useRef(0);
  const prevKey = useRef(requestKey);


  // Invalidate any in-flight request when unmounting.
  useEffect(() => () => { reqId.current += 1; }, []);

  const load = useCallback(async () => {
    const keyChanged = prevKey.current !== requestKey;
    prevKey.current = requestKey;

    if (!path) {
      // Clear stale data/loading and cancel any in-flight response (#109).
      reqId.current += 1;
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }

    const id = ++reqId.current;
    const hit = cacheKey ? memory.get(cacheKey) : undefined;
    if (keyChanged) {
      setData(hit !== undefined ? hit : null);
    }
    if (hit === undefined) setLoading(true);
    else setLoading(false);
    setError(null);

    // Try it; if the server refuses, show the message.
    try {
      const result = await api(path, { query: JSON.parse(queryKey) });
      if (cacheKey) remember(cacheKey, result);
      if (id === reqId.current) setData(result);
    } catch (err) {
      if (id === reqId.current) setError(err);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [path, queryKey, requestKey, cacheKey]);


  // Runs when the page opens and when load changes.
  useEffect(() => {
    load();
  }, [load]);

  return { data, error, loading, reload: load, setData };
}
