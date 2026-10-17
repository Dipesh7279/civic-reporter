import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import ReportPage from './pages/ReportPage';
import Navbar from './components/Navbar';
import ProtectedRoute from './components/ProtectedRoute';
import MyIssuesPage from './pages/MyIssuesPage';
import AuthPage from './pages/AuthPage';
import QueuePage from './pages/QueuePage';
import DashboardPage from './pages/DashboardPage';

// Temporary placeholder, replaced in later parts
const Soon = ({ title }) => <h1 className="p-6 text-xl">{title} (coming next)</h1>;

const HOME = { citizen: '/my-issues', officer: '/queue', senior: '/queue', admin: '/dashboard' };

function Home() {
  const { user } = useAuth();
  return <Navigate to={user ? HOME[user.role] : '/login'} replace />;
}

export default function App() {
  return (
    <>
      <Navbar />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />

        <Route path="/report" element={
  <ProtectedRoute roles={['citizen']}><ReportPage /></ProtectedRoute>} />
        <Route path="/my-issues" element={
  <ProtectedRoute roles={['citizen']}><MyIssuesPage /></ProtectedRoute>} />
        <Route path="/queue" element={
  <ProtectedRoute roles={['officer', 'senior', 'admin']}><QueuePage /></ProtectedRoute>} />
        <Route path="/dashboard" element={
  <ProtectedRoute roles={['admin']}><DashboardPage /></ProtectedRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}