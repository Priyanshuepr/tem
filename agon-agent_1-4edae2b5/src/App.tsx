import { lazy, Suspense, useEffect, useState } from 'react';
import { HashRouter, Routes, Route, Link, useNavigate, useLocation } from 'react-router-dom';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './components/ui';
import AppShell from './components/AppShell';
import RequireAuth, { RoleGate, FullPageLoader } from './components/ProtectedRoute';
import Landing from './pages/Landing';
import { Login, Signup, ForgotPassword, ResetPassword, VerifyEmail } from './pages/Auth';
import {
  StudentDashboard, Discover, EventDetail, MyPasses, PassView, AttendanceHistory,
  NotificationsPage, ProfileSettings,
} from './pages/Student';
import { get } from './lib/api';
import { homeForRole } from './lib/access';
import type { SystemConfig } from './lib/types';

// Heavy, portal-specific modules are loaded on demand: the scanner camera
// library, Recharts, jsPDF and the admin console never enter the initial bundle.
const OrganizerDashboard = lazy(() => import('./pages/organizer/Dashboard'));
const EventEditor = lazy(() => import('./pages/organizer/EventEditor'));
const ManageEvents = lazy(() => import('./pages/organizer/Operations').then((m) => ({ default: m.ManageEvents })));
const OrganizerRegistrations = lazy(() => import('./pages/organizer/Operations').then((m) => ({ default: m.OrganizerRegistrations })));
const AttendancePage = lazy(() => import('./pages/organizer/Operations').then((m) => ({ default: m.AttendancePage })));
const AnalyticsPage = lazy(() => import('./pages/organizer/Insights').then((m) => ({ default: m.AnalyticsPage })));
const ReportsPage = lazy(() => import('./pages/organizer/Insights').then((m) => ({ default: m.ReportsPage })));
const OrganizerNotifications = lazy(() => import('./pages/organizer/Insights').then((m) => ({ default: m.OrganizerNotifications })));
const AuditPage = lazy(() => import('./pages/organizer/Insights').then((m) => ({ default: m.AuditPage })));
const OrganizerSettings = lazy(() => import('./pages/organizer/Insights').then((m) => ({ default: m.OrganizerSettings })));
const ScannerPage = lazy(() => import('./pages/Scanner'));
const AdminPanel = lazy(() => import('./pages/Admin'));

/** Supabase PKCE links land on /?code=...&reset=1 or &verify=1. */
function AuthRedirectHandler() {
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('reset') === '1' || params.get('type') === 'recovery') navigate('/reset-password', { replace: true });
    else if (params.get('verify') === '1') navigate('/verify-email', { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search]);
  return null;
}

function SystemStatusBanner() {
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [health, setHealth] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    get<SystemConfig>('/api/config').then(setConfig).catch(() => setHealth('Backend configuration endpoint is unreachable.'));
    get<{ status: string; database: string; databaseError: string | null }>('/api/health')
      .then((h) => { if (h.status !== 'ok') setHealth(`Database ${h.database}: ${h.databaseError || 'unavailable'}`); })
      .catch(() => setHealth('Backend health check is unreachable.'));
  }, []);
  const problems: string[] = [];
  if (health) problems.push(health);
  if (config && !config.credentials.serviceRoleKey) problems.push('SUPABASE_SERVICE_ROLE_KEY is not configured on the server — writes will fail.');
  if (config && !config.credentials.smtpEmailDelivery) problems.push('Outbound email is not configured; email verification links depend on Supabase Auth SMTP settings, in-app notifications work.');
  if (dismissed || !problems.length) return null;
  return (
    <div className="fixed bottom-0 inset-x-0 z-[80] bg-[#3b2410] text-amber-100 border-t border-amber-500/30 px-4 py-2.5 text-[11.5px] flex items-start gap-2">
      <AlertTriangle size={15} className="shrink-0 mt-0.5" />
      <div className="flex-1"><strong>Configuration notice:</strong> {problems.join(' ')}</div>
      <button onClick={() => setDismissed(true)} className="underline shrink-0">Dismiss</button>
    </div>
  );
}

/** Auth pages stay reachable while signed in so a user can switch accounts.
 *  A hard redirect here used to bounce organizers back to the student portal. */
function AuthEntry({ children }: { children: React.ReactNode }) {
  const { user, profile, loading, signOut } = useAuth();
  if (loading) return <FullPageLoader />;
  return (
    <>
      {user && (
        <div className="sticky top-0 z-[60] bg-surface border-b border-line px-4 py-2 flex flex-wrap items-center justify-center gap-3 text-[11.5px]">
          <span className="text-muted">Signed in as <strong className="text-ink">{profile?.full_name || user.email}</strong> ({profile?.role || '…'}). Enter other credentials below to switch accounts.</span>
          <Link to={homeForRole(profile?.role)} className="font-bold brand-text">Go to workspace</Link>
          <button onClick={() => { void signOut(); }} className="btn btn-secondary btn-sm">Sign out</button>
        </div>
      )}
      {children}
    </>
  );
}

function NotFound() {
  return (
    <div className="min-h-screen bg-app flex flex-col items-center justify-center text-center p-6">
      <p className="mono text-6xl font-extrabold brand-text">404</p>
      <h1 className="text-2xl font-extrabold mt-4">This page does not exist</h1>
      <p className="text-muted text-sm mt-2">The link may be outdated or the event may no longer be published.</p>
      <a href="#/" className="btn btn-primary mt-6">Back to EVENTORA <ArrowRight size={16} /></a>
    </div>
  );
}

function AppRoutes() {
  return (
    <>
      <AuthRedirectHandler />
      <SystemStatusBanner />
      <Suspense fallback={<FullPageLoader label="Loading workspace…" />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<AuthEntry><Login /></AuthEntry>} />
          <Route path="/signup" element={<AuthEntry><Signup /></AuthEntry>} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route element={<RequireAuth />}>
            <Route path="/pass/:registrationId" element={<PassView />} />
            <Route element={<AppShell />}>
              <Route path="/student" element={<StudentDashboard />} />
              <Route path="/discover" element={<Discover />} />
              <Route path="/events/:id" element={<EventDetail />} />
              <Route path="/passes" element={<MyPasses />} />
              <Route path="/history" element={<AttendanceHistory />} />
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/settings" element={<ProfileSettings />} />
              <Route path="/organizer" element={<RoleGate portal="organizer"><OrganizerDashboard /></RoleGate>} />
              <Route path="/organizer/create" element={<RoleGate portal="organizer"><EventEditor /></RoleGate>} />
              <Route path="/organizer/events" element={<RoleGate portal="organizer"><ManageEvents /></RoleGate>} />
              <Route path="/organizer/events/:id" element={<RoleGate portal="organizer"><EventEditor /></RoleGate>} />
              <Route path="/organizer/registrations" element={<RoleGate portal="organizer"><OrganizerRegistrations /></RoleGate>} />
              <Route path="/organizer/scanner" element={<RoleGate portal="organizer"><ScannerPage /></RoleGate>} />
              <Route path="/organizer/attendance" element={<RoleGate portal="organizer"><AttendancePage /></RoleGate>} />
              <Route path="/organizer/analytics" element={<RoleGate portal="organizer"><AnalyticsPage /></RoleGate>} />
              <Route path="/organizer/reports" element={<RoleGate portal="organizer"><ReportsPage /></RoleGate>} />
              <Route path="/organizer/notifications" element={<RoleGate portal="organizer"><OrganizerNotifications /></RoleGate>} />
              <Route path="/organizer/audit" element={<RoleGate portal="organizer"><AuditPage /></RoleGate>} />
              <Route path="/organizer/settings" element={<RoleGate portal="organizer"><OrganizerSettings /></RoleGate>} />
              <Route path="/admin" element={<RoleGate portal="admin"><AdminPanel /></RoleGate>} />
            </Route>
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <HashRouter>
            <AppRoutes />
          </HashRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
