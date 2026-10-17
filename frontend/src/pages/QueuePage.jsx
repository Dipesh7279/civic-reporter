import { useEffect, useState } from 'react';
import api from '../api';

const BADGE = {
  reported: 'bg-slate-100 text-slate-700',
  assigned: 'bg-blue-100 text-blue-700',
  in_progress: 'bg-amber-100 text-amber-800',
  reopened: 'bg-red-100 text-red-700',
};
const label = (s) => s.replace('_', ' ');
const fmt = (d) => new Date(d).toLocaleString();

export default function QueuePage() {
  const [issues, setIssues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notes, setNotes] = useState({});
  const [busyId, setBusyId] = useState(null);

  async function load() {
    try {
      const { data } = await api.get('/issues/assigned');
      setIssues(data);
      setError('');
    } catch {
      setError('Could not load the queue');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function move(id, status) {
    setError('');
    setBusyId(id);
    try {
      await api.patch(`/issues/${id}/status`, { status, note: notes[id] || '' });
      setNotes((n) => ({ ...n, [id]: '' }));
      await load();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not update the issue');
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <p className="p-6 text-slate-600">Loading...</p>;

  const overdueCount = issues.filter((i) => Number(i.overdue) === 1).length;

  return (
    <div className="mx-auto max-w-5xl space-y-3 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Issue queue</h1>
          <p className="text-sm text-slate-600">
            {issues.length} open, {overdueCount} overdue. Sorted by priority.
          </p>
        </div>
        <button onClick={load} className="rounded bg-slate-200 px-3 py-1.5 text-sm hover:bg-slate-300">
          Refresh
        </button>
      </div>

      {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {issues.length === 0 && (
        <p className="rounded bg-white p-4 text-slate-600 shadow">Nothing in your queue.</p>
      )}

      {issues.length > 0 && (
        <div className="overflow-x-auto rounded-lg bg-white shadow">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Priority</th>
                <th className="px-3 py-2">Issue</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Deadline</th>
                <th className="px-3 py-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {issues.map((i) => {
                const overdue = Number(i.overdue) === 1;
                const canStart = i.status === 'assigned' || i.status === 'reopened';
                const canResolve = i.status === 'in_progress';
                return (
                  <tr key={i.id} className={`border-t align-top ${overdue ? 'bg-red-50' : ''}`}>
                    <td className="px-3 py-3 font-semibold">{i.priority}</td>
                    <td className="px-3 py-3">
                      <div className="font-medium">#{i.id} {i.category}</div>
                      {i.description && <div className="text-slate-600">{i.description}</div>}
                      <div className="mt-1 text-xs text-slate-500">
                        {i.upvotes} upvote(s)
                        {i.escalation_level > 0 && <span className="ml-1 text-red-600">· Escalated (level {i.escalation_level})</span>}
                        <a
                          className="ml-2 underline"
                          target="_blank"
                          rel="noreferrer"
                          href={`https://www.openstreetmap.org/?mlat=${i.latitude}&mlon=${i.longitude}#map=18/${i.latitude}/${i.longitude}`}
                        >
                          View on map
                        </a>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span className={`rounded px-2 py-0.5 text-xs ${BADGE[i.status]}`}>{label(i.status)}</span>
                    </td>
                    <td className="px-3 py-3 text-xs">
                      {fmt(i.due_at)}
                      {overdue && <div className="font-medium text-red-600">Overdue</div>}
                    </td>
                    <td className="px-3 py-3">
                      {canStart && (
                        <button
                          onClick={() => move(i.id, 'in_progress')}
                          disabled={busyId === i.id}
                          className="rounded bg-blue-600 px-3 py-1.5 text-white hover:bg-blue-500 disabled:opacity-50"
                        >
                          Start
                        </button>
                      )}
                      {canResolve && (
                        <div className="space-y-2">
                          <input
                            className="w-44 rounded border border-slate-300 px-2 py-1"
                            placeholder="Note (optional)"
                            value={notes[i.id] || ''}
                            onChange={(e) => setNotes({ ...notes, [i.id]: e.target.value })}
                          />
                          <button
                            onClick={() => move(i.id, 'resolved')}
                            disabled={busyId === i.id}
                            className="block rounded bg-green-600 px-3 py-1.5 text-white hover:bg-green-500 disabled:opacity-50"
                          >
                            Resolve
                          </button>
                        </div>
                      )}
                      {!canStart && !canResolve && <span className="text-xs text-slate-400">No action</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}