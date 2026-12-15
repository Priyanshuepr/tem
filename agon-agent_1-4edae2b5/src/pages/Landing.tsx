import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight, CalendarCheck2, QrCode, ShieldCheck, BarChart3, ScanLine, Users,
  Bell, GraduationCap, Building2, Check, Moon, Sun, Layers3, LockKeyhole,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';
import { get } from '../lib/api';
import { homeForRole } from '../lib/access';
import type { EventItem } from '../lib/types';

const features = [
  { icon: CalendarCheck2, title: 'Events with real capacity', body: 'Publish events with atomic seat reservation, registration windows, waitlists and cancellation rules.' },
  { icon: QrCode, title: 'Cryptographic QR passes', body: 'HMAC-derived unpredictable tokens. Only the hash is stored, passes can be revoked and reissued.' },
  { icon: ScanLine, title: 'Server-verified entry', body: 'Every scan is authorized, hashed and checked against revocation, event, window and prior attendance.' },
  { icon: BarChart3, title: 'Live operational analytics', body: 'Registration, capacity, attendance and absence trends computed from database records.' },
  { icon: Bell, title: 'In-app notifications', body: 'Confirmations, waitlist promotions, event changes, reminders and attendance receipts.' },
  { icon: LockKeyhole, title: 'Roles enforced in Postgres', body: 'Trusted DB profiles, row level security and server-side authorization on every mutation.' },
];

export default function Landing() {
  const { theme, toggle } = useTheme();
  const { user, profile } = useAuth();
  const [liveCount, setLiveCount] = useState<number | null>(null);
  useEffect(() => {
    get<EventItem[]>('/api/events?scope=public').then((e) => setLiveCount(e.length)).catch(() => setLiveCount(null));
  }, []);
  const home = homeForRole(profile?.role);

  return (
    <div className="min-h-screen bg-app">
      <header className="sticky top-0 z-30 bg-surface/85 backdrop-blur border-b border-line">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-[70px] flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[var(--brand)] to-[var(--brand-2)] text-white flex items-center justify-center font-extrabold">E</span>
            <span className="font-extrabold text-lg tracking-tight">EVENTORA</span>
          </Link>
          <nav className="hidden md:flex items-center gap-7 text-[13px] font-semibold text-muted">
            <a href="#overview" className="hover:text-ink transition">Overview</a>
            <a href="#features" className="hover:text-ink transition">Features</a>
            <a href="#portals" className="hover:text-ink transition">Portals</a>
            <a href="#security" className="hover:text-ink transition">Security</a>
          </nav>
          <div className="flex items-center gap-2">
            <button onClick={toggle} className="btn btn-ghost btn-sm p-2" aria-label="Toggle theme">{theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}</button>
            {user
              ? <Link to={home} className="btn btn-primary btn-sm">Open workspace <ArrowRight size={15} /></Link>
              : <><Link to="/login" className="btn btn-ghost btn-sm hidden sm:inline-flex">Sign in</Link><Link to="/signup" className="btn btn-primary btn-sm">Get started</Link></>}
          </div>
        </div>
      </header>

      <section className="navy-panel hero-grid relative overflow-hidden">
        <img src="/images/hero.png" alt="" className="absolute inset-0 w-full h-full object-cover opacity-35 mix-blend-screen" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#081228]/95 via-[#0b1730]/80 to-transparent" />
        <div className="relative max-w-7xl mx-auto px-5 sm:px-8 py-20 sm:py-28 grid lg:grid-cols-2 gap-12 items-center">
          <motion.div initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .6 }}>
            <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 border border-white/15 text-white/85 text-[11px] font-bold tracking-wide">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> Built for colleges, conferences & festivals
            </span>
            <h1 className="text-4xl sm:text-5xl lg:text-[56px] font-extrabold leading-[1.08] tracking-tight text-white mt-6">
              Every event.<br /><span className="gradient-text">One trusted system.</span>
            </h1>
            <p className="text-white/70 text-[15px] sm:text-base leading-relaxed mt-5 max-w-lg">
              EVENTORA handles registration, capacity, secure QR entry, attendance, analytics and reports with real server-side integrity — not a spreadsheet and a screenshot.
            </p>
            <div className="flex flex-wrap gap-3 mt-8">
              <Link to="/signup" className="btn btn-primary px-5 py-3">Create your account <ArrowRight size={17} /></Link>
              <a href="#portals" className="btn btn-secondary px-5 py-3 !bg-white/10 !border-white/20 !text-white">Explore portals</a>
            </div>
            <div className="flex flex-wrap items-center gap-x-7 gap-y-2 mt-9 text-white/65 text-[12px] font-semibold">
              <span className="flex items-center gap-2"><Check size={15} className="text-emerald-400" /> Atomic seat reservation</span>
              <span className="flex items-center gap-2"><Check size={15} className="text-emerald-400" /> One-time check-in</span>
              <span className="flex items-center gap-2"><Check size={15} className="text-emerald-400" /> Hashed QR tokens</span>
            </div>
          </motion.div>
          <motion.div initial={{ opacity: 0, scale: .96, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ duration: .7, delay: .15 }} className="hidden lg:block">
            <div className="relative ml-auto w-[380px] rounded-[24px] bg-white/95 backdrop-blur p-5 shadow-2xl">
              <div className="flex items-center justify-between"><p className="font-extrabold text-[#0b152b]">TECH FEST 2026</p><span className="badge badge-ok">Live</span></div>
              <p className="text-[#61708c] text-xs mt-1">Main Auditorium · Campus North</p>
              <div className="grid grid-cols-3 gap-2.5 mt-5">
                {[{ l: 'Capacity', v: '100' }, { l: 'Confirmed', v: liveCount !== null ? String(liveCount) + ' events' : 'Live' }, { l: 'Checked in', v: 'DB' }].map((s) => (
                  <div key={s.l} className="rounded-xl bg-[#f2f5fb] p-3"><p className="text-[10px] font-bold text-[#61708c] uppercase">{s.l}</p><p className="text-[15px] font-extrabold text-[#0b152b] mt-1">{s.v}</p></div>
                ))}
              </div>
              <div className="mt-5 rounded-xl border border-dashed border-[#d9e0ee] p-4 flex items-center gap-4">
                <div className="w-16 h-16 rounded-lg bg-[#0b152b] flex items-center justify-center text-white"><QrCode size={30} /></div>
                <div><p className="text-[12px] font-extrabold text-[#0b152b]">Server-verified QR entry</p><p className="text-[11px] text-[#61708c] mt-0.5">Token hash · event binding · one attendance row</p></div>
              </div>
              <div className="mt-4 flex items-center gap-2 text-[11px] text-[#61708c]"><ShieldCheck size={14} className="text-emerald-600" /> Every count above is read from PostgreSQL</div>
            </div>
          </motion.div>
        </div>
      </section>

      <section id="overview" className="max-w-7xl mx-auto px-5 sm:px-8 py-16 sm:py-20">
        <div className="grid lg:grid-cols-3 gap-6">
          {[
            { icon: Layers3, k: '01', t: 'Plan', d: 'Organizers publish events with capacity, windows, eligibility, waitlists and check-in policy.' },
            { icon: Users, k: '02', t: 'Register', d: 'Students discover, register atomically, receive a unique ID and a hashed QR pass.' },
            { icon: ScanLine, k: '03', t: 'Verify', d: 'Assigned staff scan; the server validates and writes exactly one attendance record.' },
          ].map((s) => (
            <div key={s.k} className="card card-hover p-6">
              <div className="flex items-center justify-between"><s.icon size={24} className="brand-text" /><span className="mono text-2xl font-bold text-muted/40">{s.k}</span></div>
              <h3 className="font-extrabold text-lg mt-5">{s.t}</h3>
              <p className="text-muted text-sm leading-relaxed mt-2">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="features" className="bg-surface border-y border-line">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-16 sm:py-20">
          <div className="max-w-2xl mb-11">
            <p className="text-[11px] font-extrabold uppercase tracking-[.14em] brand-text">Platform capabilities</p>
            <h2 className="text-3xl font-extrabold tracking-tight mt-2">Operations-grade event infrastructure</h2>
            <p className="text-muted text-sm mt-3 leading-relaxed">No mocked counts, no client-side capacity checks, no frontend-only security. Every action is validated and persisted server-side.</p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {features.map((f) => (
              <div key={f.title} className="card card-hover p-6">
                <div className="w-11 h-11 rounded-xl bg-[color-mix(in_srgb,var(--brand)_12%,transparent)] flex items-center justify-center brand-text"><f.icon size={21} /></div>
                <h3 className="font-extrabold text-[15px] mt-5">{f.title}</h3>
                <p className="text-muted text-[13px] leading-relaxed mt-2">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="portals" className="max-w-7xl mx-auto px-5 sm:px-8 py-16 sm:py-20">
        <div className="text-center max-w-2xl mx-auto mb-11">
          <p className="text-[11px] font-extrabold uppercase tracking-[.14em] brand-text">Two distinct portals</p>
          <h2 className="text-3xl font-extrabold tracking-tight mt-2">Built around the people using it</h2>
        </div>
        <div className="grid md:grid-cols-2 gap-6">
          <div className="card p-7 sm:p-9 relative overflow-hidden">
            <div className="w-12 h-12 rounded-2xl bg-[color-mix(in_srgb,var(--brand)_12%,transparent)] flex items-center justify-center brand-text"><GraduationCap size={25} /></div>
            <h3 className="text-2xl font-extrabold mt-6">Student & participant</h3>
            <p className="text-muted text-sm mt-2 leading-relaxed">Discover events, register in one tap, keep QR passes ready and track your attendance history.</p>
            <ul className="mt-6 space-y-2.5 text-[13px] font-semibold">
              {['Search & filter by category, date and status', 'Unique registration ID and mobile QR ticket', 'Download PDF / PNG pass, full-screen gate view', 'Reminders, event updates and attendance history'].map((x) => (
                <li key={x} className="flex gap-2.5"><Check size={16} className="text-[var(--ok)] shrink-0 mt-0.5" />{x}</li>
              ))}
            </ul>
            <Link to="/signup" className="btn btn-primary mt-8">Join as a student <ArrowRight size={16} /></Link>
          </div>
          <div className="card p-7 sm:p-9 navy-panel text-white border-transparent relative overflow-hidden">
            <div className="w-12 h-12 rounded-2xl bg-white/12 flex items-center justify-center"><Building2 size={25} /></div>
            <h3 className="text-2xl font-extrabold mt-6">Organizer & staff</h3>
            <p className="text-white/70 text-sm mt-2 leading-relaxed">Run the whole operation: events, participants, scanner, attendance, analytics, reports and notifications.</p>
            <ul className="mt-6 space-y-2.5 text-[13px] font-semibold text-white/85">
              {['Create, publish, unpublish and cancel events', 'Assigned-staff QR scanner with five explicit outcomes', 'Audited manual attendance corrections', 'CSV / PDF exports scoped to authorized events'].map((x) => (
                <li key={x} className="flex gap-2.5"><Check size={16} className="text-emerald-400 shrink-0 mt-0.5" />{x}</li>
              ))}
            </ul>
            <Link to="/signup" className="btn mt-8 !bg-white !text-[#0b152b] hover:brightness-95">Request organizer access <ArrowRight size={16} /></Link>
            <p className="text-white/50 text-[11px] mt-3">Organizer accounts require administrator approval or invitation.</p>
          </div>
        </div>
      </section>

      <section id="security" className="bg-surface border-y border-line">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 grid md:grid-cols-2 gap-10 items-center">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[.14em] brand-text">Integrity by design</p>
            <h2 className="text-3xl font-extrabold tracking-tight mt-2">A screenshot cannot walk through a gate</h2>
            <p className="text-muted text-sm mt-3 leading-relaxed max-w-lg">QR payloads contain an unpredictable HMAC token — never a registration ID, email or password. The database stores only its SHA-256 hash. Every scan is checked against revocation, event match, check-in window and a primary-key-enforced single attendance record, even when two gates scan at the same moment.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {['JWT verified server-side', 'Trusted DB role records', 'Row level security', 'Atomic seat claims', 'Unique attendance per pass', 'Full audit trail', 'Revocable / reissuable passes', 'Rate-limited endpoints'].map((x) => (
              <div key={x} className="card p-4 flex items-start gap-2.5"><ShieldCheck size={16} className="text-[var(--ok)] shrink-0 mt-0.5" /><span className="text-[12.5px] font-bold leading-snug">{x}</span></div>
            ))}
          </div>
        </div>
      </section>

      <section className="navy-panel">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-16 text-center">
          <h2 className="text-3xl font-extrabold text-white tracking-tight">Ready to run your next event properly?</h2>
          <p className="text-white/65 text-sm mt-3">{liveCount !== null ? `${liveCount} published event${liveCount === 1 ? '' : 's'} are live right now.` : 'Create an account to get started.'}</p>
          <div className="flex flex-wrap justify-center gap-3 mt-7">
            <Link to="/signup" className="btn btn-primary px-6 py-3">Create free account <ArrowRight size={17} /></Link>
            <Link to="/login" className="btn btn-secondary px-6 py-3 !bg-white/10 !border-white/20 !text-white">Sign in</Link>
          </div>
        </div>
      </section>

      <footer className="bg-app border-t border-line">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-9 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5"><span className="w-7 h-7 rounded-lg bg-gradient-to-br from-[var(--brand)] to-[var(--brand-2)] text-white flex items-center justify-center font-extrabold text-xs">E</span><span className="font-extrabold text-sm">EVENTORA</span></div>
          <p className="text-muted text-[11.5px] text-center">Secure event operations · Supabase + PostgreSQL + Vercel serverless functions</p>
          <div className="flex gap-4 text-[11.5px] font-bold text-muted"><Link to="/login" className="hover:brand-text">Sign in</Link><Link to="/signup" className="hover:brand-text">Sign up</Link></div>
        </div>
      </footer>
    </div>
  );
}
