import { useCallback, useEffect, useState } from 'react';
import {
  Shield, CheckCircle2, XCircle, Clock3, Users, CalendarDays, Ticket, UserCheck,
  RefreshCw, AlertTriangle, Database, KeyRound, Mail, Server,
} from 'lucide-react';
import { get, post } from '../lib/api';
import type { SystemConfig } from '../lib/types';
import { fmtDateTime } from '../lib/utils';
import { useToast, Button, Badge, Card, EmptyState, ErrorState, PageHeader, Skeleton, StatCard } from '../components/ui';

interface OrganizerRequest {
  id: string; user_id: string; email: string; full_name: string;
  organization: string | null; status: string; created_at: string;
  reviewed_at: string | null; reviewed_by: string | null;
}
interface AdminData {
  requests: OrganizerRequest[];
  totals: {
    profiles: number; events: number; registrations: number;
    attendance: number; passes: number; pendingOrganizers: number;
  };
}

export default function AdminPanel() {
  const [data, setData] = useState<AdminData | null>(null);
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [health, setHealth] = useState<{ status: string; database: string; databaseError: string | null; missingConfiguration: string[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const toast = useToast();

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [d, c, h] = await Promise.all([
        get<AdminData>('/api/admin'),
        get<SystemConfig>('/api/config'),
        get<{ status: string; database: string; databaseError: string | null; missingConfiguration: string[] }>('/api/health'),
      ]);
      setData(d); setConfig(c); setHealth(h);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not load the admin console.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const review = async (id: string, action: 'approve' | 'reject') => {
    setBusy(id);
    try { await post('/api/admin', { requestId: id, action }); toast.push(`Request ${action}d. Role updated in the trusted profile record.`, 'success'); await load(); }
    catch (err) { toast.push(err instanceof Error ? err.message : 'Could not review request.', 'error'); }
    finally { setBusy(''); }
  };

  const pending = data?.requests.filter((r) => r.status === 'pending') || [];
  const reviewed = data?.requests.filter((r) => r.status !== 'pending') || [];
  const t = data?.totals;

  return (
    <>
      <PageHeader eyebrow="Administration" title="Admin console" description="Approve organizer access, inspect real database counts and review deployment configuration." actions={<Button variant="secondary" size="sm" onClick={load}><RefreshCw size={14} /> Refresh</Button>} />
      {error && <ErrorState message={error} onRetry={load} />}
      {loading ? <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[118px]" />)}</div> : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon={<Users size={19} />} label="Profiles" value={t?.profiles ?? 0} sub={`${t?.pendingOrganizers ?? 0} awaiting approval`} tone="info" />
          <StatCard icon={<CalendarDays size={19} />} label="Events" value={t?.events ?? 0} tone="info" />
          <StatCard icon={<Ticket size={19} />} label="Registrations" value={t?.registrations ?? 0} sub={`${t?.passes ?? 0} QR pass rows`} tone="ok" />
          <StatCard icon={<UserCheck size={19} />} label="Attendance" value={t?.attendance ?? 0} sub="Verified check-ins" tone="ok" />
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-6 mt-7">
        <div className="lg:col-span-2 space-y-6">
          <Card className="p-5">
            <div className="flex items-center justify-between mb-4"><h2 className="font-extrabold text-base flex items-center gap-2"><Clock3 size={17} className="brand-text" /> Pending organizer requests</h2><Badge tone={pending.length ? 'warn' : 'neutral'}>{pending.length} pending</Badge></div>
            {loading ? <Skeleton className="h-32" /> : pending.length === 0 ? <EmptyState icon={<CheckCircle2 size={22} />} title="No pending requests" description="Organizer signup requests will appear here for approval." /> : (
              <div className="space-y-3">{pending.map((r) => (
                <div key={r.id} className="p-4 rounded-xl bg-surface-2 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1 min-w-0"><p className="font-bold text-sm">{r.full_name}</p><p className="text-[11.5px] text-muted">{r.email}</p><p className="text-[11px] text-muted mt-0.5">{r.organization || 'No organization'} · requested {fmtDateTime(r.created_at)}</p></div>
                  <div className="flex gap-2 shrink-0"><Button variant="secondary" size="sm" loading={busy === r.id} onClick={() => review(r.id, 'reject')}><XCircle size={14} /> Reject</Button><Button size="sm" loading={busy === r.id} onClick={() => review(r.id, 'approve')}><CheckCircle2 size={14} /> Approve</Button></div>
                </div>
              ))}</div>
            )}
            <p className="text-[11px] text-muted mt-4 leading-relaxed">Approval updates the <code className="mono">profiles.role</code> column — the only trusted role record. The browser can never elevate its own role.</p>
          </Card>

          {reviewed.length > 0 && <Card className="p-5"><h2 className="font-extrabold text-base mb-4">Review history</h2><div className="space-y-2">{reviewed.map((r) => (
            <div key={r.id} className="flex items-center gap-3 p-3 rounded-xl bg-surface-2"><div className="flex-1 min-w-0"><p className="text-[12.5px] font-bold truncate">{r.full_name}</p><p className="text-[11px] text-muted truncate">{r.email}</p></div><Badge tone={r.status === 'approved' ? 'ok' : 'danger'}>{r.status}</Badge><span className="text-[10.5px] text-muted">{r.reviewed_at ? fmtDateTime(r.reviewed_at) : ''}</span></div>
          ))}</div></Card>}

          <Card className="p-5">
            <h2 className="font-extrabold text-base flex items-center gap-2"><Shield size={17} className="brand-text" /> Acceptance test checklist</h2>
            <p className="text-muted text-[12px] mt-1.5 leading-relaxed">Run these against the real backend using the provisioned demo accounts. Each step reads or writes persistent database rows.</p>
            <ol className="mt-4 space-y-2.5 text-[12px] text-muted list-decimal list-inside leading-relaxed">
              <li>Sign in as organizer, publish an event with capacity 100 and check-in enabled.</li>
              <li>Register eligible student accounts; each confirmed registration gets a unique <span className="mono">EVT-YYYY-XXXXXX</span> ID and a hashed QR pass.</li>
              <li>Verify the 101st registration is denied or waitlisted, and that capacity never exceeds 100.</li>
              <li>Scan a valid pass as assigned staff: one attendance row is created; rescanning returns DUPLICATE ENTRY with the original timestamp.</li>
              <li>Reissue a pass, then present the old token: ENTRY REJECTED (revoked). Present a pass for another event: WRONG EVENT.</li>
              <li>Check organizer analytics, student attendance history, and export participant + attendance CSV/PDF reports.</li>
            </ol>
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="p-5">
            <h3 className="font-extrabold text-sm flex items-center gap-2"><Server size={16} className="brand-text" /> Deployment configuration</h3>
            <p className="text-muted text-[11px] mt-1">Reported by server endpoints, never guessed in the browser.</p>
            {!config || !health ? <Skeleton className="h-40 mt-4" /> : (
              <div className="mt-4 space-y-2.5">
                {[
                  { icon: Database, label: 'Database', ok: health.status === 'ok', value: health.database },
                  { icon: KeyRound, label: 'Service-role key', ok: config.credentials.serviceRoleKey, value: config.credentials.serviceRoleKey ? 'Present (server-only)' : 'MISSING' },
                  { icon: KeyRound, label: 'Dedicated QR secret', ok: config.credentials.dedicatedQrSecret, value: config.credentials.dedicatedQrSecret ? 'Present' : 'Derived fallback in use' },
                  { icon: Shield, label: 'Google OAuth', ok: config.credentials.googleClientId && config.credentials.googleAuthProxy, value: config.credentials.googleClientId ? 'Configured' : 'Not configured' },
                  { icon: Mail, label: 'Outbound SMTP', ok: config.credentials.smtpEmailDelivery, value: config.credentials.smtpEmailDelivery ? 'Configured' : 'Supabase Auth defaults' },
                  { icon: Ticket, label: 'Storage bucket', ok: true, value: config.credentials.storageBucket },
                ].map((r) => (
                  <div key={r.label} className="flex items-center gap-2.5 text-[11.5px]"><r.icon size={14} className="text-muted shrink-0" /><span className="flex-1 text-muted">{r.label}</span><Badge tone={r.ok ? 'ok' : 'warn'}>{r.value}</Badge></div>
                ))}
                <p className="text-[10.5px] text-muted pt-2">Version {config.version} · server time {fmtDateTime(config.serverTime)}</p>
              </div>
            )}
          </Card>
          {health && health.missingConfiguration.length > 0 && <Card className="p-5 border-[color-mix(in_srgb,var(--warn)_40%,var(--line))]"><h3 className="font-extrabold text-sm flex items-center gap-2 text-[var(--warn)]"><AlertTriangle size={16} /> Missing configuration</h3><ul className="mt-3 space-y-2 text-[11.5px] text-muted list-disc list-inside leading-relaxed">{health.missingConfiguration.map((m) => <li key={m}>{m}</li>)}</ul></Card>}
          <Card className="p-5 text-[11.5px] text-muted leading-relaxed"><p className="font-extrabold text-ink text-sm mb-2 flex items-center gap-2"><Shield size={15} className="brand-text" /> Security posture</p>Service-role credentials are only used inside Vercel serverless functions. Browser code receives only the public anon key. RLS policies scope private rows; all mutations re-verify JWT, role and event assignment server-side.</Card>
        </div>
      </div>
    </>
  );
}
