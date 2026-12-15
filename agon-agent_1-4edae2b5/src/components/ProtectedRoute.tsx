import { Navigate, Outlet } from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { canAccessPortal, type Portal } from '../lib/access';
import { Link } from 'react-router-dom';

export function FullPageLoader({ label = 'Loading your workspace…' }: { label?: string }) {
  return (
    <div className="min-h-screen bg-app flex flex-col items-center justify-center gap-3">
      <Loader2 className="spin brand-text" size={28} />
      <p className="text-muted text-sm font-medium">{label}</p>
    </div>
  );
}

export default function RequireAuth() {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  return <Outlet />;
}

export function RoleGate({ portal, children }: { portal: Portal; children: React.ReactNode }) {
  const { profile, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (!profile || !canAccessPortal(profile.role, portal)) {
    return (
      <div className="card p-10 max-w-lg mx-auto text-center mt-10">
        <ShieldAlert className="mx-auto mb-4 text-danger" size={34} />
        <h2 className="text-xl font-extrabold mb-2">Access restricted</h2>
        <p className="text-muted text-sm leading-relaxed">
          Your trusted database role is <strong>{profile?.role || 'unknown'}</strong>. {portal === 'organizer'
            ? 'Organizer access requires administrator approval or an event assignment.'
            : 'Only administrators can open this console.'} Changing the URL cannot grant access.
        </p>
        <Link to="/student" className="btn btn-secondary mt-6">Back to your portal</Link>
      </div>
    );
  }
  return <>{children}</>;
}
