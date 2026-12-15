import { useCallback, useEffect, useState } from 'react';
import {
  FileDown, Download, Bell, Shield, Send, RefreshCw, Search, TrendingUp,
  Users, UserCheck, CalendarDays, CheckCircle2, Settings2,
} from 'lucide-react';
import { AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { get, post, put, qs, ApiError } from '../../lib/api';
import type { AnalyticsResponse, ReportResponse, AppNotification } from '../../lib/types';
import { fmtDate, fmtDateTime, relative, cn } from '../../lib/utils';
import { downloadCsv, downloadPdf } from '../../lib/reports';
import { useToast, Button, Badge, Card, EmptyState, ErrorState, PageHeader, Skeleton, StatCard, Input, Select, Field, Textarea, Tabs } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useManagedEvents, EventPicker } from './shared';

const COLORS = ['#5454d4', '#7c5ce0', '#0b8f63', '#b45309', '#d13850'];
const axis = { fontSize: 11, fill: 'var(--muted)' };
const tooltipStyle = { borderRadius: 12, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink)', fontSize: 12 };

export function AnalyticsPage() {
  const { events, loading: eventsLoading } = useManagedEvents();
  const [eventId, setEventId] = useState('');
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { setData(await get<AnalyticsResponse>(`/api/analytics${qs({ eventId })}`)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load analytics.'); }
    finally { setLoading(false); }
  }, [eventId]);
  useEffect(() => { load(); }, [load]);
  const t = data?.totals;
  return (
    <>
      <PageHeader eyebrow="Analytics" title="Registration & attendance trends" description="Charts are computed from registrations, seat claims and attendance rows in PostgreSQL." actions={<Button variant="secondary" size="sm" onClick={load}><RefreshCw size={14} /> Refresh</Button>} />
      <Card className="p-4 mb-6 sm:w-80"><EventPicker events={events} value={eventId} onChange={setEventId} label="Filter by event" /><p className="text-[11px] text-muted mt-2">Leave empty to compare all authorized events.</p></Card>
      {error && <ErrorState message={error} onRetry={load} />}
      {loading || eventsLoading ? <div className="grid lg:grid-cols-2 gap-5">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[300px]" />)}</div> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <StatCard icon={<CalendarDays size={19} />} label="Events" value={t?.events ?? 0} sub={`${t?.published ?? 0} published`} tone="info" />
            <StatCard icon={<Users size={19} />} label="Confirmed" value={t?.confirmed ?? 0} sub={`${t?.utilization ?? 0}% of ${t?.capacity ?? 0} capacity`} tone="info" />
            <StatCard icon={<UserCheck size={19} />} label="Checked in" value={t?.checkedIn ?? 0} sub={`${t?.attendanceRate ?? 0}% attendance`} tone="ok" />
            <StatCard icon={<TrendingUp size={19} />} label="Absentees" value={t?.absent ?? 0} sub={`${t?.cancelled ?? 0} cancellations`} tone="warn" />
          </div>
          <div className="grid lg:grid-cols-2 gap-5">
            <Card className="p-5"><h3 className="font-extrabold text-sm mb-1">Registrations over time</h3><p className="text-muted text-[11px] mb-4">Last 14 days, all statuses</p>
              <ResponsiveContainer width="100%" height={230}><AreaChart data={data?.registrationTrend || []}><defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#5454d4" stopOpacity={0.35} /><stop offset="100%" stopColor="#5454d4" stopOpacity={0} /></linearGradient></defs><CartesianGrid strokeDasharray="3 3" stroke="var(--line)" /><XAxis dataKey="date" tick={axis} /><YAxis tick={axis} allowDecimals={false} /><Tooltip contentStyle={tooltipStyle} /><Area type="monotone" dataKey="registrations" stroke="#5454d4" fill="url(#g1)" strokeWidth={2} /></AreaChart></ResponsiveContainer>
            </Card>
            <Card className="p-5"><h3 className="font-extrabold text-sm mb-1">Check-in trend</h3><p className="text-muted text-[11px] mb-4">Verified entries per day</p>
              <ResponsiveContainer width="100%" height={230}><BarChart data={data?.attendanceTrend || []}><CartesianGrid strokeDasharray="3 3" stroke="var(--line)" /><XAxis dataKey="date" tick={axis} /><YAxis tick={axis} allowDecimals={false} /><Tooltip contentStyle={tooltipStyle} /><Bar dataKey="checkIns" fill="#0b8f63" radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer>
            </Card>
            <Card className="p-5"><h3 className="font-extrabold text-sm mb-1">Capacity vs attendance by event</h3><p className="text-muted text-[11px] mb-4">Database-derived counts per event</p>
              <ResponsiveContainer width="100%" height={230}><BarChart data={data?.capacityTrend || []}><CartesianGrid strokeDasharray="3 3" stroke="var(--line)" /><XAxis dataKey="name" tick={axis} /><YAxis tick={axis} allowDecimals={false} /><Tooltip contentStyle={tooltipStyle} /><Legend wrapperStyle={{ fontSize: 11 }} /><Bar dataKey="capacity" fill="#cbd5e8" radius={[4, 4, 0, 0]} /><Bar dataKey="confirmed" fill="#5454d4" radius={[4, 4, 0, 0]} /><Bar dataKey="attended" fill="#0b8f63" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>
            </Card>
            <Card className="p-5"><h3 className="font-extrabold text-sm mb-1">Registration status breakdown</h3><p className="text-muted text-[11px] mb-4">Confirmed, waitlisted, cancelled and checked in</p>
              <ResponsiveContainer width="100%" height={230}><PieChart><Pie data={(data?.statusBreakdown || []).filter((s) => s.value > 0)} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={85} label={{ fontSize: 11 }}>{COLORS.map((c, i) => <Cell key={i} fill={c} />)}</Pie><Tooltip contentStyle={tooltipStyle} /><Legend wrapperStyle={{ fontSize: 11 }} /></PieChart></ResponsiveContainer>
            </Card>
          </div>
          <Card className="p-5 mt-6 overflow-hidden"><h3 className="font-extrabold text-sm mb-4">Event comparison</h3>
            {(data?.perEvent || []).length === 0 ? <p className="text-muted text-xs">No authorized events yet.</p> : <div className="overflow-x-auto scroll-thin"><table className="w-full text-[12.5px]"><thead className="bg-surface-2 text-muted text-[10.5px] uppercase font-bold"><tr><th className="text-left p-3">Event</th><th className="text-left p-3">Capacity</th><th className="text-left p-3">Confirmed</th><th className="text-left p-3">Checked in</th><th className="text-left p-3">Absent</th><th className="text-left p-3">Attendance</th><th className="text-left p-3">Utilization</th></tr></thead><tbody className="divide-y divide-[var(--line)]">{(data?.perEvent || []).map((e) => <tr key={e.id} className="hover:bg-surface-2"><td className="p-3 font-bold">{e.name}<p className="text-[10.5px] text-muted font-normal">{fmtDate(e.startsAt)} · {e.category}</p></td><td className="p-3">{e.capacity}</td><td className="p-3">{e.confirmed}</td><td className="p-3">{e.attended}</td><td className="p-3">{e.absent}</td><td className="p-3"><Badge tone={e.attendanceRate >= 70 ? 'ok' : 'warn'}>{e.attendanceRate}%</Badge></td><td className="p-3">{e.utilization}%</td></tr>)}</tbody></table></div>}
          </Card>
        </>
      )}
    </>
  );
}

const REPORT_TYPES = [
  { id: 'registrations', label: 'Registrations' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'events', label: 'Event summary' },
  { id: 'participants', label: 'Participants' },
];

export function ReportsPage() {
  const { events, loading: eventsLoading } = useManagedEvents();
  const [type, setType] = useState('registrations');
  const [eventId, setEventId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { setReport(await get<ReportResponse>(`/api/reports${qs({ type, eventId, from, to })}`)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not generate report.'); setReport(null); }
    finally { setLoading(false); }
  }, [type, eventId, from, to]);
  useEffect(() => { load(); }, [load]);
  const exportFile = (format: 'csv' | 'pdf') => {
    if (!report) return;
    const name = `eventora-${type}-${new Date().toISOString().slice(0, 10)}.${format}`;
    try {
      if (format === 'csv') downloadCsv(report, name); else downloadPdf(report, name);
      toast.push(`${format.toUpperCase()} exported with ${report.rows.length} rows.`, 'success');
    } catch { toast.push('Could not generate the file.', 'error'); }
  };
  return (
    <>
      <PageHeader eyebrow="Reports" title="Export verified data" description="CSV and PDF reports built from authorized database rows. QR tokens are never included in exports." actions={<><Button variant="secondary" size="sm" onClick={() => exportFile('csv')} disabled={!report}><Download size={14} /> CSV</Button><Button size="sm" onClick={() => exportFile('pdf')} disabled={!report}><FileDown size={14} /> PDF</Button></>} />
      <Card className="p-4 mb-6">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Field label="Report type"><Select value={type} onChange={(e) => setType(e.target.value)}>{REPORT_TYPES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</Select></Field>
          <EventPicker events={events} value={eventId} onChange={setEventId} label="Event filter" />
          <Field label="From date"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="To date"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
        <div className="flex flex-wrap gap-2 mt-4"><Button variant="secondary" size="sm" onClick={load} loading={loading}><RefreshCw size={14} /> Regenerate</Button><Button variant="ghost" size="sm" onClick={() => { setFrom(''); setTo(''); setEventId(''); }}>Clear filters</Button></div>
      </Card>
      {error && <ErrorState message={error} onRetry={load} />}
      {loading || eventsLoading ? <Skeleton className="h-64" /> : !report || report.rows.length === 0 ? <EmptyState icon={<FileDown size={22} />} title="No rows to export" description="No records match the selected filters. Reports are generated from live data only." /> : (
        <Card className="overflow-hidden">
          <div className="p-4 border-b border-line flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-bold">{report.rows.length} rows · generated {fmtDateTime(String(report.meta.generatedAt))}</p><Badge tone="info">Live database</Badge></div>
          <div className="overflow-x-auto scroll-thin max-h-[520px] overflow-y-auto"><table className="w-full text-[12px]"><thead className="bg-surface-2 text-muted text-[10.5px] uppercase font-bold sticky top-0"><tr>{report.columns.map((c) => <th key={c} className="text-left p-3 whitespace-nowrap">{c}</th>)}</tr></thead><tbody className="divide-y divide-[var(--line)]">{report.rows.slice(0, 200).map((row, i) => <tr key={i} className="hover:bg-surface-2">{row.map((cell, j) => <td key={j} className="p-3 whitespace-nowrap">{String(cell)}</td>)}</tr>)}</tbody></table></div>
          {report.rows.length > 200 && <p className="p-3 text-[11px] text-muted">Preview limited to 200 rows; the downloaded file contains all {report.rows.length} rows.</p>}
        </Card>
      )}
    </>
  );
}

export function OrganizerNotifications() {
  const { events, loading: eventsLoading } = useManagedEvents();
  const [notes, setNotes] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [eventId, setEventId] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [tab, setTab] = useState('inbox');
  const toast = useToast();
  useEffect(() => { if (!eventId && events.length) setEventId(events[0].id); }, [events, eventId]);
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { const d = await get<{ notifications: AppNotification[]; unread: number }>('/api/notifications'); setNotes(d.notifications); setUnread(d.unread); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load notifications.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3 || body.trim().length < 3 || !eventId) { toast.push('Select an event and enter a title and message.', 'error'); return; }
    setSending(true);
    try { const r = await post<{ sent: number }>('/api/notifications', { eventId, title: title.trim(), body: body.trim() }); toast.push(`Announcement delivered to ${r.sent} participants.`, 'success'); setTitle(''); setBody(''); }
    catch (err) { toast.push(err instanceof ApiError ? err.message : 'Could not send announcement.', 'error'); }
    finally { setSending(false); }
  };
  const markAll = async () => { await put('/api/notifications', { all: true }); await load(); };
  return (
    <>
      <PageHeader eyebrow="Communications" title="Notifications & announcements" description={`${unread} unread · send event announcements to confirmed and waitlisted participants.`} actions={<Button variant="secondary" size="sm" onClick={markAll}>Mark all read</Button>} />
      <div className="mb-5"><Tabs tabs={[{ id: 'inbox', label: 'Inbox' }, { id: 'broadcast', label: 'Send announcement' }]} active={tab} onChange={setTab} /></div>
      {tab === 'broadcast' ? (
        <Card className="p-6 max-w-2xl"><form onSubmit={send} className="space-y-4">
          <EventPicker events={events} value={eventId} onChange={setEventId} label="Recipients: participants of" />
          <Field label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Gate opens 30 minutes earlier" /></Field>
          <Field label="Message" hint="QR secrets are never included in notifications."><Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} placeholder="Please arrive at the north entrance with your pass ready." /></Field>
          <Button type="submit" loading={sending || eventsLoading}><Send size={15} /> Send to participants</Button>
        </form></Card>
      ) : (
        <>
          {error && <ErrorState message={error} onRetry={load} />}
          {loading ? <Skeleton className="h-56" /> : notes.length === 0 ? <EmptyState icon={<Bell size={22} />} title="No notifications" description="System and organizer activity will appear here." /> : <Card className="divide-y divide-[var(--line)] overflow-hidden">{notes.map((n) => (
            <div key={n.id} className={cn('p-4 sm:p-5 flex gap-3', !n.is_read && 'bg-[color-mix(in_srgb,var(--brand)_5%,transparent)]')}>
              <span className={cn('w-2 h-2 rounded-full mt-2 shrink-0', n.is_read ? 'bg-line' : 'bg-[var(--brand)]')} />
              <div className="flex-1"><div className="flex justify-between gap-3"><p className="font-bold text-sm">{n.title}</p><span className="text-[10.5px] text-muted">{relative(n.created_at)}</span></div><p className="text-[12.5px] text-muted mt-1">{n.body}</p><p className="text-[10.5px] text-muted mt-2 uppercase font-bold tracking-wide">{n.type.replace(/_/g, ' ')}</p></div>
              {!n.is_read && <button onClick={async () => { await put('/api/notifications', { id: n.id }); await load(); }} className="btn btn-ghost btn-sm text-[11px] self-start">Mark read</button>}
            </div>
          ))}</Card>}
        </>
      )}
    </>
  );
}

interface AuditEntry {
  id: string; action: string; actor_name: string; entity_type: string;
  entity_id: string | null; reason: string | null; created_at: string;
  metadata: Record<string, unknown>;
}

export function AuditPage() {
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { setLogs(await get<AuditEntry[]>('/api/audit')); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load audit log.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const filtered = logs.filter((l) => !search || `${l.action} ${l.actor_name} ${l.reason || ''} ${l.entity_id || ''}`.toLowerCase().includes(search.toLowerCase()));
  return (
    <>
      <PageHeader eyebrow="Security" title="Audit log" description="Immutable record of approvals, event changes, pass revocations, corrections, scans and exports." actions={<Button variant="secondary" size="sm" onClick={load}><RefreshCw size={14} /> Refresh</Button>} />
      <Card className="p-4 mb-5"><div className="relative"><Search size={16} className="absolute left-3.5 top-3 text-muted" /><Input className="pl-10" placeholder="Search actions, actors, entities…" value={search} onChange={(e) => setSearch(e.target.value)} /></div></Card>
      {error && <ErrorState message={error} onRetry={load} />}
      {loading ? <Skeleton className="h-64" /> : filtered.length === 0 ? <EmptyState icon={<Shield size={22} />} title="No audit entries" description="Security-relevant actions will be recorded here." /> : (
        <Card className="overflow-hidden"><div className="overflow-x-auto scroll-thin"><table className="w-full text-[12px]"><thead className="bg-surface-2 text-muted text-[10.5px] uppercase font-bold"><tr><th className="text-left p-4">Action</th><th className="text-left p-4">Actor</th><th className="text-left p-4">Entity</th><th className="text-left p-4">Reason</th><th className="text-left p-4">Timestamp</th></tr></thead><tbody className="divide-y divide-[var(--line)]">{filtered.map((l) => <tr key={l.id} className="hover:bg-surface-2"><td className="p-4"><Badge tone={l.action.includes('revoke') || l.action.includes('cancel') ? 'danger' : l.action.includes('check_in') || l.action.includes('approve') ? 'ok' : 'info'}>{l.action}</Badge></td><td className="p-4 font-bold">{l.actor_name}</td><td className="p-4 text-muted">{l.entity_type}<p className="mono text-[10px]">{l.entity_id?.slice(0, 24)}</p></td><td className="p-4 text-muted">{l.reason || '—'}</td><td className="p-4 text-muted whitespace-nowrap">{fmtDateTime(l.created_at)}</td></tr>)}</tbody></table></div></Card>
      )}
    </>
  );
}

export function OrganizerSettings() {
  const { profile, me, refresh } = useAuth();
  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [organization, setOrganization] = useState(profile?.organization || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  useEffect(() => { setFullName(profile?.full_name || ''); setOrganization(profile?.organization || ''); }, [profile]);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setError('');
    if (fullName.trim().length < 2) { setError('Enter your full name.'); return; }
    setBusy(true);
    try { await post('/api/me', { full_name: fullName.trim(), organization: organization.trim() || null, requested_role: 'student' }); await refresh(); toast.push('Profile saved.', 'success'); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not save profile.'); }
    finally { setBusy(false); }
  };
  return (
    <>
      <PageHeader eyebrow="Account" title="Organizer settings" description="Roles come from trusted database records. Contact an administrator to change access levels." />
      <div className="grid lg:grid-cols-3 gap-6">
        <Card className="p-6 lg:col-span-2"><form onSubmit={save} className="space-y-4">
          <Field label="Full name"><Input value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
          <Field label="Email"><Input value={profile?.email || ''} disabled className="opacity-65" /></Field>
          <Field label="Role"><Input value={profile?.role || ''} disabled className="opacity-65 capitalize" /></Field>
          <Field label="Organization"><Input value={organization} onChange={(e) => setOrganization(e.target.value)} /></Field>
          {error && <p className="field-error">{error}</p>}
          <Button type="submit" loading={busy}><Settings2 size={15} /> Save changes</Button>
        </form></Card>
        <div className="space-y-5">
          <Card className="p-5"><h3 className="font-extrabold text-sm mb-4 flex items-center gap-2"><Shield size={16} className="brand-text" /> Access summary</h3><div className="space-y-2.5 text-[12px]"><div className="flex justify-between"><span className="text-muted">Role</span><Badge tone="info" className="capitalize">{profile?.role}</Badge></div><div className="flex justify-between"><span className="text-muted">Status</span><Badge tone="ok">{profile?.status}</Badge></div><div className="flex justify-between"><span className="text-muted">Email verified</span><Badge tone={me?.user.emailVerified ? 'ok' : 'warn'}>{me?.user.emailVerified ? 'Yes' : 'Pending'}</Badge></div><div className="flex justify-between"><span className="text-muted">Membership</span><Badge tone={me?.membership?.status === 'approved' ? 'ok' : 'neutral'}>{me?.membership?.status || 'Owner account'}</Badge></div></div></Card>
          <Card className="p-5 text-[11.5px] text-muted leading-relaxed"><p className="font-extrabold text-ink text-sm mb-2 flex items-center gap-2"><CheckCircle2 size={15} className="text-[var(--ok)]" /> Security notes</p>All organizer actions are authorized server-side against event ownership or an explicit staff assignment. Row level security protects student data. Service-role keys never reach the browser.</Card>
        </div>
      </div>
    </>
  );
}
