import { useEffect, useState } from 'react';
import api from '../api';
import useRemote from '../useRemote';
const date = (value) => new Date(value).toLocaleString();

function Photo({ path, label }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    let objectUrl;
    api
      .get(path, { responseType: 'blob' })
      .then(({ data }) => {
        if (active) {
          objectUrl = URL.createObjectURL(data);
          setUrl(objectUrl);
        }
      })
      .catch(() => {
        if (active) setError('Photo unavailable');
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path]);
  return url ? (
    <figure>
      <img className="max-h-48 rounded" src={url} alt={label} />
      <figcaption>{label}</figcaption>
    </figure>
  ) : (
    <p>{error || 'Loading photo…'}</p>
  );
}

export default function CaseDetail({ id, reporter = false, onDecision, revision = 0 }) {
  const { data, error, refresh } = useRemote(`/issues/${id}/timeline`, revision);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function decide(attempt, decision, reason) {
    setBusy(true);
    try {
      await api.post(`/issues/${id}/feedback`, { attempt_id: attempt, decision, reason });
      setMessage('Feedback saved');
      refresh();
      onDecision?.();
    } catch (err) {
      setMessage(err.response?.data?.error || 'Could not save feedback');
    } finally {
      setBusy(false);
    }
  }
  if (error || !data) return <p role="status">{error || 'Loading case history…'}</p>;
  return (
    <section aria-label={'Case history ' + id} className="space-y-3 border-t p-4 text-sm">
      <p>Original service deadline · {date(data.issue.original_due_at || data.issue.due_at)}</p>
      <ol className="space-y-1 border-l-2 border-slate-300 pl-3">
        {data.timeline.map((t, n) => (
          <li key={n}>
            {date(t.created_at)} · {t.new_status.replace('_', ' ')}
            {t.escalated ? ' · Responsibility escalated' : ''}
            {t.note && <span> · {t.note}</span>}
          </li>
        ))}
      </ol>
      {data.before.map((p) => (
        <Photo key={p.id} path={`/issues/${id}/photos/before/${p.id}`} label="Before repair" />
      ))}
      {data.repairs.map((a, n) => (
        <article key={a.id} className="space-y-2 rounded border p-3">
          <h3 className="font-semibold">
            Repair {n + 1} · {a.decision || 'Awaiting feedback'}
          </h3>
          <p>
            {date(a.repaired_at)} · {a.work_note}
          </p>
          {a.has_photo ? (
            <Photo path={`/issues/${id}/photos/after/${a.id}`} label="After repair" />
          ) : (
            <p>Text-only evidence · {a.field_reason}</p>
          )}
          {a.decision && (
            <p>
              Resident feedback · {date(a.decided_at)}
              {a.reason && ' · ' + a.reason}
            </p>
          )}
          {reporter && !a.decision && n === data.repairs.length - 1 && data.issue.status === 'resolved' && (
            <div className="space-y-2">
              <button
                disabled={busy}
                className="rounded bg-green-700 px-3 py-1 text-white"
                onClick={() => decide(a.id, 'confirmed')}
              >
                Fixed
              </button>
              {a.in_window ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    decide(a.id, 'reopened', new FormData(e.currentTarget).get('reason'));
                  }}
                >
                  <label>
                    What is still broken?{' '}
                    <input className="rounded border p-1" name="reason" maxLength={255} required />
                  </label>
                  <button disabled={busy} className="ml-2 rounded border px-2 py-1">
                    Still broken
                  </button>
                </form>
              ) : (
                <small>The seven-day reopening period has ended.</small>
              )}
            </div>
          )}
        </article>
      ))}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
