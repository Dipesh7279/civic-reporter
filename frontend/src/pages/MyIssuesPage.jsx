import { useEffect, useState } from 'react';
import api from '../api';

const BADGE = {
  reported: 'bg-slate-100 text-slate-700',
  assigned: 'bg-blue-100 text-blue-700',
  in_progress: 'bg-amber-100 text-amber-800',
  resolved: 'bg-green-100 text-green-700',
  reopened: 'bg-red-100 text-red-700',
};
const label = (s) => s.replace('_', ' ');
const fmt = (d) => new Date(d).toLocaleString();

export default function MyIssuesPage() {
  const [issues, setIssues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);
  const [timeline, setTimeline] = useState([]);
  const [busyId, setBusyId] = useState(null);

  async function loadIssues() {
    try {
      const { data } = await api.get('/issues/mine');
      setIssues(data);
    } catch {
      setError('Could not load your issues');
    } finally {
      setLoading(false);
    }
  }

  async function loadTimeline(id) {
    try {
      const { data } = await api.get(`/issues/${id}/timeline`);
      setTimeline(data.timeline);
    } catch {
      setTimeline([]);
    }
  }

  useEffect(() => { loadIssues(); }, []);

  function toggle(id) {
    if (openId === id) return setOpenId(null);
    setOpenId(id);
    setTimeline([]);
    loadTimeline(id);
  }

  async function reopen(id) {
    setError('');
    setBusyId(id);
    try {
      await api.post(`/issues/${id}/reopen`, {});
      await loadIssues();
      await loadTimeline(id);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not reopen the issue');
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <p className="p-6 text-slate-600">Loading...</p>;

  return (
    <div className="mx-auto max-w-2xl space-y-3 p-6">
      <h1 className="text-xl font-semibold">My issues</h1>

      {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {issues.length === 0 && (
        <p className="rounded bg-white p-4 text-slate-600 shadow">
          You have not reported anything yet. Use "Report issue" in the menu.
        </p>
      )}

      {issues.map((i) => {
        const overdue = i.status !== 'resolved' && new Date(i.due_at) < new Date();
        return (
          <div key={i.id} className="rounded-lg bg-white shadow">
            <button onClick={() => toggle(i.id)} className="w-full p-4 text-left">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">#{i.id} {i.category}</span>
                <span className={`rounded px-2 py-0.5 text-xs ${BADGE[i.status]}`}>{label(i.status)}</span>
              </div>
              {i.description && <p className="mt-1 text-sm text-slate-600">{i.description}</p>}
              <p className="mt-2 text-xs text-slate-500">
                Reported {fmt(i.created_at)}
                {i.status !== 'resolved' && (
                  <> · Deadline {fmt(i.due_at)}{overdue && <span className="ml-1 text-red-600">(overdue)</span>}</>
                )}
                {i.escalation_level > 0 && <span className="ml-1 text-red-600">· Escalated</span>}
              </p>
            </button>

            {openId === i.id && (
              <div className="border-t px-4 py-3">
                <ol className="space-y-2 border-l-2 border-slate-200 pl-4">
                  {timeline.map((t, idx) => (
                    <li key={idx} className="text-sm">
                      <span className="font-medium">{label(t.new_status)}</span>
                      {t.note && <span className="text-slate-600"> - {t.note}</span>}
                      <div className="text-xs text-slate-500">{fmt(t.created_at)}</div>
                    </li>
                  ))}
                </ol>

                {i.status === 'resolved' && (
                  <button
                    onClick={() => reopen(i.id)}
                    disabled={busyId === i.id}
                    className="mt-3 rounded bg-red-600 px-3 py-1.5 text-sm text-white hover:bg-red-500 disabled:opacity-50"
                  >
                    {busyId === i.id ? 'Reopening...' : 'Problem not fixed? Reopen'}
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}