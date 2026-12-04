import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import api from '../api';

const num = (v) => (v == null ? null : Number(v));

function Card({ title, value, hint }) {
  return (
    <div className="rounded-lg bg-white p-4 shadow">
      <div className="text-xs uppercase text-slate-500">{title}</div>
      <div className="mt-1 text-2xl font-semibold">{value ?? '-'}</div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

function Panel({ title, children }) {
  return (
    <div className="rounded-lg bg-white p-4 shadow">
      <h2 className="mb-3 font-medium">{title}</h2>
      {children}
    </div>
  );
}

export default function DashboardPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [summary, wards, hotspots, officers, trend, impact] = await Promise.all([
          api.get('/analytics/summary'),
          api.get('/analytics/wards'),
          api.get('/analytics/hotspots'),
          api.get('/analytics/officers'),
          api.get('/analytics/trend'),
          api.get('/analytics/impact'),
        ]);
        if (!active) return;
        setData({
          impact: impact.data,
          summary: summary.data,
          wards: wards.data.map((w) => ({
            ward: w.ward,
            avg_hours: num(w.avg_resolution_hours),
            breach_pct: num(w.sla_breach_pct),
            rank: w.speed_rank,
          })),
          hotspots: hotspots.data,
          officers: officers.data,
          trend: trend.data.map((t) => ({
            week: new Date(t.week_start).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
            reports: num(t.reports),
          })),
        });
        setError('');
      } catch {
        if (active) setError('Could not load analytics');
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [revision]);

  if (error) return <p className="m-6 rounded bg-red-50 px-3 py-2 text-red-700">{error}</p>;
  if (!data) return <p className="p-6 text-slate-600">Loading...</p>;

  const s = data.summary;

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Admin dashboard</h1>
        <button
          onClick={() => setRevision((n) => n + 1)}
          className="rounded bg-slate-200 px-3 py-1.5 text-sm hover:bg-slate-300"
        >
          Refresh
        </button>
      </div>

      {data.impact.dataset && (
        <p className="rounded bg-amber-50 px-3 py-2 text-amber-900">{data.impact.dataset}</p>
      )}
      <Panel title="Resident verification">
        <p className="mb-3 text-sm">
          All {data.impact.counts.total} recorded repair attempts, all time. Each attempt has one outcome.
        </p>
        <div className="grid grid-cols-3 gap-2">
          <Card title="Confirmed" value={data.impact.counts.confirmed} />
          <Card title="Reopened" value={data.impact.counts.reopened} />
          <Card title="Awaiting feedback" value={data.impact.counts.awaiting} />
        </div>
      </Panel>
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Neighbors supporting each case">
          <p className="mb-2 text-sm">Distinct additional resident accounts per case, all time.</p>
          <ul className="max-h-52 overflow-auto">
            {data.impact.support.map((r) => (
              <li key={r.id}>
                #{r.id} {r.description} · {r.supporters} supporting
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Possible repeat failures">
          <p className="mb-2 text-sm">
            Inspect same-category cases reported within 50 m after an earlier repair. Showing the latest 50
            case pairs.
          </p>
          <ul className="max-h-52 overflow-auto">
            {data.impact.nearby.map((r) => (
              <li key={r.previous_id + '-' + r.case_id}>
                #{r.previous_id} repaired {new Date(r.closed_at).toLocaleDateString()} → #{r.case_id} reported{' '}
                {new Date(r.reported_at).toLocaleDateString()} · {r.category}, {r.metres} m
              </li>
            ))}
          </ul>
          {!data.impact.nearby.length && <p>No matching case pairs.</p>}
          <h3 className="mt-2 font-medium">Repairs reopened on the same case</h3>
          <ul>
            {data.impact.reopens.map((r) => (
              <li key={r.attempt_id}>
                Case #{r.issue_id}, repair #{r.attempt_id} · repaired{' '}
                {new Date(r.repaired_at).toLocaleDateString()} · reopened{' '}
                {new Date(r.decided_at).toLocaleDateString()}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Card title="Total issues" value={s.total_issues} />
        <Card title="Open now" value={s.open_issues} />
        <Card
          title="Avg resolution"
          hint="Mean hours per currently resolved case, all time"
          value={s.avg_resolution_hours != null ? `${s.avg_resolution_hours} h` : null}
        />
        <Card
          hint="Share of all cases past their original service deadline, all time"
          title="SLA breach rate"
          value={s.sla_breach_pct != null ? `${s.sla_breach_pct}%` : null}
        />
        <Card
          title="Duplicates merged"
          value={s.merged_duplicates}
          hint={`${s.duplicate_share_pct}% of cases plus additional supporters, all time`}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Reports per week">
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.trend}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="week" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Line type="monotone" dataKey="reports" stroke="#1e293b" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Ward resolution and deadline performance">
          <p className="text-sm">
            Breach % divides cases past their original deadline by all cases in that ward, all time.
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.wards}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="ward" />
                <YAxis />
                <Tooltip />
                <Legend />
                <Bar dataKey="avg_hours" name="Avg hours" fill="#1e293b" />
                <Bar dataKey="breach_pct" name="Breach %" fill="#dc2626" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Top hotspots (about 100 m cells)">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="py-1">Location</th>
                <th>Category</th>
                <th>Reports</th>
                <th>Merged</th>
              </tr>
            </thead>
            <tbody>
              {data.hotspots.map((h, idx) => (
                <tr key={idx} className="border-t">
                  <td className="py-1.5">
                    <a
                      className="underline"
                      target="_blank"
                      rel="noreferrer"
                      href={`https://www.openstreetmap.org/?mlat=${h.lat}&mlon=${h.lng}#map=17/${h.lat}/${h.lng}`}
                    >
                      {Number(h.lat).toFixed(3)}, {Number(h.lng).toFixed(3)}
                    </a>
                  </td>
                  <td>{h.category}</td>
                  <td className="font-semibold">{h.total_reports}</td>
                  <td>{h.merged_duplicates}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>

        <Panel title="Officer performance">
          <div className="max-h-96 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white text-left text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-1">#</th>
                  <th>Officer</th>
                  <th>Resolved</th>
                  <th>Overdue</th>
                  <th>Avg h</th>
                </tr>
              </thead>
              <tbody>
                {data.officers.map((o) => (
                  <tr key={o.id} className="border-t">
                    <td className="py-1.5">{o.speed_rank}</td>
                    <td>
                      <div>{o.name}</div>
                      <div className="text-xs text-slate-500">
                        {o.ward} · {o.category}
                      </div>
                    </td>
                    <td>
                      {o.resolved}/{o.assigned_total}
                    </td>
                    <td className={Number(o.overdue_now) > 0 ? 'font-medium text-red-600' : ''}>
                      {o.overdue_now}
                    </td>
                    <td>{o.avg_resolution_hours ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </div>
  );
}
