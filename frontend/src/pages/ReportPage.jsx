import { useEffect, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import api from '../api';
import { readPhoto } from '../photo';

// Fix Leaflet's default marker icon under Vite
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

const CENTER = [21.1458, 79.0882];

function ClickPicker({ onPick }) {
  useMapEvents({ click: (e) => onPick(e.latlng) });
  return null;
}

export default function ReportPage() {
  const [meta, setMeta] = useState({ wards: [], categories: [] });
  const [form, setForm] = useState({ category_id: '', ward_id: '', description: '' });
  const [pos, setPos] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const requestId = useRef(crypto.randomUUID());
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get('/meta')
      .then((r) => setMeta(r.data))
      .catch(() => setError('Could not load wards and categories'));
  }, []);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  function useMyLocation() {
    navigator.geolocation?.getCurrentPosition(
      (p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => setError('Location permission denied'),
    );
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    setResult(null);
    if (!pos) return setError('Click on the map to drop a pin first');

    let before;
    try {
      before = await readPhoto(new FormData(e.currentTarget).get('photo'));
    } catch (err) {
      return setError(err.message);
    }
    await send({
      before_photo: before,
      category_id: Number(form.category_id),
      ward_id: Number(form.ward_id),
      description: form.description,
      latitude: Number(pos.lat.toFixed(6)),
      longitude: Number(pos.lng.toFixed(6)),
      request_id: requestId.current,
    });
  }

  async function send(payload) {
    setBusy(true);
    setError('');
    try {
      const { data, status } = await api.post('/issues', payload);
      requestId.current = crypto.randomUUID();
      setPending(null);
      setResult({ duplicate: status === 200, data });
      setForm({ category_id: '', ward_id: '', description: '' });
    } catch (err) {
      if (Array.isArray(err.response?.data?.matches) && err.response.data.matches.length) {
        setPending({ payload, matches: err.response.data.matches });
      } else {
        setPending(null);
        setError(err.response?.data?.error || 'Could not reach the server');
      }
    } finally {
      setBusy(false);
    }
  }

  const field = 'w-full rounded border border-slate-300 px-3 py-2 outline-none focus:border-slate-500';

  if (pending)
    return (
      <section className="mx-auto max-w-2xl space-y-4 p-6">
        <h1 className="text-xl font-semibold">Is this the same problem?</h1>
        {pending.matches.map((m) => (
          <article key={m.id} className="space-y-2 rounded-lg bg-white p-4 shadow">
            <strong>
              #{m.id} · {m.distance_m} m away · {m.status.replace('_', ' ')}
            </strong>
            <p>{m.description || 'No description supplied'}</p>
            <small>
              Pin {m.latitude}, {m.longitude}
            </small>
            <button
              disabled={busy}
              className="block rounded bg-slate-800 px-3 py-2 text-white"
              onClick={() => send({ ...pending.payload, choice: 'same', candidate_id: m.id })}
            >
              Same problem
            </button>
          </article>
        ))}
        <button
          disabled={busy}
          className="rounded border p-2"
          onClick={() => send({ ...pending.payload, choice: 'different' })}
        >
          Different problem here
        </button>
        <button disabled={busy} className="ml-3 underline" onClick={() => setPending(null)}>
          Edit report
        </button>
      </section>
    );

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-6">
      <h1 className="text-xl font-semibold">Report an issue</h1>

      {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {result && !result.duplicate && (
        <div className="rounded bg-green-50 px-3 py-2 text-sm text-green-800">
          Issue #{result.data.id} reported. Status: {result.data.status}. Deadline:{' '}
          {new Date(result.data.due_at).toLocaleString()}
        </div>
      )}
      {result && result.duplicate && (
        <div className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">
          This problem was already reported {result.data.distance_m} m away (issue #{result.data.merged_into}
          ). You can follow this case under My issues.
        </div>
      )}

      <form onSubmit={submit} className="space-y-4 rounded-lg bg-white p-4 shadow">
        <div className="grid grid-cols-2 gap-3">
          <select
            aria-label="Category"
            className={field}
            value={form.category_id}
            onChange={set('category_id')}
            required
          >
            <option value="">Category</option>
            {meta.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select aria-label="Ward" className={field} value={form.ward_id} onChange={set('ward_id')} required>
            <option value="">Ward</option>
            {meta.wards.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>

        <label className="block">
          Before photo (optional, JPEG or PNG up to 2 MiB)
          <input
            key={result?.data?.id || result?.data?.merged_into || 'draft'}
            className="block"
            name="photo"
            type="file"
            accept="image/jpeg,image/png"
          />
        </label>
        <textarea
          maxLength={2000}
          className={field}
          rows={3}
          placeholder="Describe the problem"
          value={form.description}
          onChange={set('description')}
        />

        <div>
          <div className="mb-2 flex items-center justify-between text-sm text-slate-600">
            <span>
              {pos ? `Pin: ${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}` : 'Click the map to drop a pin'}
            </span>
            <button type="button" onClick={useMyLocation} className="underline">
              Use my location
            </button>
          </div>
          <MapContainer center={CENTER} zoom={14} className="h-80 w-full rounded">
            <TileLayer
              attribution="&copy; OpenStreetMap contributors"
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <ClickPicker onPick={setPos} />
            {pos && <Marker position={[pos.lat, pos.lng]} />}
          </MapContainer>
        </div>

        <button
          disabled={busy}
          className="w-full rounded bg-slate-800 py-2 text-white hover:bg-slate-700 disabled:opacity-50"
        >
          {busy ? 'Submitting...' : 'Submit report'}
        </button>
      </form>
    </div>
  );
}
