import { useState } from 'react';
import { Link } from 'react-router-dom';
import useRemote from '../useRemote';
import CaseDetail from '../components/CaseDetail';

export default function MyIssuesPage() {
  const { data, error, refresh, revision } = useRemote('/issues/mine');
  const [open, setOpen] = useState(null);
  return (
    <main className="mx-auto max-w-2xl space-y-4 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">My issues</h1>
        <button className="rounded bg-slate-200 px-3 py-1" onClick={refresh}>
          Refresh
        </button>
      </header>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p>Loading issues…</p>}
      {data?.length === 0 && (
        <p>
          No cases yet.{' '}
          <Link className="underline" to="/report">
            Report an issue
          </Link>
        </p>
      )}
      {data?.map((i) => (
        <article key={i.id} className="rounded-lg bg-white shadow">
          <button
            className="w-full space-y-1 p-4 text-left"
            aria-expanded={open === i.id}
            onClick={() => setOpen(open === i.id ? null : i.id)}
          >
            <strong>
              #{i.id} {i.category} · {i.status.replace('_', ' ')}
            </strong>
            <p>{i.description}</p>
            <small>
              {i.relationship === 'reporter' ? 'Reported by you' : 'Following as a neighbor'} · Due{' '}
              {new Date(i.due_at).toLocaleString()}
            </small>
            {i.escalation_level > 0 && <span> · Escalated</span>}
          </button>
          {open === i.id && (
            <CaseDetail id={i.id} revision={revision} reporter={i.relationship === 'reporter'} onDecision={refresh} />
          )}
        </article>
      ))}
    </main>
  );
}
