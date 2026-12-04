import { useRef, useState } from 'react';
import api from '../api';
import useRemote from '../useRemote';
import CaseDetail from '../components/CaseDetail';
import RepairForm from '../components/RepairForm';
import Dispatch from '../components/Dispatch';
import { useAuth } from '../context/useAuth';

const BADGE = {
  reported: 'bg-slate-100 text-slate-700',
  assigned: 'bg-blue-100 text-blue-700',
  in_progress: 'bg-amber-100 text-amber-800',
  reopened: 'bg-red-100 text-red-700',
};
const label = (s) => s.replace('_', ' ');
const fmt = (d) => new Date(d).toLocaleString();

export default function QueuePage() {
  const { user } = useAuth();
  const { data: issues, error: loadError, revision, refresh: load } = useRemote('/issues/assigned');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const startRequests = useRef(new Map());
  const [open, setOpen] = useState(null);

  async function move(id, status) {
    setError('');
    setBusyId(id);
    try {
      if (!startRequests.current.has(id)) startRequests.current.set(id, crypto.randomUUID());
      await api.patch(`/issues/${id}/status`, { status, request_id: startRequests.current.get(id) });

      startRequests.current.delete(id);
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not update the issue');
    } finally {
      setBusyId(null);
    }
  }

  if (!issues && loadError) return <p role="alert">{loadError}</p>;
  if (!issues) return <p className="p-6 text-slate-600">Loading...</p>;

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

      {user.role === 'admin' && <Dispatch revision={revision} onAssigned={load} />}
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
                const canStart = i.assigned_to === user.id && ['assigned', 'reopened'].includes(i.status);
                const canResolve = i.assigned_to === user.id && i.status === 'in_progress';
                return (
                  <tr key={i.id} className={`border-t align-top ${overdue ? 'bg-red-50' : ''}`}>
                    <td className="px-3 py-3 font-semibold">{i.priority}</td>
                    <td className="px-3 py-3">
                      <div className="font-medium">
                        #{i.id} {i.category}
                      </div>
                      {i.description && <div className="text-slate-600">{i.description}</div>}
                      <div className="mt-1 text-xs text-slate-500">
                        {i.upvotes} upvote(s)
                        {i.escalation_level > 0 && (
                          <span className="ml-1 text-red-600">· Escalated (level {i.escalation_level})</span>
                        )}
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
                      <button
                        className="block underline"
                        onClick={() => setOpen(open === i.id ? null : i.id)}
                      >
                        Case history
                      </button>
                      {open === i.id && <CaseDetail id={i.id} revision={revision} />}
                      <span className={`rounded px-2 py-0.5 text-xs ${BADGE[i.status]}`}>
                        {label(i.status)}
                      </span>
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
                      {canResolve && <RepairForm id={i.id} onSaved={load} />}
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
