import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  CalendarDays, MapPin, Ticket, CheckCircle2, Clock3, Search, SlidersHorizontal,
  QrCode, History, Bell, AlertCircle, ShieldCheck, GraduationCap,
  ChevronRight, RefreshCw, X, Info, Mail, UserRound,
} from 'lucide-react';
import { get, post, put, qs, ApiError } from '../lib/api';
import type { Category, EventItem, Registration, PassBundle, AppNotification, MeResponse } from '../lib/types';
import { deriveEventState } from '../lib/eventState';
import { fmtDate, fmtTime, fmtDateTime, fmtRange, relative, statusLabel, cn } from '../lib/utils';
import EventCard from '../components/EventCard';
import PassTicket from '../components/PassTicket';
import { useToast, Button, Badge, Card, EmptyState, ErrorState, PageHeader, Skeleton, StatCard, Select, Input, Field, Tabs } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';

// Captured once at module load so render stays pure and deterministic.
const PAGE_LOAD_TIME = Date.now();

function useStudentData() {
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [r, e, c, m] = await Promise.all([
        get<Registration[]>('/api/registrations?scope=mine'),
        get<EventItem[]>('/api/events?scope=public'),
        get<Category[]>('/api/categories'),
        get<MeResponse>('/api/me'),
      ]);
      setRegistrations(r); setEvents(e); setCategories(c); setMe(m);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not load your data.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  return { registrations, events, categories, me, loading, error, load };
}

function LoadingGrid({ count = 6 }: { count?: number }) {
  return <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">{Array.from({ length: count }).map((_, i) => <Skeleton key={i} className="h-[340px]" />)}</div>;
}

export function StudentDashboard() {
  const { registrations, events, loading, error, load, me } = useStudentData();
  const { profile } = useAuth();
  const now = PAGE_LOAD_TIME;
  const active = registrations.filter((r) => r.status !== 'cancelled');
  const upcoming = active.filter((r) => r.event && Date.parse(r.event.starts_at) > now);
  const attended = active.filter((r) => r.attendance);
  const pending = active.filter((r) => r.status === 'waitlisted');
  const regIds = new Set(active.map((r) => r.event_id));
  const suggestions = events.filter((e) => !regIds.has(e.id) && deriveEventState(e).canRegister).slice(0, 3);
  const reminders = upcoming.sort((a, b) => Date.parse(a.event!.starts_at) - Date.parse(b.event!.starts_at)).slice(0, 3);

  return (
    <>
      <PageHeader eyebrow="Student portal" title={`Hello, ${profile?.full_name?.split(' ')[0] || 'there'} 👋`} description="Your registrations, passes and attendance — all read live from the database." actions={<Link to="/discover" className="btn btn-primary"><Search size={16} /> Discover events</Link>} />
      {error && <ErrorState message={error} onRetry={load} />}
      {loading ? <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[118px]" />)}</div> : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon={<Ticket size={19} />} label="Registered" value={active.length} sub="Active registrations" tone="info" />
          <StatCard icon={<CalendarDays size={19} />} label="Upcoming" value={upcoming.length} sub="Events ahead of you" tone="ok" />
          <StatCard icon={<CheckCircle2 size={19} />} label="Attended" value={attended.length} sub="Verified check-ins" tone="ok" />
          <StatCard icon={<Clock3 size={19} />} label="Pending" value={pending.length} sub="Waitlisted registrations" tone="warn" />
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-6 mt-7">
        <div className="lg:col-span-2 space-y-6">
          <section>
            <div className="flex items-center justify-between mb-4"><h2 className="font-extrabold text-lg">Recent registrations</h2><Link to="/passes" className="text-xs font-bold brand-text flex items-center gap-1">My passes <ChevronRight size={14} /></Link></div>
            {loading ? <Skeleton className="h-52" /> : active.length === 0
              ? <EmptyState icon={<Ticket size={22} />} title="No registrations yet" description="Find an event and register to receive your unique ID and QR pass." action={<Link to="/discover" className="btn btn-primary btn-sm">Browse events</Link>} />
              : <Card className="divide-y divide-[var(--line)] overflow-hidden">
                {active.slice(0, 5).map((r) => {
                  const e = r.event;
                  const state = e ? deriveEventState(e) : null;
                  return <Link key={r.id} to={`/events/${r.event_id}`} className="flex items-center gap-4 p-4 hover:bg-surface-2 transition">
                    <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 navy-panel">{e?.cover_url && <img src={e.cover_url} alt="" className="w-full h-full object-cover" loading="lazy" />}</div>
                    <div className="flex-1 min-w-0"><p className="font-bold text-sm truncate">{e?.name || 'Event'}</p><p className="text-muted text-[11.5px] mt-0.5">{e ? fmtRange(e.starts_at, e.ends_at) : '—'} · {e?.venue}</p><p className="mono text-[10.5px] text-muted mt-1">{r.reg_code}</p></div>
                    <div className="text-right shrink-0"><Badge tone={r.status === 'confirmed' ? 'ok' : r.status === 'waitlisted' ? 'warn' : 'neutral'}>{statusLabel(r.status)}</Badge>{r.attendance && <p className="text-[10px] text-[var(--ok)] font-bold mt-1.5">Checked in</p>}{state?.isFull && <p className="text-[10px] text-muted mt-1">Full</p>}</div>
                  </Link>;
                })}
              </Card>}
          </section>
          <section>
            <div className="flex items-center justify-between mb-4"><h2 className="font-extrabold text-lg">Recommended for you</h2><Link to="/discover" className="text-xs font-bold brand-text">View all</Link></div>
            {loading ? <LoadingGrid count={3} /> : suggestions.length ? <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">{suggestions.map((e) => <EventCard key={e.id} event={e} compact />)}</div>
              : <EmptyState icon={<CalendarDays size={22} />} title="Nothing open right now" description="No published events currently have open registration. Check back soon." />}
          </section>
        </div>
        <div className="space-y-6">
          <Card className="p-5">
            <h3 className="font-extrabold text-sm flex items-center gap-2"><Bell size={16} className="brand-text" /> Upcoming reminders</h3>
            {loading ? <Skeleton className="h-24 mt-4" /> : reminders.length === 0 ? <p className="text-muted text-xs mt-4 leading-relaxed">No upcoming events on your calendar.</p> : <div className="mt-4 space-y-3">{reminders.map((r) => (
              <Link key={r.id} to={`/events/${r.event_id}`} className="block p-3 rounded-xl bg-surface-2 hover:opacity-80 transition">
                <p className="text-[12.5px] font-bold truncate">{r.event?.name}</p>
                <p className="text-[11px] text-muted mt-1">{r.event ? fmtDateTime(r.event.starts_at) : '—'}</p>
                <p className="text-[10.5px] brand-text font-bold mt-1.5">{r.status === 'confirmed' ? 'Pass ready' : 'On waitlist'}</p>
              </Link>
            ))}</div>}
            <Link to="/notifications" className="text-[11.5px] font-bold brand-text mt-4 inline-flex items-center gap-1">All notifications <ChevronRight size={13} /></Link>
          </Card>
          <Card className="p-5 navy-panel text-white border-transparent">
            <div className="flex items-center gap-2 font-extrabold text-sm"><ShieldCheck size={17} /> Your account</div>
            <div className="mt-4 space-y-2 text-[12px] text-white/75">
              <p className="flex justify-between"><span>Role</span><span className="font-bold capitalize text-white">{profile?.role || '—'}</span></p>
              <p className="flex justify-between"><span>Email</span><span className="font-bold text-white">{me?.user.emailVerified ? 'Verified' : 'Unverified'}</span></p>
              <p className="flex justify-between"><span>Passes</span><span className="font-bold text-white">{me?.counts.confirmedPasses ?? 0}</span></p>
            </div>
            {profile?.role === 'student' && <Link to="/settings" className="btn btn-secondary btn-sm w-full mt-5 !bg-white/10 !border-white/20 !text-white">Request organizer access</Link>}
          </Card>
        </div>
      </div>
    </>
  );
}

export function Discover() {
  const { events, categories, registrations, loading, error, load } = useStudentData();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [state, setState] = useState('all');
  const [showFilters, setShowFilters] = useState(false);
  const regIds = useMemo(() => new Set(registrations.filter((r) => r.status !== 'cancelled').map((r) => r.event_id)), [registrations]);
  const filtered = useMemo(() => events.filter((e) => {
    if (category !== 'all' && e.category !== category) return false;
    if (from && Date.parse(e.starts_at) < Date.parse(from)) return false;
    if (to && Date.parse(e.starts_at) > Date.parse(to) + 86400000) return false;
    if (search && !`${e.name} ${e.description} ${e.venue} ${e.category} ${e.organization || ''}`.toLowerCase().includes(search.toLowerCase())) return false;
    const s = deriveEventState(e);
    if (state === 'open' && !s.registrationOpen) return false;
    if (state === 'upcoming' && !s.isUpcoming) return false;
    if (state === 'full' && !s.isFull) return false;
    if (state === 'ongoing' && !s.isOngoing) return false;
    if (state === 'completed' && !s.isCompleted) return false;
    return true;
  }), [events, category, from, to, search, state]);

  return (
    <>
      <PageHeader eyebrow="Discover" title="Find your next event" description={`${events.length} published event${events.length === 1 ? '' : 's'} · capacity and status are computed from live registrations.`} />
      <Card className="p-4 mb-6">
        <div className="flex gap-2">
          <div className="relative flex-1"><Search size={17} className="absolute left-3.5 top-3 text-muted" /><Input className="pl-10" placeholder="Search events, venues, organizers…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <Button variant="secondary" onClick={() => setShowFilters((s) => !s)}><SlidersHorizontal size={16} /> <span className="hidden sm:inline">Filters</span></Button>
        </div>
        {showFilters && <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4 pt-4 border-t border-line">
          <Field label="Category"><Select value={category} onChange={(e) => setCategory(e.target.value)}><option value="all">All categories</option>{categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}</Select></Field>
          <Field label="Event status"><Select value={state} onChange={(e) => setState(e.target.value)}><option value="all">All statuses</option><option value="open">Registration open</option><option value="upcoming">Upcoming</option><option value="full">Full</option><option value="ongoing">Ongoing</option><option value="completed">Completed</option></Select></Field>
          <Field label="From date"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="To date"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <div className="sm:col-span-2 lg:col-span-4 flex justify-end"><Button variant="ghost" size="sm" onClick={() => { setSearch(''); setCategory('all'); setFrom(''); setTo(''); setState('all'); }}><X size={14} /> Clear filters</Button></div>
        </div>}
      </Card>
      {error && <ErrorState message={error} onRetry={load} />}
      <p className="text-muted text-xs font-bold mb-4">{loading ? 'Loading events…' : `${filtered.length} result${filtered.length === 1 ? '' : 's'}`}</p>
      {loading ? <LoadingGrid /> : filtered.length === 0 ? <EmptyState icon={<Search size={22} />} title="No events match" description="Try clearing filters or searching for something else." action={<Button variant="secondary" size="sm" onClick={() => { setSearch(''); setCategory('all'); setState('all'); setFrom(''); setTo(''); }}>Clear filters</Button>} />
        : <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">{filtered.map((e) => <EventCard key={e.id} event={e} registered={regIds.has(e.id)} />)}</div>}
    </>
  );
}

export function EventDetail() {
  const { id } = useParams();
  const toast = useToast();
  const { profile } = useAuth();
  const [event, setEvent] = useState<EventItem | null>(null);
  const [registration, setRegistration] = useState<Registration | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const e = await get<EventItem>(`/api/events${qs({ scope: 'single', id })}`);
      setEvent(e);
      const regs = await get<Registration[]>('/api/registrations?scope=mine');
      setRegistration(regs.find((r) => r.event_id === id && r.status !== 'cancelled') || null);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not load this event.'); }
    finally { setLoading(false); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const register = async () => {
    if (!event) return;
    setBusy(true);
    try {
      const r = await post<Registration>('/api/registrations', { eventId: event.id });
      toast.push(r.status === 'waitlisted' ? 'You joined the waitlist. We will notify you when a seat opens.' : `Registration confirmed · ${r.reg_code}`, 'success');
      await load();
    } catch (err) { toast.push(err instanceof ApiError ? err.message : 'Registration failed.', 'error'); }
    finally { setBusy(false); }
  };
  const cancel = async () => {
    if (!registration) return;
    if (!window.confirm('Cancel this registration? Your QR pass will be permanently invalidated and the seat released.')) return;
    setBusy(true);
    try { await put('/api/registrations', { registrationId: registration.id, reason: 'Cancelled by participant' }); toast.push('Registration cancelled. Your pass is now invalid.', 'success'); await load(); }
    catch (err) { toast.push(err instanceof Error ? err.message : 'Cancellation failed.', 'error'); }
    finally { setBusy(false); }
  };

  if (loading) return <div className="space-y-5"><Skeleton className="h-[260px]" /><Skeleton className="h-40" /></div>;
  if (error || !event) return <ErrorState message={error || 'Event not found.'} onRetry={load} />;
  const state = deriveEventState(event);
  const remaining = event.remaining_seats ?? Math.max(0, event.capacity - (event.confirmed_count || 0));
  const pct = Math.min(100, Math.round(((event.confirmed_count || 0) / event.capacity) * 100));

  return (
    <>
      <Link to="/discover" className="text-xs font-bold text-muted hover:brand-text inline-flex items-center gap-1 mb-5">← Back to discovery</Link>
      <div className="card overflow-hidden">
        <div className="relative h-[220px] sm:h-[290px] navy-panel">
          {event.cover_url && <img src={event.cover_url} alt={`${event.name} cover`} className="w-full h-full object-cover" />}
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
          <div className="absolute bottom-5 left-5 sm:bottom-7 sm:left-7 right-5">
            <div className="flex flex-wrap gap-2 mb-3"><Badge tone="info">{event.category}</Badge><Badge tone={state.tone === 'ok' ? 'ok' : state.tone === 'danger' ? 'danger' : state.tone === 'warn' ? 'warn' : 'neutral'}>{state.label}</Badge></div>
            <h1 className="text-white text-2xl sm:text-4xl font-extrabold tracking-tight">{event.name}</h1>
            <p className="text-white/75 text-sm mt-2">Organized by {event.organization || 'EVENTORA'}</p>
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-6 mt-6">
        <div className="lg:col-span-2 space-y-6">
          <Card className="p-6"><h2 className="font-extrabold text-lg mb-3">About this event</h2><p className="text-[14px] leading-relaxed text-muted whitespace-pre-line">{event.description}</p></Card>
          <Card className="p-6">
            <h2 className="font-extrabold text-lg mb-4">Schedule & location</h2>
            <div className="grid sm:grid-cols-2 gap-5">
              <div className="flex gap-3"><CalendarDays size={19} className="brand-text shrink-0 mt-0.5" /><div><p className="text-[11px] font-bold uppercase tracking-wide text-muted">Date & time</p><p className="text-sm font-bold mt-1">{fmtRange(event.starts_at, event.ends_at)}</p><p className="text-[11.5px] text-muted mt-1">Registration closes {fmtDateTime(event.registration_closes_at)}</p></div></div>
              <div className="flex gap-3"><MapPin size={19} className="brand-text shrink-0 mt-0.5" /><div><p className="text-[11px] font-bold uppercase tracking-wide text-muted">Venue</p><p className="text-sm font-bold mt-1">{event.venue}</p></div></div>
            </div>
          </Card>
          <Card className="p-6">
            <h2 className="font-extrabold text-lg mb-4">Eligibility & rules</h2>
            <div className="space-y-4 text-[13px]">
              <div className="flex gap-3"><GraduationCap size={17} className="text-muted shrink-0 mt-0.5" /><div><p className="font-bold">Who can register</p><p className="text-muted mt-1">{event.eligibility || 'Open to all registered students and participants.'}{event.eligibility_domain ? ` Restricted to @${event.eligibility_domain.replace(/^@/, '')} email addresses.` : ''}</p></div></div>
              <div className="flex gap-3"><Info size={17} className="text-muted shrink-0 mt-0.5" /><div><p className="font-bold">Instructions</p><p className="text-muted mt-1 whitespace-pre-line">{event.instructions || 'Bring a valid student ID and your EVENTORA QR pass to the entry gate.'}</p></div></div>
              <div className="flex gap-3"><Mail size={17} className="text-muted shrink-0 mt-0.5" /><div><p className="font-bold">Contact</p><p className="text-muted mt-1">{event.contact_email}</p></div></div>
              <div className="flex gap-3"><ShieldCheck size={17} className="text-muted shrink-0 mt-0.5" /><div><p className="font-bold">Entry policy</p><p className="text-muted mt-1">Check-in {event.checkin_enabled ? 'enabled' : 'disabled'}{event.checkin_opens_at ? ` from ${fmtDateTime(event.checkin_opens_at)}` : ''}{event.checkin_closes_at ? ` until ${fmtDateTime(event.checkin_closes_at)}` : ''}. One QR pass admits one participant once. {event.waitlist_enabled ? 'A waitlist is active when full.' : 'No waitlist for this event.'}</p></div></div>
            </div>
          </Card>
        </div>
        <div className="space-y-5">
          <Card className="p-6">
            <h3 className="font-extrabold text-base">Capacity</h3>
            <div className="flex items-end justify-between mt-4"><p className="text-3xl font-extrabold">{remaining}<span className="text-base font-bold text-muted"> / {event.capacity}</span></p><p className="text-muted text-xs font-bold">seats left</p></div>
            <div className="h-2 rounded-full bg-surface-2 mt-3 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: pct >= 100 ? 'var(--warn)' : 'linear-gradient(90deg,var(--brand),var(--brand-2))' }} /></div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-[12px]">
              <div className="p-3 rounded-xl bg-surface-2"><p className="text-muted text-[10px] font-bold uppercase">Confirmed</p><p className="font-extrabold text-base mt-0.5">{event.confirmed_count ?? 0}</p></div>
              <div className="p-3 rounded-xl bg-surface-2"><p className="text-muted text-[10px] font-bold uppercase">Waitlist</p><p className="font-extrabold text-base mt-0.5">{event.waitlist_count ?? 0}</p></div>
            </div>
            <div className="mt-5 pt-5 border-t border-line">
              {registration ? (
                <>
                  <div className="p-3 rounded-xl bg-surface-2 mb-3"><p className="text-[10px] font-bold uppercase text-muted">Your registration</p><p className="mono text-sm font-bold mt-1">{registration.reg_code}</p><Badge tone={registration.status === 'confirmed' ? 'ok' : 'warn'} className="mt-2">{statusLabel(registration.status)}</Badge></div>
                  {registration.status === 'confirmed' && <Link to={`/pass/${registration.id}`} className="btn btn-primary w-full"><QrCode size={16} /> View QR pass</Link>}
                  <Button variant="danger" className="w-full mt-2" onClick={cancel} loading={busy}>Cancel registration</Button>
                </>
              ) : profile?.role === 'student' || profile?.role === 'admin' ? (
                <>
                  <Button className="w-full" onClick={register} loading={busy} disabled={!state.canRegister}>{state.key === 'full' && event.waitlist_enabled ? 'Join waitlist' : 'Register now'}</Button>
                  {!state.canRegister && <p className="text-muted text-[11.5px] text-center mt-3">{state.reason}</p>}
                  {state.isFull && event.waitlist_enabled && <p className="text-muted text-[11.5px] text-center mt-2">Capacity enforced atomically on the server.</p>}
                </>
              ) : <p className="text-muted text-xs leading-relaxed">Organizer and staff accounts cannot register as participants. Use a student account.</p>}
            </div>
          </Card>
          <Card className="p-5"><h3 className="font-extrabold text-sm mb-3">Event timeline</h3><div className="space-y-3 text-[12px]">
            {[{ l: 'Registration opens', v: event.registration_opens_at }, { l: 'Registration closes', v: event.registration_closes_at }, { l: 'Event starts', v: event.starts_at }, { l: 'Event ends', v: event.ends_at }].map((t) => (
              <div key={t.l} className="flex justify-between gap-2"><span className="text-muted">{t.l}</span><span className="font-bold text-right">{fmtDate(t.v)}, {fmtTime(t.v)}</span></div>
            ))}
          </div></Card>
        </div>
      </div>
    </>
  );
}

export function MyPasses() {
  const [passes, setPasses] = useState<PassBundle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { setPasses(await get<PassBundle[]>('/api/passes?mine=1')); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load passes.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const reissue = async (registrationId: string) => { await post('/api/passes', { registrationId }); await load(); };
  return (
    <>
      <PageHeader eyebrow="My QR passes" title="Your entry tickets" description="Each pass holds a unique, unpredictable token. Only its hash is stored; old passes stop working when reissued." actions={<Button variant="secondary" size="sm" onClick={load}><RefreshCw size={14} /> Refresh</Button>} />
      {error && <ErrorState message={error} onRetry={load} />}
      {loading ? <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-6">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-[520px]" />)}</div>
        : passes.length === 0 ? <EmptyState icon={<QrCode size={22} />} title="No active QR passes" description="Confirmed registrations automatically create a secure pass. Register for an event to get one." action={<Link to="/discover" className="btn btn-primary btn-sm">Discover events</Link>} />
          : <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-6">{passes.map((p) => <PassTicket key={p.registration.id} bundle={p} onReissue={() => reissue(p.registration.id)} />)}</div>}
      {!loading && passes.length > 0 && <p className="text-muted text-[11.5px] mt-6 flex items-center gap-2"><ShieldCheck size={14} /> Reissuing invalidates the previous token immediately. Screenshots of old passes are rejected at the gate.</p>}
    </>
  );
}

export function PassView() {
  const { registrationId } = useParams();
  const [bundle, setBundle] = useState<PassBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { setBundle(await get<PassBundle>(`/api/passes${qs({ registrationId })}`)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load this pass.'); }
    finally { setLoading(false); }
  }, [registrationId]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="min-h-screen bg-app p-4 sm:p-8">
      <div className="max-w-[420px] mx-auto">
        <Link to="/passes" className="text-xs font-bold text-muted hover:brand-text inline-flex items-center gap-1 mb-5">← All passes</Link>
        {loading && <Skeleton className="h-[520px]" />}
        {error && <ErrorState message={error} onRetry={load} />}
        {bundle && !bundle.token && <div className="card p-4 mb-4 text-xs text-muted"><AlertCircle size={15} className="inline mr-1 text-[var(--warn)]" /> This pass has no active QR token (revoked or registration not confirmed).</div>}
        {bundle && <PassTicket bundle={bundle} standalone onReissue={async () => { await post('/api/passes', { registrationId: bundle.registration.id }); await load(); }} />}
      </div>
    </div>
  );
}

export function AttendanceHistory() {
  const { registrations, loading, error, load } = useStudentData();
  const attended = registrations.filter((r) => r.attendance);
  return (
    <>
      <PageHeader eyebrow="Attendance" title="Your attendance history" description="Every entry below was created by an authorized scanner and verified server-side." />
      {error && <ErrorState message={error} onRetry={load} />}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-6">
        <StatCard icon={<CheckCircle2 size={19} />} label="Checked in" value={attended.length} tone="ok" />
        <StatCard icon={<Ticket size={19} />} label="Active registrations" value={registrations.filter((r) => r.status !== 'cancelled').length} tone="info" />
        <StatCard icon={<History size={19} />} label="Cancelled" value={registrations.filter((r) => r.status === 'cancelled').length} tone="neutral" />
      </div>
      {loading ? <Skeleton className="h-56" /> : attended.length === 0 ? <EmptyState icon={<History size={22} />} title="No check-ins yet" description="When a staff member scans your pass, the verified entry appears here." /> : (
        <Card className="overflow-hidden"><div className="overflow-x-auto scroll-thin"><table className="w-full text-[13px]"><thead className="bg-surface-2 text-muted text-[11px] uppercase font-bold"><tr><th className="text-left p-4">Event</th><th className="text-left p-4">Registration ID</th><th className="text-left p-4">Checked in</th><th className="text-left p-4">Method</th><th className="text-left p-4">Staff</th></tr></thead><tbody className="divide-y divide-[var(--line)]">
          {attended.map((r) => <tr key={r.id} className="hover:bg-surface-2"><td className="p-4 font-bold">{r.event?.name || 'Event'}<p className="text-[11px] text-muted font-normal mt-0.5">{r.event ? fmtDate(r.event.starts_at) : ''}</p></td><td className="p-4 mono text-[11.5px]">{r.reg_code}</td><td className="p-4">{fmtDateTime(r.attendance?.checked_in_at)}</td><td className="p-4 capitalize">{r.attendance?.method || '—'}</td><td className="p-4 text-muted">{r.attendance?.scanner_name || '—'}</td></tr>)}
        </tbody></table></div></Card>
      )}
    </>
  );
}

export function NotificationsPage() {
  const [data, setData] = useState<{ notifications: AppNotification[]; unread: number }>({ notifications: [], unread: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState('all');
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { setData(await get<{ notifications: AppNotification[]; unread: number }>('/api/notifications')); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load notifications.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const markAll = async () => { await put('/api/notifications', { all: true }); await load(); };
  const markOne = async (id: string) => { await put('/api/notifications', { id }); await load(); };
  const list = data.notifications.filter((n) => tab === 'unread' ? !n.is_read : true);
  return (
    <>
      <PageHeader eyebrow="Inbox" title="Notifications" description={`${data.unread} unread · confirmations, waitlist updates, event changes and attendance receipts.`} actions={<Button variant="secondary" size="sm" onClick={markAll}>Mark all read</Button>} />
      <div className="mb-5"><Tabs tabs={[{ id: 'all', label: 'All' }, { id: 'unread', label: `Unread (${data.unread})` }]} active={tab} onChange={setTab} /></div>
      {error && <ErrorState message={error} onRetry={load} />}
      {loading ? <Skeleton className="h-56" /> : list.length === 0 ? <EmptyState icon={<Bell size={22} />} title="Nothing here" description="You are all caught up." /> : (
        <Card className="divide-y divide-[var(--line)] overflow-hidden">{list.map((n) => (
          <div key={n.id} className={cn('flex gap-3 p-4 sm:p-5', !n.is_read && 'bg-[color-mix(in_srgb,var(--brand)_5%,transparent)]')}>
            <span className={cn('w-2 h-2 rounded-full mt-2 shrink-0', n.is_read ? 'bg-line' : 'bg-[var(--brand)]')} />
            <div className="flex-1 min-w-0"><div className="flex items-start justify-between gap-3"><p className="font-bold text-sm">{n.title}</p><span className="text-[10.5px] text-muted whitespace-nowrap">{relative(n.created_at)}</span></div><p className="text-[13px] text-muted mt-1 leading-relaxed">{n.body}</p><p className="text-[10.5px] text-muted mt-2 font-bold uppercase tracking-wide">{n.type.replace(/_/g, ' ')}</p></div>
            {!n.is_read && <button onClick={() => markOne(n.id)} className="btn btn-ghost btn-sm self-start text-[11px]">Mark read</button>}
          </div>
        ))}</Card>
      )}
    </>
  );
}

export function ProfileSettings() {
  const { profile, me, refresh } = useAuth();
  const toast = useToast();
  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [organization, setOrganization] = useState(profile?.organization || '');
  const [role, setRole] = useState<'student' | 'organizer'>('student');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setFullName(profile?.full_name || ''); setOrganization(profile?.organization || ''); }, [profile]);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setError('');
    if (fullName.trim().length < 2) { setError('Enter your full name.'); return; }
    setBusy(true);
    try { await post('/api/me', { full_name: fullName.trim(), organization: organization.trim() || null, requested_role: role }); await refresh(); toast.push('Profile saved. Organizer requests require admin approval.', 'success'); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not save profile.'); }
    finally { setBusy(false); }
  };
  return (
    <>
      <PageHeader eyebrow="Account" title="Profile settings" description="Your role is stored in a trusted database record and cannot be changed from this form." />
      <div className="grid lg:grid-cols-3 gap-6">
        <Card className="p-6 lg:col-span-2">
          <form onSubmit={save} noValidate className="space-y-4">
            <Field label="Full name"><Input value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
            <Field label="Email"><Input value={profile?.email || ''} disabled className="opacity-65" /></Field>
            <Field label="Role (assigned by administrator)"><Input value={profile?.role || ''} disabled className="opacity-65 capitalize" /></Field>
            <Field label="College / organization"><Input value={organization} onChange={(e) => setOrganization(e.target.value)} placeholder="Northbridge University" /></Field>
            {profile?.role === 'student' && <Field label="Request organizer access" hint="Submitting creates a pending approval request reviewed by an administrator."><Select value={role} onChange={(e) => setRole(e.target.value as 'student' | 'organizer')}><option value="student">No — keep student access</option><option value="organizer">Yes — request organizer access</option></Select></Field>}
            {error && <p className="field-error">{error}</p>}
            <Button type="submit" loading={busy}>Save changes</Button>
          </form>
        </Card>
        <div className="space-y-5">
          <Card className="p-5"><h3 className="font-extrabold text-sm flex items-center gap-2"><UserRound size={16} className="brand-text" /> Account status</h3>
            <div className="mt-4 space-y-2.5 text-[12px]">
              <div className="flex justify-between"><span className="text-muted">Email verified</span><Badge tone={me?.user.emailVerified ? 'ok' : 'warn'}>{me?.user.emailVerified ? 'Yes' : 'Pending'}</Badge></div>
              <div className="flex justify-between"><span className="text-muted">Organizer request</span><Badge tone={me?.organizerRequest?.status === 'approved' ? 'ok' : me?.organizerRequest?.status === 'pending' ? 'warn' : 'neutral'}>{me?.organizerRequest?.status || 'None'}</Badge></div>
              <div className="flex justify-between"><span className="text-muted">Account status</span><Badge tone="ok">{profile?.status || '—'}</Badge></div>
            </div>
          </Card>
          <Card className="p-5 text-[11.5px] text-muted leading-relaxed"><p className="font-extrabold text-ink text-sm mb-2 flex items-center gap-2"><ShieldCheck size={15} className="brand-text" /> Security</p>Private data is scoped to your account with row level security. QR tokens are never included in notifications, exports or public queries.</Card>
        </div>
      </div>
    </>
  );
}
