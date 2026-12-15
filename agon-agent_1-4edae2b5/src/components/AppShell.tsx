import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Compass, Ticket, History, Bell, CalendarPlus, CalendarCog, ClipboardList,
  ScanLine, UserCheck, BarChart3, FileDown, Shield, Sun, Moon, LogOut, Menu, X, ChevronDown,
  Search, RefreshCw, GraduationCap, Building2, Settings2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from './ui';
import { api, get } from '../lib/api';
import supabase from '../lib/supabase';
import { initials, cn, relative } from '../lib/utils';
import { homeForRole } from '../lib/access';
import type { AppNotification, Profile } from '../lib/types';

const studentNav = [
  { to: '/student', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/discover', label: 'Discover events', icon: Compass },
  { to: '/passes', label: 'My QR passes', icon: Ticket },
  { to: '/history', label: 'Attendance history', icon: History },
  { to: '/notifications', label: 'Notifications', icon: Bell },
];
const organizerNav = [
  { to: '/organizer', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/organizer/create', label: 'Create event', icon: CalendarPlus },
  { to: '/organizer/events', label: 'Manage events', icon: CalendarCog },
  { to: '/organizer/registrations', label: 'Registrations', icon: ClipboardList },
  { to: '/organizer/scanner', label: 'QR scanner', icon: ScanLine },
  { to: '/organizer/attendance', label: 'Attendance', icon: UserCheck },
  { to: '/organizer/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/organizer/reports', label: 'Reports', icon: FileDown },
  { to: '/organizer/notifications', label: 'Notifications', icon: Bell },
  { to: '/organizer/audit', label: 'Audit log', icon: Shield },
];
const adminNav = [{ to: '/admin', label: 'Admin console', icon: Shield, end: true }];

type NavItem = { to: string; label: string; icon: LucideIcon; end?: boolean };

function SidebarContent({ nav, portalLabel, profile }: { nav: NavItem[]; portalLabel: string; profile: Profile | null }) {
  return (
    <>
      <Link to={homeForRole(profile?.role)} className="flex items-center gap-2.5 px-3 py-1 mb-7">
        <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[var(--brand)] to-[var(--brand-2)] text-white flex items-center justify-center font-extrabold text-sm shadow-lg">E</span>
        <div><p className="font-extrabold text-[16px] tracking-tight leading-none">EVENTORA</p><p className="text-[10px] font-bold uppercase tracking-[.16em] text-muted mt-1">{portalLabel}</p></div>
      </Link>
      <nav className="space-y-1 flex-1">
        {nav.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cn('sidebar-link', isActive && 'sidebar-link-active')}>
            <n.icon size={17} /><span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="mt-6 pt-5 border-t border-line">
        <div className="flex items-center gap-3 px-2">
          <div className="w-9 h-9 rounded-full bg-surface-2 flex items-center justify-center text-xs font-extrabold brand-text">{initials(profile?.full_name)}</div>
          <div className="min-w-0 flex-1"><p className="text-xs font-bold truncate">{profile?.full_name || 'Member'}</p><p className="text-[10px] text-muted capitalize">{profile?.role || '—'}</p></div>
        </div>
      </div>
    </>
  );
}

export default function AppShell() {
  const { user, profile, me, signOut, refresh } = useAuth();
  const { theme, toggle } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawer, setDrawer] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const [bell, setBell] = useState(false);
  const [notes, setNotes] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [notesError, setNotesError] = useState<string | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const isOrganizer = location.pathname.startsWith('/organizer');
  const isAdmin = location.pathname.startsWith('/admin');
  const nav = isAdmin ? adminNav : isOrganizer ? organizerNav : studentNav;
  const portalLabel = isAdmin ? 'Administrator' : isOrganizer ? 'Organizer portal' : 'Student portal';

  const loadNotes = async () => {
    try {
      const data = await get<{ notifications: AppNotification[]; unread: number }>('/api/notifications');
      setNotes(data.notifications); setUnread(data.unread); setNotesError(null);
    } catch (e) { setNotesError(e instanceof Error ? e.message : 'Notifications unavailable'); }
  };

  useEffect(() => {
    if (!user) return;
    loadNotes();
    // Selective realtime + a slow polling fallback if the Supabase publication is disabled.
    const channel = supabase.channel(`eventora-notes-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, () => { loadNotes(); })
      .subscribe();
    channelRef.current = channel;
    const timer = window.setInterval(loadNotes, 60000);
    return () => { window.clearInterval(timer); if (channelRef.current) supabase.removeChannel(channelRef.current); channelRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  useEffect(() => { setDrawer(false); setBell(false); setUserMenu(false); }, [location.pathname]);

  const markAll = async () => {
    try { await api('/api/notifications', { method: 'PUT', body: JSON.stringify({ all: true }) }); await loadNotes(); await refresh(); }
    catch (e) { toast.push(e instanceof Error ? e.message : 'Could not update notifications', 'error'); }
  };
  const markOne = async (id: string) => {
    try { await api('/api/notifications', { method: 'PUT', body: JSON.stringify({ id }) }); await loadNotes(); }
    catch (e) { toast.push(e instanceof Error ? e.message : 'Could not update notification', 'error'); }
  };
  const doSignOut = async () => { await signOut(); navigate('/login'); toast.push('Signed out securely.', 'success'); };

  return (
    <div className="min-h-screen bg-app flex">
      <aside className="hidden lg:flex w-[248px] shrink-0 flex-col border-r border-line bg-surface px-4 py-6 sticky top-0 h-screen">
        <SidebarContent nav={nav} portalLabel={portalLabel} profile={profile} />
      </aside>

      <AnimatePresence>
        {drawer && (
          <>
            <motion.div className="fixed inset-0 bg-black/50 z-40 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)} />
            <motion.aside initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={{ type: 'spring', damping: 26 }} className="fixed inset-y-0 left-0 w-[270px] z-50 bg-surface border-r border-line p-5 flex flex-col lg:hidden">
              <button onClick={() => setDrawer(false)} className="self-end btn btn-ghost btn-sm mb-2" aria-label="Close menu"><X size={18} /></button>
              <SidebarContent nav={nav} portalLabel={portalLabel} profile={profile} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-surface/90 backdrop-blur border-b border-line px-4 sm:px-7 h-[66px] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button className="lg:hidden btn btn-ghost btn-sm p-2" onClick={() => setDrawer(true)} aria-label="Open navigation"><Menu size={20} /></button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-muted font-semibold">
              {isOrganizer ? <Building2 size={15} /> : isAdmin ? <Shield size={15} /> : <GraduationCap size={15} />}
              <span className="capitalize">{portalLabel}</span>
              <span className="text-line">/</span>
              <span className="text-ink truncate max-w-[220px]">{nav.find((n) => n.to === location.pathname)?.label || 'Workspace'}</span>
            </div>
            <Link to="/discover" className="sm:hidden font-extrabold text-sm">EVENTORA</Link>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Link to="/discover" className="btn btn-ghost btn-sm p-2 hidden sm:inline-flex" aria-label="Search events"><Search size={18} /></Link>
            <button onClick={toggle} className="btn btn-ghost btn-sm p-2" aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}>
              {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            <div className="relative">
              <button onClick={() => { setBell((b) => !b); setUserMenu(false); }} className="btn btn-ghost btn-sm p-2 relative" aria-label="Notifications">
                <Bell size={18} />{unread > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] rounded-full bg-[var(--danger)] text-white text-[10px] font-extrabold flex items-center justify-center px-1">{unread > 9 ? '9+' : unread}</span>}
              </button>
              <AnimatePresence>
                {bell && (
                  <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} className="card absolute right-0 top-12 w-[min(340px,calc(100vw-32px))] max-h-[420px] overflow-y-auto scroll-thin z-40 p-2">
                    <div className="flex items-center justify-between px-2 py-2">
                      <p className="font-extrabold text-sm">Notifications</p>
                      <div className="flex gap-1"><button onClick={loadNotes} className="btn btn-ghost btn-sm p-1.5" aria-label="Refresh"><RefreshCw size={14} /></button><button onClick={markAll} className="btn btn-ghost btn-sm text-[11px]">Mark all read</button></div>
                    </div>
                    {notesError && <p className="text-danger text-xs px-2 py-2">{notesError}</p>}
                    {!notesError && notes.length === 0 && <p className="text-muted text-xs px-2 py-6 text-center">You are all caught up.</p>}
                    {notes.slice(0, 20).map((n) => (
                      <button key={n.id} onClick={() => markOne(n.id)} className={cn('w-full text-left px-3 py-2.5 rounded-xl hover:bg-surface-2 transition flex gap-2.5', !n.is_read && 'bg-[color-mix(in_srgb,var(--brand)_6%,transparent)]')}>
                        <span className={cn('w-1.5 h-1.5 rounded-full mt-2 shrink-0', n.is_read ? 'bg-line' : 'bg-[var(--brand)]')} />
                        <span className="flex-1 min-w-0"><span className="block text-xs font-bold">{n.title}</span><span className="block text-[11px] text-muted mt-0.5 leading-snug">{n.body}</span><span className="block text-[10px] text-muted mt-1">{relative(n.created_at)}</span></span>
                      </button>
                    ))}
                    <Link to={isOrganizer ? '/organizer/notifications' : '/notifications'} className="block text-center text-xs font-bold brand-text py-2.5">View all</Link>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <div className="relative">
              <button onClick={() => { setUserMenu((m) => !m); setBell(false); }} className="flex items-center gap-2 btn btn-ghost btn-sm pl-1.5">
                <span className="w-7 h-7 rounded-lg bg-surface-2 flex items-center justify-center text-[11px] font-extrabold brand-text">{initials(profile?.full_name)}</span>
                <ChevronDown size={14} className="hidden sm:block" />
              </button>
              <AnimatePresence>
                {userMenu && (
                  <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} className="card absolute right-0 top-12 w-60 p-2 z-40">
                    <div className="px-3 py-2.5 border-b border-line mb-1"><p className="text-xs font-bold truncate">{profile?.full_name}</p><p className="text-[11px] text-muted truncate">{user?.email}</p><p className="text-[10px] brand-text font-bold capitalize mt-1">{profile?.role} · {me?.user.emailVerified ? 'email verified' : 'email unverified'}</p></div>
                    <button onClick={() => { refresh(); setUserMenu(false); toast.push('Account data refreshed.', 'success'); }} className="sidebar-link"><RefreshCw size={15} /> Refresh account</button>
                    <button onClick={() => { navigate(isOrganizer ? '/organizer/settings' : '/settings'); setUserMenu(false); }} className="sidebar-link"><Settings2 size={15} /> Profile settings</button>
                    <button onClick={doSignOut} className="sidebar-link text-danger"><LogOut size={15} /> Sign out</button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-7 max-w-[1400px] w-full mx-auto pb-24 lg:pb-8"><Outlet /></main>

        <nav className="lg:hidden fixed bottom-0 inset-x-0 bg-surface border-t border-line z-30 flex justify-around px-1 py-1.5">
          {(isOrganizer ? organizerNav.slice(0, 5) : isAdmin ? adminNav : studentNav.slice(0, 5)).map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cn('flex flex-col items-center gap-0.5 px-2 py-1.5 rounded-lg text-[9.5px] font-bold min-w-0 flex-1', isActive ? 'brand-text' : 'text-muted')}>
              <n.icon size={18} /><span className="truncate w-full text-center">{n.label.split(' ')[0]}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}
