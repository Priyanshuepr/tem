import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search, RefreshCw, Pencil, PlayCircle, XCircle, Users, UserCheck, CheckCircle2,
  Clock3, AlertCircle, Trash2, ArrowUp, Shield, CalendarDays,
} from 'lucide-react';
import { get, put, post, qs, ApiError } from '../../lib/api';
import type { EventItem, Registration, AttendanceRecord } from '../../lib/types';
import { deriveEventState } from '../../lib/eventState';
import { fmtRange, fmtDateTime, statusLabel } from '../../lib/utils';
import { useToast, Button, Badge, Card, EmptyState, ErrorState, PageHeader, Skeleton, StatCard, Input, Select, Field, Modal, Textarea } from '../../components/ui';
import { useManagedEvents, EventPicker } from './shared';

interface AttendanceData {
  event: EventItem;
  participants: (Registration & { attendance: AttendanceRecord | null })[];
  corrections: { id: string; action: string; reason: string | null; actor_name: string; created_at: string }[];
}

export function ManageEvents() {
  const { events, loading, error, load } = useManagedEvents();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [busy, setBusy] = useState('');
  const toast = useToast();
  const filtered = useMemo(() => events.filter((e) => {
    if (status !== 'all' && e.status !== status) return false;
    return !search || `${e.name} ${e.category} ${e.venue}`.toLowerCase().includes(search.toLowerCase());
  }), [events, search, status]);

  const action = async (id: string, act: string) => {
    if (act === 'cancel' && !window.confirm('Cancel this event? Participants will be notified and check-in will be disabled.')) return;
    setBusy(id);
    try { await put('/api/events', { id, action: act }); toast.push(`Event ${act} successful.`, 'success'); await load(); }
    catch (err) { toast.push(err instanceof ApiError ? err.message : 'Action failed.', 'error'); }
    finally { setBusy(''); }
  };

  return (
    <>
      <PageHeader eyebrow="Event management" title="Manage events" description="Publish, unpublish, cancel and edit events. Every lifecycle change is logged and communicated." actions={<><Button variant="secondary" size="sm" onClick={load}><RefreshCw size={14} /> Refresh</Button><Link to="/organizer/create" className="btn btn-primary btn-sm">+ Create event</Link></>} />
      <Card className="p-4 mb-6 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1"><Search size={16} className="absolute left-3.5 top-3 text-muted" /><Input className="pl-10" placeholder="Search events…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <Select className="sm:w-52" value={status} onChange={(e) => setStatus(e.target.value)}><option value="all">All statuses</option><option value="draft">Draft</option><option value="published">Published</option><option value="cancelled">Cancelled</option><option value="completed">Completed</option></Select>
      </Card>
      {error && <ErrorState message={error} onRetry={load} />}
      {loading ? <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>
        : filtered.length === 0 ? <EmptyState icon={<CalendarDays size={22} />} title="No events found" description="Create an event or adjust your filters." action={<Link to="/organizer/create" className="btn btn-primary btn-sm">Create event</Link>} />
          : <div className="space-y-3">{filtered.map((e) => {
            const s = deriveEventState(e);
            return (
              <Card key={e.id} className="p-4 sm:p-5 flex flex-col lg:flex-row gap-4 lg:items-center">
                <div className="w-full lg:w-[104px] h-[76px] rounded-xl overflow-hidden navy-panel shrink-0">{e.cover_url && <img src={e.cover_url} alt="" loading="lazy" className="w-full h-full object-cover" />}</div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2"><h3 className="font-extrabold text-[15px] truncate">{e.name}</h3><Badge tone={s.tone}>{s.label}</Badge></div>
                  <p className="text-muted text-[12px] mt-1">{e.category} · {fmtRange(e.starts_at, e.ends_at)} · {e.venue}</p>
                  <div className="flex flex-wrap gap-x-5 gap-y-1 mt-2.5 text-[11.5px] font-bold text-muted">
                    <span>{e.confirmed_count ?? 0}/{e.capacity} confirmed</span><span>{e.waitlist_count ?? 0} waitlisted</span><span>{e.attendance_count ?? 0} checked in</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <Link to={`/organizer/events/${e.id}`} className="btn btn-secondary btn-sm"><Pencil size={14} /> Edit</Link>
                  {e.status !== 'published' && <Button variant="secondary" size="sm" loading={busy === e.id} onClick={() => action(e.id, 'publish')}><PlayCircle size={14} /> Publish</Button>}
                  {e.status === 'published' && <Button variant="secondary" size="sm" loading={busy === e.id} onClick={() => action(e.id, 'unpublish')}>Unpublish</Button>}
                  {e.status !== 'cancelled' && <Button variant="danger" size="sm" loading={busy === e.id} onClick={() => action(e.id, 'cancel')}><XCircle size={14} /> Cancel</Button>}
                </div>
              </Card>
            );
          })}</div>}
    </>
  );
}

export function OrganizerRegistrations() {
  const { events, loading: eventsLoading, error: eventsError, load: loadEvents } = useManagedEvents();
  const [eventId, setEventId] = useState('');
  const [regs, setRegs] = useState<Registration[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [busy, setBusy] = useState('');
  const toast = useToast();
  useEffect(() => { if (!eventId && events.length) setEventId(events[0].id); }, [events, eventId]);
  const load = useCallback(async () => {
    if (!eventId) { setRegs([]); return; }
    setLoading(true); setError(null);
    try { setRegs(await get<Registration[]>(`/api/registrations${qs({ scope: 'event', eventId })}`)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load registrations.'); }
    finally { setLoading(false); }
  }, [eventId]);
  useEffect(() => { load(); }, [load]);
  const filtered = regs.filter((r) => {
    if (status !== 'all' && r.status !== status) return false;
    return !search || `${r.student_name} ${r.student_email} ${r.reg_code}`.toLowerCase().includes(search.toLowerCase());
  });
  const selected = events.find((e) => e.id === eventId);
  const cancel = async (r: Registration) => {
    if (!window.confirm(`Cancel registration ${r.reg_code}? The QR pass will be revoked and the seat released.`)) return;
    setBusy(r.id);
    try { await put('/api/registrations', { registrationId: r.id, reason: 'Cancelled by organizer' }); toast.push('Registration cancelled and seat released.', 'success'); await load(); await loadEvents(); }
    catch (err) { toast.push(err instanceof Error ? err.message : 'Cancellation failed.', 'error'); }
    finally { setBusy(''); }
  };
  const promote = async () => {
    setBusy('promote');
    try { await post('/api/registrations', { eventId, action: 'promote' }); toast.push('Next waitlisted participant promoted and notified.', 'success'); await load(); }
    catch (err) { toast.push(err instanceof ApiError ? err.message : 'No eligible participant to promote.', 'error'); }
    finally { setBusy(''); }
  };

  return (
    <>
      <PageHeader eyebrow="Participants" title="Registrations" description="Search registrations, cancel passes and safely promote the waitlist." />
      <Card className="p-4 mb-6 grid sm:grid-cols-3 gap-3">
        <EventPicker events={events} value={eventId} onChange={setEventId} />
        <Field label="Search participant"><Input placeholder="Name, email or ID" value={search} onChange={(e) => setSearch(e.target.value)} /></Field>
        <Field label="Status"><Select value={status} onChange={(e) => setStatus(e.target.value)}><option value="all">All statuses</option><option value="confirmed">Confirmed</option><option value="waitlisted">Waitlisted</option><option value="cancelled">Cancelled</option></Select></Field>
      </Card>
      {(eventsError || error) && <ErrorState message={error || eventsError || ''} onRetry={() => { loadEvents(); load(); }} />}
      {selected && <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard icon={<Users size={19} />} label="Capacity" value={selected.capacity} tone="info" />
        <StatCard icon={<CheckCircle2 size={19} />} label="Confirmed" value={selected.confirmed_count ?? 0} tone="ok" />
        <StatCard icon={<Clock3 size={19} />} label="Waitlisted" value={selected.waitlist_count ?? 0} tone="warn" />
        <StatCard icon={<UserCheck size={19} />} label="Checked in" value={selected.attendance_count ?? 0} tone="ok" />
      </div>}
      {selected && (selected.waitlist_count ?? 0) > 0 && (selected.remaining_seats ?? 0) > 0 && <div className="card p-4 mb-5 flex flex-col sm:flex-row items-center gap-3"><AlertCircle size={18} className="text-[var(--warn)] shrink-0" /><p className="text-[12.5px] flex-1">There are free seats and waitlisted participants. Promotion happens automatically on cancellation, or you can trigger it now.</p><Button variant="secondary" size="sm" onClick={promote} loading={busy === 'promote'}><ArrowUp size={14} /> Promote next</Button></div>}
      {loading || eventsLoading ? <Skeleton className="h-64" /> : filtered.length === 0 ? <EmptyState icon={<Users size={22} />} title="No registrations" description={eventId ? 'No participants match the current filters.' : 'Select an event to view its registrations.'} /> : (
        <Card className="overflow-hidden"><div className="overflow-x-auto scroll-thin"><table className="w-full text-[12.5px]">
          <thead className="bg-surface-2 text-muted text-[10.5px] uppercase font-bold"><tr><th className="text-left p-4">Participant</th><th className="text-left p-4">Registration ID</th><th className="text-left p-4">Status</th><th className="text-left p-4">Seat</th><th className="text-left p-4">Registered</th><th className="text-left p-4">Attendance</th><th className="text-right p-4">Actions</th></tr></thead>
          <tbody className="divide-y divide-[var(--line)]">{filtered.map((r) => (
            <tr key={r.id} className="hover:bg-surface-2">
              <td className="p-4"><p className="font-bold">{r.student_name}</p><p className="text-[11px] text-muted">{r.student_email}</p></td>
              <td className="p-4 mono text-[11.5px]">{r.reg_code}</td>
              <td className="p-4"><Badge tone={r.status === 'confirmed' ? 'ok' : r.status === 'waitlisted' ? 'warn' : r.status === 'cancelled' ? 'danger' : 'neutral'}>{statusLabel(r.status)}</Badge></td>
              <td className="p-4">{r.seat_no ?? '—'}</td><td className="p-4 text-muted">{fmtDateTime(r.created_at)}</td>
              <td className="p-4">{r.attendance ? <span className="text-[var(--ok)] font-bold">Present</span> : <span className="text-muted">—</span>}</td>
              <td className="p-4 text-right">{r.status !== 'cancelled' && <Button variant="danger" size="sm" loading={busy === r.id} onClick={() => cancel(r)}><Trash2 size={13} /> Cancel</Button>}</td>
            </tr>
          ))}</tbody>
        </table></div></Card>
      )}
    </>
  );
}

export function AttendancePage() {
  const { events, loading: eventsLoading, error: eventsError, load: loadEvents } = useManagedEvents();
  const [eventId, setEventId] = useState('');
  const [data, setData] = useState<AttendanceData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [modal, setModal] = useState<{ reg: Registration; action: 'add' | 'remove' } | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => { if (!eventId && events.length) setEventId(events[0].id); }, [events, eventId]);
  const load = useCallback(async () => {
    if (!eventId) { setData(null); return; }
    setLoading(true); setError(null);
    try { setData(await get<AttendanceData>(`/api/attendance${qs({ eventId })}`)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load attendance.'); }
    finally { setLoading(false); }
  }, [eventId]);
  useEffect(() => { load(); }, [load]);

  const confirmed = data?.participants.filter((p) => p.status === 'confirmed') || [];
  const checkedIn = confirmed.filter((p) => p.attendance).length;
  const absent = confirmed.length - checkedIn;
  const rate = confirmed.length ? Math.round((checkedIn / confirmed.length) * 100) : 0;
  const filtered = (data?.participants || []).filter((p) => {
    if (filter === 'present' && !p.attendance) return false;
    if (filter === 'absent' && (p.attendance || p.status !== 'confirmed')) return false;
    return !search || `${p.student_name} ${p.student_email} ${p.reg_code}`.toLowerCase().includes(search.toLowerCase());
  });

  const correct = async () => {
    if (!modal) return;
    if (reason.trim().length < 8) { toast.push('A correction reason of at least 8 characters is required.', 'error'); return; }
    setBusy(true);
    try {
      await post('/api/attendance', { eventId, registrationId: modal.reg.id, action: modal.action, reason: reason.trim() });
      toast.push('Attendance corrected and written to the audit log.', 'success');
      setModal(null); setReason(''); await load(); await loadEvents();
    } catch (err) { toast.push(err instanceof ApiError ? err.message : 'Correction failed.', 'error'); }
    finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader eyebrow="Attendance" title="Attendance & corrections" description="Confirmed, checked-in, absent and percentage — derived from attendance records. Corrections require a reason and are audited." />
      <Card className="p-4 mb-6 grid sm:grid-cols-2 gap-3">
        <EventPicker events={events} value={eventId} onChange={setEventId} />
        <Field label="Filter"><Select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">All participants</option><option value="present">Checked in</option><option value="absent">Absent</option></Select></Field>
      </Card>
      {(eventsError || error) && <ErrorState message={error || eventsError || ''} onRetry={() => { loadEvents(); load(); }} />}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard icon={<Users size={19} />} label="Confirmed" value={confirmed.length} tone="info" />
        <StatCard icon={<CheckCircle2 size={19} />} label="Checked in" value={checkedIn} tone="ok" />
        <StatCard icon={<Clock3 size={19} />} label="Absent" value={absent} tone="warn" />
        <StatCard icon={<UserCheck size={19} />} label="Attendance %" value={`${rate}%`} sub="Of confirmed registrations" tone="ok" />
      </div>
      <Card className="p-4 mb-5"><div className="relative"><Search size={16} className="absolute left-3.5 top-3 text-muted" /><Input className="pl-10" placeholder="Search participant name, email or registration ID…" value={search} onChange={(e) => setSearch(e.target.value)} /></div></Card>
      {loading || eventsLoading ? <Skeleton className="h-64" /> : filtered.length === 0 ? <EmptyState icon={<UserCheck size={22} />} title="No participants" description={eventId ? 'No participants match this filter.' : 'Select an event to view attendance.'} /> : (
        <Card className="overflow-hidden"><div className="overflow-x-auto scroll-thin"><table className="w-full text-[12.5px]">
          <thead className="bg-surface-2 text-muted text-[10.5px] uppercase font-bold"><tr><th className="text-left p-4">Participant</th><th className="text-left p-4">Registration ID</th><th className="text-left p-4">Status</th><th className="text-left p-4">Check-in time</th><th className="text-left p-4">Scanner / staff</th><th className="text-right p-4">Correction</th></tr></thead>
          <tbody className="divide-y divide-[var(--line)]">{filtered.map((p) => (
            <tr key={p.id} className="hover:bg-surface-2">
              <td className="p-4"><p className="font-bold">{p.student_name}</p><p className="text-[11px] text-muted">{p.student_email}</p></td>
              <td className="p-4 mono text-[11.5px]">{p.reg_code}</td>
              <td className="p-4"><Badge tone={p.attendance ? 'ok' : p.status === 'confirmed' ? 'warn' : 'neutral'}>{p.attendance ? 'Present' : p.status === 'confirmed' ? 'Absent' : statusLabel(p.status)}</Badge></td>
              <td className="p-4 text-muted">{p.attendance ? fmtDateTime(p.attendance.checked_in_at) : '—'}</td>
              <td className="p-4 text-muted">{p.attendance?.scanner_name || '—'}<p className="text-[10.5px]">{p.attendance?.method || ''}</p></td>
              <td className="p-4 text-right">
                {p.status === 'confirmed' && <Button variant={p.attendance ? 'danger' : 'secondary'} size="sm" onClick={() => { setModal({ reg: p, action: p.attendance ? 'remove' : 'add' }); setReason(''); }}>{p.attendance ? 'Remove' : 'Mark present'}</Button>}
              </td>
            </tr>
          ))}</tbody>
        </table></div></Card>
      )}
      {data && data.corrections.length > 0 && <Card className="p-5 mt-6"><h3 className="font-extrabold text-sm flex items-center gap-2"><Shield size={16} className="brand-text" /> Manual correction audit trail</h3><div className="mt-4 space-y-2.5">{data.corrections.map((c) => <div key={c.id} className="p-3 rounded-xl bg-surface-2 text-[11.5px]"><p className="font-bold">{c.action} · {c.actor_name}</p><p className="text-muted mt-0.5">{c.reason}</p><p className="text-muted mt-1">{fmtDateTime(c.created_at)}</p></div>)}</div></Card>}
      <Modal open={Boolean(modal)} onClose={() => setModal(null)} title="Manual attendance correction">
        <p className="text-muted text-sm leading-relaxed mb-4">This change is written to the immutable audit log with your identity, a timestamp and a reason. It never silently alters attendance.</p>
        <div className="p-3 rounded-xl bg-surface-2 mb-4 text-[12px]"><p className="font-bold">{modal?.reg.student_name}</p><p className="mono text-[11px] text-muted mt-1">{modal?.reg.reg_code}</p><p className="text-muted mt-1">Action: {modal?.action === 'add' ? 'Mark present' : 'Remove check-in'}</p></div>
        <Field label="Reason (minimum 8 characters)" error={reason && reason.trim().length < 8 ? 'Please describe why this correction is needed' : undefined}><Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Gate scanner offline, participant verified with photo ID at 10:42" rows={3} /></Field>
        <div className="flex gap-2 justify-end mt-5"><Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button><Button onClick={correct} loading={busy}>Save correction</Button></div>
      </Modal>
    </>
  );
}
