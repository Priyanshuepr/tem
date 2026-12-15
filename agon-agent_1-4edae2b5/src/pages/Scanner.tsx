import { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  ScanLine, Camera, CameraOff, Keyboard, CheckCircle2, XCircle, AlertTriangle,
  RefreshCw, Users, UserCheck, Clock3, ShieldCheck, Scan, Loader2, Smartphone,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { get, post, qs } from '../lib/api';
import type { EventItem, ScanResult, ScanLog } from '../lib/types';
import { fmtDateTime, fmtTime, cn } from '../lib/utils';
import { Button, Badge, Card, ErrorState, PageHeader, Skeleton, StatCard, Input, Field, Select, Tabs, Textarea } from '../components/ui';
import { useManagedEvents } from './organizer/shared';

interface ScannerData {
  event: EventItem;
  logs: ScanLog[];
  metrics: { confirmed: number; checkedIn: number; capacity: number };
}

const OUTCOME_STYLE: Record<string, { bg: string; icon: typeof CheckCircle2; label: string }> = {
  'ENTRY APPROVED': { bg: 'ok', icon: CheckCircle2, label: 'Entry approved' },
  'DUPLICATE ENTRY': { bg: 'warn', icon: AlertTriangle, label: 'Duplicate entry' },
  'ENTRY REJECTED': { bg: 'danger', icon: XCircle, label: 'Entry rejected' },
  'CHECK-IN UNAVAILABLE': { bg: 'warn', icon: Clock3, label: 'Check-in unavailable' },
  'OPERATIONAL ERROR': { bg: 'danger', icon: AlertTriangle, label: 'Operational error' },
  FORBIDDEN: { bg: 'danger', icon: ShieldCheck, label: 'Not authorized' },
};

export default function ScannerPage() {
  const { events, loading: eventsLoading, error: eventsError, load: loadEvents } = useManagedEvents();
  const [eventId, setEventId] = useState('');
  const [data, setData] = useState<ScannerData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [tab, setTab] = useState('camera');
  const [tokenInput, setTokenInput] = useState('');
  const [regCode, setRegCode] = useState('');
  const [reason, setReason] = useState('');
  const [deviceLabel, setDeviceLabel] = useState(() => `gate-${Math.random().toString(36).slice(2, 7)}`);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [history, setHistory] = useState<ScanResult[]>([]);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const busyRef = useRef(false);
  const lastTokenRef = useRef<{ token: string; at: number } | null>(null);
  const cameraOnRef = useRef(false);
  const submitRef = useRef<(token: string) => void>(() => {});

  useEffect(() => { if (!eventId && events.length) setEventId(events[0].id); }, [events, eventId]);
  const load = useCallback(async () => {
    if (!eventId) { setData(null); return; }
    setLoading(true); setError(null);
    try { setData(await get<ScannerData>(`/api/scan${qs({ eventId })}`)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load scanner data.'); }
    finally { setLoading(false); }
  }, [eventId]);
  useEffect(() => { load(); }, [load]);

  const submitScan = useCallback(async (payload: { token?: string; regCode?: string; reason?: string }) => {
    if (!eventId) { setResult({ outcome: 'OPERATIONAL ERROR', code: 'NO_EVENT', message: 'Select an event before scanning.' }); return; }
    if (busyRef.current) return;
    busyRef.current = true;
    setVerifying(true); setResult(null);
    const scanner = scannerRef.current;
    if (scanner && cameraOnRef.current) { try { await scanner.pause(); } catch { /* already paused */ } }
    try {
      const r = await post<ScanResult>('/api/scan', { eventId, deviceLabel, ...payload });
      setResult(r);
      setHistory((h) => [r, ...h].slice(0, 8));
      await load(); await loadEvents();
    } catch (err) {
      const failure: ScanResult = {
        outcome: 'OPERATIONAL ERROR', code: 'OPERATIONAL_ERROR',
        message: err instanceof Error ? err.message : 'Network or database failure. No attendance was recorded.',
      };
      setResult(failure); setHistory((h) => [failure, ...h].slice(0, 8));
    } finally {
      setVerifying(false);
      if (scannerRef.current && cameraOnRef.current) { try { await scannerRef.current.resume(); } catch { /* camera may have stopped */ } }
      busyRef.current = false;
    }
  }, [eventId, deviceLabel, load, loadEvents]);

  // Guard against repeated reads of the same QR frame.
  const onDecode = useCallback((token: string) => {
    const last = lastTokenRef.current;
    if (last?.token === token && Date.now() - last.at < 5000) return;
    lastTokenRef.current = { token, at: Date.now() };
    submitScan({ token });
  }, [submitScan]);
  useEffect(() => { submitRef.current = onDecode; }, [onDecode]);

  useEffect(() => { cameraOnRef.current = cameraOn; }, [cameraOn]);

  useEffect(() => {
    if (!cameraOn || !eventId) return;
    let disposed = false;
    setCameraError(null);
    const node = document.getElementById('qr-reader');
    if (!node) return;
    let scanner: Html5Qrcode;
    try {
      scanner = new Html5Qrcode('qr-reader', { formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE], verbose: false });
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Could not initialise the camera scanner.');
      setCameraOn(false); return;
    }
    scannerRef.current = scanner;
    scanner.start(
      { facingMode: 'environment' },
      {
        fps: 10,
        qrbox: (w: number, h: number) => {
          const size = Math.max(180, Math.min(280, Math.floor(Math.min(w, h) * 0.72)));
          return { width: size, height: size };
        },
      },
      (text: string) => { if (!disposed) submitRef.current(text); },
      () => { /* per-frame decode errors are expected and ignored */ },
    ).then(() => { if (disposed) scanner.stop().catch(() => {}); })
      .catch((err: unknown) => {
        if (disposed) return;
        const msg = err instanceof Error ? err.message : String(err);
        setCameraError(/permission|not allowed|denied/i.test(msg)
          ? 'Camera permission was denied. Allow camera access in your browser, or use manual entry below.'
          : `Camera unavailable: ${msg}. You can still use manual token or registration ID lookup.`);
        setCameraOn(false);
      });
    return () => {
      disposed = true;
      const s = scannerRef.current;
      scannerRef.current = null;
      if (s) {
        s.stop().then(() => s.clear()).catch(() => { try { s.clear(); } catch { /* noop */ } });
      }
    };
  }, [cameraOn, eventId]);

  const style = result ? OUTCOME_STYLE[result.outcome] || OUTCOME_STYLE['ENTRY REJECTED'] : null;
  const Icon = style?.icon || ScanLine;

  return (
    <>
      <PageHeader eyebrow="Gate operations" title="QR entry scanner" description="Every pass is validated server-side: token hash, revocation, event match, window, prior attendance and scanner authorization." actions={<Button variant="secondary" size="sm" onClick={() => { load(); loadEvents(); }}><RefreshCw size={14} /> Refresh</Button>} />
      <Card className="p-4 mb-6 grid sm:grid-cols-2 gap-3">
        <Field label="Scanning for event"><Select value={eventId} onChange={(e) => { setEventId(e.target.value); setResult(null); setCameraOn(false); }}><option value="">Select an event…</option>{events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</Select></Field>
        <Field label="Device / gate identity" hint="Recorded with every check-in."><Input value={deviceLabel} onChange={(e) => setDeviceLabel(e.target.value.slice(0, 60))} placeholder="north-gate-01" /></Field>
      </Card>
      {(eventsError || error) && <ErrorState message={error || eventsError || ''} onRetry={() => { loadEvents(); load(); }} />}
      {data && <div className="grid grid-cols-3 gap-4 mb-6">
        <StatCard icon={<Users size={19} />} label="Confirmed" value={data.metrics.confirmed} tone="info" />
        <StatCard icon={<UserCheck size={19} />} label="Checked in" value={data.metrics.checkedIn} tone="ok" />
        <StatCard icon={<Clock3 size={19} />} label="Capacity" value={data.metrics.capacity} sub={`${data.metrics.capacity - data.metrics.checkedIn} not yet entered`} tone="warn" />
      </div>}

      <div className="grid lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 space-y-5">
          <Card className="overflow-hidden">
            <div className="p-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
              <Tabs tabs={[{ id: 'camera', label: 'Camera' }, { id: 'token', label: 'Paste QR token' }, { id: 'manual', label: 'Registration ID' }]} active={tab} onChange={(t) => { setTab(t); if (t !== 'camera') setCameraOn(false); }} />
              {tab === 'camera' && <Button variant={cameraOn ? 'danger' : 'primary'} size="sm" onClick={() => { setCameraOn((c) => !c); setResult(null); }}>{cameraOn ? <><CameraOff size={15} /> Stop camera</> : <><Camera size={15} /> Start camera</>}</Button>}
            </div>

            {tab === 'camera' && <div className="p-5">
              <div className="relative mx-auto w-full max-w-[420px] aspect-square rounded-2xl overflow-hidden bg-[#070d1a] flex items-center justify-center">
                <div id="qr-reader" className="w-full h-full [&>video]:object-cover" />
                {!cameraOn && <div className="absolute inset-0 flex flex-col items-center justify-center text-white/55 text-center p-6 pointer-events-none">
                  <Scan size={38} className="mb-3 opacity-70" /><p className="text-sm font-bold text-white/80">Camera is off</p><p className="text-xs mt-1.5 leading-relaxed">Start the camera to scan QR passes. On mobile the rear camera is used.</p>
                </div>}
                {cameraOn && !cameraError && <div className="absolute inset-0 pointer-events-none flex items-center justify-center"><div className="w-[62%] h-[62%] border-2 border-white/70 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.12)]" /></div>}
                {verifying && <div className="absolute inset-0 bg-black/60 flex items-center justify-center"><div className="flex flex-col items-center gap-2 text-white text-xs font-bold"><Loader2 size={26} className="spin" /> Verifying with server…</div></div>}
              </div>
              {cameraError && <div className="mt-4 p-3 rounded-xl bg-[color-mix(in_srgb,var(--warn)_10%,transparent)] text-[12px] text-[var(--warn)] flex gap-2.5"><AlertTriangle size={16} className="shrink-0 mt-0.5" />{cameraError}</div>}
              <p className="text-muted text-[11px] mt-4 text-center flex items-center justify-center gap-1.5"><Smartphone size={13} /> Camera requires HTTPS and browser permission. The stream is released when you stop or leave this page.</p>
            </div>}

            {tab === 'token' && <div className="p-5 space-y-4">
              <p className="text-muted text-[12.5px] leading-relaxed">Paste a raw QR token (useful for testing revocation, wrong-event and duplicate outcomes without a camera). The server hashes and verifies it exactly as a camera scan would.</p>
              <Field label="QR token"><Textarea value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} rows={3} placeholder="EVTQ1.…" className="mono text-[11px]" /></Field>
              <Button onClick={() => submitScan({ token: tokenInput.trim() })} disabled={!tokenInput.trim() || verifying} loading={verifying}><Scan size={15} /> Verify token</Button>
            </div>}

            {tab === 'manual' && <div className="p-5 space-y-4">
              <p className="text-muted text-[12.5px] leading-relaxed">Manual check-in by human-readable registration ID. This is an auditable override: a reason, staff identity and timestamp are recorded.</p>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Registration ID"><Input value={regCode} onChange={(e) => setRegCode(e.target.value.toUpperCase())} placeholder="EVT-2026-A8F92K" className="mono" /></Field>
                <Field label="Reason (required)"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Pass unreadable, ID verified" /></Field>
              </div>
              <Button onClick={() => submitScan({ regCode: regCode.trim(), reason: reason.trim() })} disabled={!regCode.trim() || reason.trim().length < 5 || verifying} loading={verifying}><Keyboard size={15} /> Verify & check in</Button>
            </div>}
          </Card>

          <AnimatePresence mode="wait">
            {result && style && (
              <motion.div key={result.code + (result.timestamp || '')} initial={{ opacity: 0, y: 12, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }}
                className={cn('card p-6 border-2', style.bg === 'ok' ? '!border-[var(--ok)] bg-[color-mix(in_srgb,var(--ok)_7%,var(--surface))]' : style.bg === 'warn' ? '!border-[var(--warn)] bg-[color-mix(in_srgb,var(--warn)_7%,var(--surface))]' : '!border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_7%,var(--surface))]')}>
                <div className="flex items-start gap-4">
                  <div className={cn('w-12 h-12 rounded-2xl flex items-center justify-center shrink-0', style.bg === 'ok' ? 'badge-ok' : style.bg === 'warn' ? 'badge-warn' : 'badge-danger')}><Icon size={26} /></div>
                  <div className="flex-1 min-w-0">
                    <p className={cn('text-[19px] font-extrabold tracking-tight', style.bg === 'ok' ? 'text-[var(--ok)]' : style.bg === 'warn' ? 'text-[var(--warn)]' : 'text-[var(--danger)]')}>{result.outcome}</p>
                    <p className="text-[13px] font-semibold mt-1.5 leading-relaxed">{result.message}</p>
                    <div className="grid sm:grid-cols-2 gap-x-6 gap-y-2 mt-4 text-[12px]">
                      {result.participant && <p><span className="text-muted">Participant: </span><strong>{result.participant}</strong></p>}
                      {result.registrationCode && <p><span className="text-muted">Registration: </span><strong className="mono">{result.registrationCode}</strong></p>}
                      {result.eventName && <p><span className="text-muted">Event: </span><strong>{result.eventName}</strong></p>}
                      {result.timestamp && <p><span className="text-muted">Timestamp: </span><strong>{fmtDateTime(result.timestamp)}</strong></p>}
                      {result.originalTimestamp && <p><span className="text-muted">Original entry: </span><strong>{fmtDateTime(result.originalTimestamp)}</strong></p>}
                      {result.originalScanner && <p><span className="text-muted">Original scanner: </span><strong>{result.originalScanner}</strong></p>}
                      {result.scanner && <p><span className="text-muted">Staff: </span><strong>{result.scanner}</strong></p>}
                    </div>
                    <p className="text-[10.5px] text-muted mt-4 flex items-center gap-1.5"><ShieldCheck size={13} /> {result.outcome === 'ENTRY APPROVED' ? 'One attendance record was written by the server.' : 'No attendance record was written.'}</p>
                  </div>
                  <button onClick={() => setResult(null)} className="btn btn-ghost btn-sm p-1.5" aria-label="Dismiss result">✕</button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          {!result && <Card className="p-5 flex items-center gap-3 text-[12px] text-muted"><ShieldCheck size={18} className="brand-text shrink-0" /> No success is displayed until the authenticated server endpoint confirms every check. Concurrent scans at two gates can create only one attendance row.</Card>}
        </div>

        <div className="lg:col-span-2 space-y-5">
          {data?.event && <Card className="p-5"><h3 className="font-extrabold text-sm mb-3">Selected event</h3><p className="font-bold text-[15px]">{data.event.name}</p><p className="text-muted text-[11.5px] mt-1">{fmtDateTime(data.event.starts_at)} · {data.event.venue}</p><div className="mt-4 space-y-2 text-[11.5px]"><div className="flex justify-between"><span className="text-muted">Status</span><Badge tone={data.event.status === 'published' ? 'ok' : 'neutral'}>{data.event.status}</Badge></div><div className="flex justify-between"><span className="text-muted">Check-in</span><Badge tone={data.event.checkin_enabled ? 'ok' : 'danger'}>{data.event.checkin_enabled ? 'Enabled' : 'Disabled'}</Badge></div><div className="flex justify-between"><span className="text-muted">Capacity</span><strong>{data.event.capacity}</strong></div></div></Card>}
          <Card className="p-5"><div className="flex items-center justify-between mb-3"><h3 className="font-extrabold text-sm">Recent scans</h3><Button variant="ghost" size="sm" onClick={load}><RefreshCw size={13} /></Button></div>
            {loading || eventsLoading ? <Skeleton className="h-32" /> : !data || data.logs.length === 0 ? <p className="text-muted text-xs">No scans recorded yet.</p> : <div className="space-y-2 max-h-[320px] overflow-y-auto scroll-thin">{data.logs.slice(0, 15).map((l) => (
              <div key={l.id} className="flex gap-2.5 p-2.5 rounded-xl bg-surface-2">
                <span className={cn('w-1.5 h-1.5 rounded-full mt-1.5 shrink-0', l.outcome === 'ENTRY_APPROVED' ? 'bg-[var(--ok)]' : l.outcome === 'DUPLICATE_ENTRY' ? 'bg-[var(--warn)]' : 'bg-[var(--danger)]')} />
                <div className="flex-1 min-w-0"><p className="text-[11.5px] font-bold">{l.outcome.replace(/_/g, ' ')}</p><p className="text-[10.5px] text-muted truncate">{l.detail}</p><p className="text-[10px] text-muted mt-0.5">{fmtTime(l.created_at)}</p></div>
              </div>
            ))}</div>}
          </Card>
          {history.length > 0 && <Card className="p-5"><h3 className="font-extrabold text-sm mb-3">This session</h3><div className="space-y-1.5">{history.map((h, i) => <div key={i} className="flex items-center gap-2 text-[11.5px]"><Badge tone={h.outcome === 'ENTRY APPROVED' ? 'ok' : h.outcome === 'DUPLICATE ENTRY' ? 'warn' : 'danger'}>{h.outcome}</Badge><span className="text-muted truncate flex-1">{h.registrationCode || h.message}</span></div>)}</div></Card>}
        </div>
      </div>
    </>
  );
}
