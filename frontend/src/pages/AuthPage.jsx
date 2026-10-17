import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function AuthPage({ mode }) {
  const isRegister = mode === 'register';
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (isRegister) await register(form.name, form.email, form.password);
      else await login(form.email, form.password);
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.error || 'Could not reach the server');
    } finally {
      setBusy(false);
    }
  }

  const input = 'w-full rounded border border-slate-300 px-3 py-2 outline-none focus:border-slate-500';

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-lg bg-white p-6 shadow">
        <h1 className="text-xl font-semibold">{isRegister ? 'Create account' : 'Log in'}</h1>
        {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {isRegister && (
          <input className={input} placeholder="Name" value={form.name} onChange={set('name')} required />
        )}
        <input className={input} type="email" placeholder="Email" value={form.email} onChange={set('email')} required />
        <input className={input} type="password" placeholder="Password" value={form.password} onChange={set('password')} required />
        <button disabled={busy} className="w-full rounded bg-slate-800 py-2 text-white hover:bg-slate-700 disabled:opacity-50">
          {busy ? 'Please wait...' : isRegister ? 'Register' : 'Log in'}
        </button>
        <p className="text-center text-sm text-slate-600">
          {isRegister ? (
            <>Already registered? <Link to="/login" className="underline">Log in</Link></>
          ) : (
            <>New here? <Link to="/register" className="underline">Create account</Link></>
          )}
        </p>
      </form>
    </div>
  );
}