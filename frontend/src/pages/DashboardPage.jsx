import { useEffect, useState } from 'react';
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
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

  async function load() {
    try {
      const [summary, wards, hotspots, officers, trend] = await Promise.all([
        api.get('/analytics/summary'),
        api.get('/analytics/wards'),
        api.get('/analytics/hotspots'),
        api.get('/analytics/officers'),
        api.get('/analytics/trend'),
      ]);
      setData({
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
      setError('Could not load analytics');
    }
  }

  useEffect(() => { load(); }, []);

  if (error) return <p className="m-6 rounded bg-red-50 px-3 py-2 text-red-700">{error}</p>;
  if (!data) return <p className="p-6 text-slate-600">Loading...</p>;

  const s = data.summary;

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Admin dashboard</h1>
        <button onClick={load} className="rounded bg-slate-200 px-3 py-1.5 text-sm hover:bg-slate-300">
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Card title="Total issues" value={s.total_issues} />
        <Card title="Open now" value={s.open_issues} />
        <Card title="Avg resolution" value={s.avg_resolution_hours != null ? `${s.avg_resolution_hours} h` : null} />
        <Card title="SLA breach rate" value={s.sla_breach_pct != null ? `${s.sla_breach_pct}%` : null} />
        <Card title="Duplicates merged" value={s.merged_duplicates} hint={`${s.duplicate_share_pct}% of all reports`} />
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

        <Panel title="Wards: average hours and SLA breach %">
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
              <tr><th className="py-1">Location</th><th>Category</th><th>Reports</th><th>Merged</th></tr>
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
                <tr><th className="py-1">#</th><th>Officer</th><th>Resolved</th><th>Overdue</th><th>Avg h</th></tr>
              </thead>
              <tbody>
                {data.officers.map((o) => (
                  <tr key={o.id} className="border-t">
                    <td className="py-1.5">{o.speed_rank}</td>
                    <td>
                      <div>{o.name}</div>
                      <div className="text-xs text-slate-500">{o.ward} · {o.category}</div>
                    </td>
                    <td>{o.resolved}/{o.assigned_total}</td>
                    <td className={Number(o.overdue_now) > 0 ? 'font-medium text-red-600' : ''}>{o.overdue_now}</td>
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