/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Tiny data-fetching hook → { data, error, loading, reload, setData }.
 *   Every fetched screen uses it so loading / error / empty states are uniform.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './client.js';

/**
 * @param {string|null} path   null = skip (e.g. waiting for an id)
 * @param {object} query       query params; refetches when they change
 */
export function useApi(path, query) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(Boolean(path));
  const queryKey = JSON.stringify(query || {});
  const reqId = useRef(0);

  const load = useCallback(async () => {
    if (!path) return;
    const id = ++reqId.current;
    setLoading(true);
    setError(null);
    try {
      const result = await api(path, { query: JSON.parse(queryKey) });
      if (id === reqId.current) setData(result);
    } catch (err) {
      if (id === reqId.current) setError(err);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [path, queryKey]);

  useEffect(() => {
    load();
  }, [load]);

  return { data, error, loading, reload: load, setData };
}
