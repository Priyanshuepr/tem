import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays, CalendarPlus, Users, UserCheck, BarChart3, FileDown, Bell, Shield,
  ScanLine, Clock3, TrendingUp, RefreshCw, ArrowRight, Plus,
} from 'lucide-react';
import { get } from '../../lib/api';
import type { AnalyticsResponse, AppNotification } from '../../lib/types';
import { deriveEventState } from '../../lib/eventState';
import { fmtRange, relative } from '../../lib/utils';
import { Button, Badge, Card, EmptyState, ErrorState, PageHeader, Skeleton, StatCard } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useManagedEvents } from './shared';

const PAGE_LOAD_TIME = Date.now();

export default function OrganizerDashboard() {
  const { events, loading, error, load } = useManagedEvents();
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [notes, setNotes] = useState<AppNotification[]>([]);
  const { profile } = useAuth();
  useEffect(() => {
    get<AnalyticsResponse>('/api/analytics').then(setAnalytics).catch(() => setAnalytics(null));
    get<{ notifications: AppNotification[] }>('/api/notifications').then((d) => setNotes(d.notifications)).catch(() => setNotes([]));
  }, [events]);
  const upcoming = [...events].filter((e) => Date.parse(e.starts_at) > PAGE_LOAD_TIME).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)).slice(0, 5);
  const t = analytics?.totals;

  return (
    <>
      <PageHeader eyebrow="Organizer portal" title="Operations overview" description="Live metrics across every event you own or are assigned to manage." actions={<><Button variant="secondary" size="sm" onClick={load}><RefreshCw size={14} /> Refresh</Button><Link to="/organizer/create" className="btn btn-primary btn-sm"><Plus size={15} /> Create event</Link></>} />
      {error && <ErrorState message={error} onRetry={load} />}
      {loading ? <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[118px]" />)}</div> : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon={<CalendarDays size={19} />} label="Events" value={t?.events ?? events.length} sub={`${t?.published ?? events.filter((e) => e.status === 'published').length} published`} tone="info" />
          <StatCard icon={<Users size={19} />} label="Confirmed" value={t?.confirmed ?? 0} sub={`${t?.capacity ?? 0} total capacity`} tone="ok" />
          <StatCard icon={<UserCheck size={19} />} label="Checked in" value={t?.checkedIn ?? 0} sub={`${t?.attendanceRate ?? 0}% attendance rate`} tone="ok" />
          <StatCard icon={<Clock3 size={19} />} label="Waitlist / absent" value={`${t?.waitlisted ?? 0} / ${t?.absent ?? 0}`} sub="Queue and no-shows" tone="warn" />
        </div>
      )}
      <div className="grid lg:grid-cols-3 gap-6 mt-7">
        <div className="lg:col-span-2 space-y-6">
          <Card className="p-5">
            <div className="flex items-center justify-between mb-4"><h2 className="font-extrabold text-base">Upcoming events</h2><Link to="/organizer/events" className="text-xs font-bold brand-text">Manage all →</Link></div>
            {loading ? <Skeleton className="h-40" /> : upcoming.length === 0 ? <EmptyState icon={<CalendarPlus size={22} />} title="No upcoming events" description="Create and publish an event to start accepting registrations." action={<Link to="/organizer/create" className="btn btn-primary btn-sm">Create event</Link>} /> : (
              <div className="space-y-2">{upcoming.map((e) => {
                const s = deriveEventState(e);
                return <Link key={e.id} to={`/organizer/events/${e.id}`} className="flex items-center gap-4 p-3.5 rounded-xl hover:bg-surface-2 transition">
                  <div className="w-11 h-11 rounded-lg overflow-hidden navy-panel shrink-0">{e.cover_url && <img src={e.cover_url} alt="" className="w-full h-full object-cover" loading="lazy" />}</div>
                  <div className="flex-1 min-w-0"><p className="font-bold text-sm truncate">{e.name}</p><p className="text-[11px] text-muted mt-0.5">{fmtRange(e.starts_at, e.ends_at)} · {e.venue}</p></div>
                  <div className="hidden sm:block text-right"><p className="text-[11.5px] font-bold">{e.confirmed_count ?? 0}/{e.capacity}</p><div className="w-20 h-1.5 bg-surface-2 rounded-full mt-1.5 overflow-hidden"><div className="h-full bg-[var(--brand)]" style={{ width: `${Math.min(100, ((e.confirmed_count || 0) / e.capacity) * 100)}%` }} /></div></div>
                  <Badge tone={s.tone}>{s.label}</Badge>
                </Link>;
              })}</div>
            )}
          </Card>
          <div className="grid sm:grid-cols-2 gap-4">
            {[
              { to: '/organizer/scanner', icon: ScanLine, t: 'Open QR scanner', d: 'Verify passes at the gate' },
              { to: '/organizer/reports', icon: FileDown, t: 'Export reports', d: 'CSV & PDF from live data' },
              { to: '/organizer/analytics', icon: BarChart3, t: 'View analytics', d: 'Trends and comparisons' },
              { to: '/organizer/registrations', icon: Users, t: 'Participants', d: 'Search and manage registrations' },
            ].map((q) => (
              <Link key={q.to} to={q.to} className="card card-hover p-5 flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[color-mix(in_srgb,var(--brand)_12%,transparent)] flex items-center justify-center brand-text shrink-0"><q.icon size={19} /></div>
                <div><p className="font-bold text-sm">{q.t}</p><p className="text-muted text-[11.5px] mt-0.5">{q.d}</p></div>
                <ArrowRight size={15} className="ml-auto text-muted" />
              </Link>
            ))}
          </div>
        </div>
        <div className="space-y-6">
          <Card className="p-5">
            <h3 className="font-extrabold text-sm flex items-center gap-2"><TrendingUp size={16} className="brand-text" /> Capacity utilization</h3>
            <p className="text-[11px] text-muted mt-1">Confirmed registrations vs total capacity</p>
            <div className="mt-5"><p className="text-4xl font-extrabold">{t?.utilization ?? 0}%</p><div className="h-2 bg-surface-2 rounded-full mt-3 overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-[var(--brand)] to-[var(--brand-2)]" style={{ width: `${t?.utilization ?? 0}%` }} /></div></div>
            <div className="grid grid-cols-2 gap-3 mt-5 text-[12px]">
              <div className="p-3 rounded-xl bg-surface-2"><p className="text-muted text-[10px] font-bold uppercase">Seats held</p><p className="font-extrabold text-lg mt-0.5">{t?.seatsHeld ?? 0}</p></div>
              <div className="p-3 rounded-xl bg-surface-2"><p className="text-muted text-[10px] font-bold uppercase">Cancelled</p><p className="font-extrabold text-lg mt-0.5">{t?.cancelled ?? 0}</p></div>
            </div>
          </Card>
          <Card className="p-5">
            <h3 className="font-extrabold text-sm flex items-center gap-2"><Bell size={16} className="brand-text" /> Recent activity</h3>
            {notes.length === 0 ? <p className="text-muted text-xs mt-4">No notifications yet.</p> : <div className="mt-4 space-y-3">{notes.slice(0, 5).map((n) => <div key={n.id} className="border-l-2 border-[var(--brand)] pl-3"><p className="text-[12px] font-bold">{n.title}</p><p className="text-[11px] text-muted mt-0.5 line-clamp-2">{n.body}</p><p className="text-[10px] text-muted mt-1">{relative(n.created_at)}</p></div>)}</div>}
          </Card>
          <Card className="p-5 text-[11.5px] text-muted leading-relaxed"><p className="font-extrabold text-ink text-sm mb-2 flex items-center gap-2"><Shield size={15} className="brand-text" /> Your access</p>Signed in as <strong className="capitalize">{profile?.role}</strong>. You can only manage events you own or are explicitly assigned to. All mutations are authorized server-side.</Card>
        </div>
      </div>
    </>
  );
}
