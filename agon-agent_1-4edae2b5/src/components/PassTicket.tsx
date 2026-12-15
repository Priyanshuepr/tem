import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import jsPDF from 'jspdf';
import { motion } from 'framer-motion';
import { Maximize2, Download, FileDown, RefreshCw, ShieldCheck, X, QrCode } from 'lucide-react';
import type { PassBundle } from '../lib/types';
import { fmtRange, fmtDateTime, downloadBlob } from '../lib/utils';
import { Button, Badge, Skeleton } from './ui';
import { useToast } from './ui';

export function useQr(token: string | null) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (!token) { setDataUrl(null); return; }
    QRCode.toDataURL(token, { width: 480, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0B152BFF', light: '#FFFFFFFF' } })
      .then((url) => { if (alive) { setDataUrl(url); setError(null); } })
      .catch(() => { if (alive) setError('QR rendering failed.'); });
    return () => { alive = false; };
  }, [token]);
  return { dataUrl, error };
}

function downloadQr(dataUrl: string | null, code: string) {
  if (!dataUrl) return;
  const base64 = dataUrl.split(',')[1];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  downloadBlob(bytes, `EVENTORA-${code}-QR.png`, 'image/png');
}

function downloadTicketPdf(bundle: PassBundle, dataUrl: string | null) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const e = bundle.event;
  doc.setFillColor(14, 28, 54); doc.rect(0, 0, 595, 170, 'F');
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(26);
  doc.text('EVENTORA', 42, 58);
  doc.setFontSize(10); doc.setFont('helvetica', 'normal'); doc.setTextColor(175, 190, 225);
  doc.text('OFFICIAL ENTRY PASS  ·  VERIFIED REGISTRATION', 42, 80);
  doc.setFontSize(20); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold');
  doc.text((e?.name || 'Event').slice(0, 42), 42, 120);
  doc.setFontSize(10); doc.setFont('helvetica', 'normal');
  doc.text(e ? fmtRange(e.starts_at, e.ends_at) : '', 42, 145);
  if (dataUrl) doc.addImage(dataUrl, 'PNG', 42, 205, 190, 190);
  doc.setTextColor(25, 35, 60); doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
  doc.text(bundle.registration.reg_code, 265, 215);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(90, 105, 130);
  const lines = [
    `PARTICIPANT    ${bundle.registration.student_name}`,
    `VENUE          ${(e?.venue || '—').slice(0, 40)}`,
    `ORGANIZER      ${(e?.organization || 'EVENTORA').slice(0, 40)}`,
    `ISSUED         ${fmtDateTime(bundle.pass?.created_at || bundle.registration.created_at)}`,
    `STATUS         ${bundle.registration.status.toUpperCase()}`,
    `PASS VERSION   v${bundle.pass?.version || 1}`,
  ];
  lines.forEach((l, i) => doc.text(l, 265, 245 + i * 22));
  doc.setDrawColor(220, 226, 238); doc.line(42, 420, 553, 420);
  doc.setFontSize(8.5); doc.setTextColor(130, 140, 160);
  doc.text('Present this QR at the gate. It is bound to one registration and verified server-side on every scan.', 42, 442, { maxWidth: 510 });
  doc.text('Screenshots of revoked, cancelled or already-used passes are rejected automatically.', 42, 458, { maxWidth: 510 });
  doc.save(`EVENTORA-${bundle.registration.reg_code}.pdf`);
}

export default function PassTicket({ bundle, onReissue, standalone = false }: { bundle: PassBundle; onReissue?: () => Promise<void>; standalone?: boolean }) {
  const { dataUrl, error } = useQr(bundle.token);
  const [fullscreen, setFullscreen] = useState(false);
  const [reissuing, setReissuing] = useState(false);
  const toast = useToast();
  const e = bundle.event;
  const code = bundle.registration.reg_code;

  const reissue = async () => {
    if (!onReissue) return;
    setReissuing(true);
    try { await onReissue(); toast.push('A new QR pass was issued. The old one is invalid.', 'success'); }
    finally { setReissuing(false); }
  };

  const ticket = (
    <div className="card overflow-hidden max-w-[420px] w-full">
      <div className="navy-panel px-6 pt-6 pb-5 text-white">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-extrabold tracking-tight text-[17px]"><span className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center"><QrCode size={16} /></span> EVENTORA</div>
          <Badge tone="ok">Confirmed</Badge>
        </div>
        <h2 className="text-xl font-extrabold mt-5 leading-tight">{e?.name || 'Event pass'}</h2>
        <p className="text-white/65 text-xs mt-1.5">{e ? fmtRange(e.starts_at, e.ends_at) : 'Schedule unavailable'}</p>
        <p className="text-white/65 text-xs mt-0.5">{e?.venue || '—'} · {e?.organization || 'EVENTORA'}</p>
      </div>
      <div className="relative h-4 bg-surface dash border-none" style={{ marginTop: -1 }} />
      <div className="px-6 py-5 flex flex-col items-center">
        <div className="bg-white p-3 rounded-2xl border border-line shadow-sm">
          {dataUrl ? <img src={dataUrl} alt="Your secure entry QR code" className="w-[190px] h-[190px] block" /> : error ? <p className="text-danger text-xs p-8">{error}</p> : <Skeleton className="w-[190px] h-[190px]" />}
        </div>
        <p className="mono text-[13px] font-bold mt-4 tracking-wide">{code}</p>
        <p className="text-muted text-[11px] mt-1">Pass v{bundle.pass?.version || 1} · one-time entry</p>
        <div className="w-full mt-5 pt-4 border-t border-line grid grid-cols-2 gap-3 text-left">
          <div><p className="text-muted text-[10px] font-bold uppercase tracking-wide">Participant</p><p className="text-[13px] font-bold mt-0.5 truncate">{bundle.registration.student_name}</p></div>
          <div><p className="text-muted text-[10px] font-bold uppercase tracking-wide">Seat</p><p className="text-[13px] font-bold mt-0.5">#{bundle.registration.seat_no ?? '—'}</p></div>
        </div>
        <div className="flex items-center gap-1.5 text-[10.5px] text-muted mt-4"><ShieldCheck size={13} className="text-[var(--ok)]" /> Server-verified token · hashed at rest</div>
      </div>
      <div className="px-6 pb-6 flex flex-wrap gap-2 no-print">
        <Button variant="secondary" size="sm" onClick={() => setFullscreen(true)} disabled={!dataUrl}><Maximize2 size={14} /> Full screen</Button>
        <Button variant="secondary" size="sm" onClick={() => downloadQr(dataUrl, code)} disabled={!dataUrl}><Download size={14} /> QR</Button>
        <Button variant="secondary" size="sm" onClick={() => downloadTicketPdf(bundle, dataUrl)} disabled={!dataUrl}><FileDown size={14} /> PDF</Button>
        {onReissue && <Button variant="ghost" size="sm" onClick={reissue} loading={reissuing}><RefreshCw size={14} /> Reissue</Button>}
      </div>
    </div>
  );

  return (
    <div className={standalone ? '' : ''}>
      {ticket}
      {fullscreen && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 z-[90] bg-[#050b18] flex flex-col items-center justify-center p-5 no-print" role="dialog" aria-modal="true">
          <button onClick={() => setFullscreen(false)} className="absolute top-5 right-5 text-white/70 hover:text-white btn btn-ghost" aria-label="Close full screen"><X size={22} /></button>
          <p className="text-white/60 text-xs font-bold uppercase tracking-[.2em] mb-4">EVENTORA · Entry pass</p>
          <div className="bg-white p-4 rounded-3xl">
            {dataUrl && <img src={dataUrl} alt="Full screen entry QR code" className="w-[min(72vw,360px)] h-[min(72vw,360px)]" />}
          </div>
          <p className="text-white font-extrabold text-lg mt-5 text-center">{e?.name}</p>
          <p className="text-white/60 text-sm mt-1 mono">{code}</p>
          <p className="text-white/50 text-xs mt-3">{bundle.registration.student_name} · {e?.venue}</p>
          <p className="text-white/40 text-[11px] mt-6 text-center max-w-sm">Keep this screen open at the gate. A screenshot cannot bypass one-time, server-verified entry.</p>
        </motion.div>
      )}
    </div>
  );
}
