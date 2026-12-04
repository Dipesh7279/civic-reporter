import { useCallback, useEffect, useState } from 'react';
import api from './api';

export default function useRemote(path, parentRevision = 0) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    api
      .get(path, { signal: controller.signal })
      .then((r) => {
        setData(r.data);
        setError('');
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.response?.data?.error || 'Could not load this view');
      });
    return () => controller.abort();
  }, [path, revision, parentRevision]);
  return { data, error, refresh, revision };
}
