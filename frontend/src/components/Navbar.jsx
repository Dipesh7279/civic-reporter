import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;

  const links = {
    citizen: [['/report', 'Report issue'], ['/my-issues', 'My issues']],
    officer: [['/queue', 'My queue']],
    senior: [['/queue', 'My queue']],
    admin: [['/queue', 'All open issues'], ['/dashboard', 'Dashboard']],
  }[user.role] || [];

  return (
    <nav className="flex items-center gap-6 bg-slate-800 px-6 py-3 text-white">
      <span className="font-semibold">Civic Reporter</span>
      {links.map(([to, label]) => (
        <Link key={to} to={to} className="text-sm text-slate-300 hover:text-white">{label}</Link>
      ))}
      <span className="ml-auto text-sm text-slate-400">{user.name} ({user.role})</span>
      <button
        onClick={() => { logout(); navigate('/login'); }}
        className="rounded bg-slate-600 px-3 py-1 text-sm hover:bg-slate-500"
      >
        Logout
      </button>
    </nav>
  );
}