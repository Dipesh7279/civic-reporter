import { useEffect, useState } from 'react';
import api from '../api';

export default function Dispatch({ revision, onAssigned }) {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    api
      .get('/issues/unassigned')
      .then(({ data }) => {
        if (active) setRows(data);
      })
      .catch(() => {
        if (active) setError('Dispatch queue unavailable');
      });
    return () => {
      active = false;
    };
  }, [revision]);
  async function assign(e, id) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    try {
      await api.post(`/issues/${id}/assign`, Object.fromEntries(form));
      setError('');
      onAssigned();
    } catch (err) {
      setError(err.response?.data?.error || 'Assignment failed');
    }
  }
  return (
    <section className="rounded-lg bg-white p-4 shadow">
      <h2 className="font-semibold">Unassigned cases ({rows.length})</h2>
      {error && <p role="alert">{error}</p>}
      {rows.map((r) => (
        <form className="space-y-2 border-t py-3" key={r.id} onSubmit={(e) => assign(e, r.id)}>
          <strong>
            #{r.id} {r.category} · {r.ward}
          </strong>
          <p>{r.reason}</p>
          <p>
            {r.age_minutes} minutes waiting · Due {new Date(r.due_at).toLocaleString()}
          </p>
          {r.candidates.length ? (
            <>
              <select aria-label="Eligible assignee" name="assignee_id">
                {r.candidates.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.role})
                  </option>
                ))}
              </select>
              <input
                aria-label="Routing reason"
                name="reason"
                required={r.candidates[0].role === 'senior'}
                maxLength={160}
                placeholder="Routing reason"
              />
              <button className="rounded bg-slate-800 px-3 py-1 text-white">Assign case</button>
            </>
          ) : (
            <p>No senior fallback is available.</p>
          )}
        </form>
      ))}
    </section>
  );
}
