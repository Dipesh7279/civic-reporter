import { useRef, useState } from 'react';
import api from '../api';
import { readPhoto } from '../photo';
export default function RepairForm({ id, onSaved }) {
  const requestId = useRef(crypto.randomUUID());
  const [textOnly, setTextOnly] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    try {
      await api.patch(`/issues/${id}/status`, {
        status: 'resolved',
        request_id: requestId.current,
        work_note: form.get('work'),
        after_photo: await readPhoto(form.get('photo')),
        field_reason: form.get('reason'),
      });
      onSaved();
    } catch (err) {
      setError(err.response?.data?.error || err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="max-w-sm space-y-2">
      <label className="block">
        Public repair note{' '}
        <input name="work" className="w-full rounded border p-1" required maxLength={255} />
      </label>
      <label className="block">
        <input type="checkbox" checked={textOnly} onChange={(e) => setTextOnly(e.target.checked)} /> Use
        text-only evidence
      </label>
      {textOnly ? (
        <label>
          Why is a photo unavailable?{' '}
          <input name="reason" className="rounded border" required maxLength={255} />
        </label>
      ) : (
        <label>
          After photo <input name="photo" type="file" accept="image/jpeg,image/png" required />
        </label>
      )}
      <button disabled={busy} className="block rounded bg-green-700 px-3 py-1 text-white">
        Record repair
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
