import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '../services/api.js';

/** GET a resource with params; re-fetches when the serialised params change. */
export function useApi(url, params = undefined, { enabled = true } = {}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(enabled);
  const key = JSON.stringify(params ?? {});
  const seq = useRef(0);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!enabled || !url) return;
    const n = ++seq.current;
    if (!silent) setLoading(true);
    try {
      const res = await api.get(url, { params: JSON.parse(key) });
      if (n === seq.current) {
        setData(res.data);
        setError(null);
      }
    } catch (err) {
      if (n === seq.current) setError(errorMessage(err));
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, [url, key, enabled]);

  useEffect(() => { load(); }, [load]);

  return { data, error, loading, reload: load, setData };
}
