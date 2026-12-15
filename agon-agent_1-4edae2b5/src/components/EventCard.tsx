import { Link } from 'react-router-dom';
import { CalendarDays, MapPin, Users, ArrowUpRight } from 'lucide-react';
import type { EventItem } from '../lib/types';
import { deriveEventState, type Tone } from '../lib/eventState';
import { fmtRange } from '../lib/utils';
import { Badge, Card } from './ui';

const toneMap: Record<string, Tone> = { ok: 'ok', warn: 'warn', danger: 'danger', info: 'info', neutral: 'neutral' };

export default function EventCard({ event, registered, compact = false }: { event: EventItem; registered?: boolean; compact?: boolean }) {
  const state = deriveEventState(event);
  const confirmed = event.confirmed_count ?? 0;
  const pct = event.capacity ? Math.min(100, Math.round((confirmed / event.capacity) * 100)) : 0;
  return (
    <Link to={`/events/${event.id}`} className="block group">
      <Card className="card-hover overflow-hidden h-full">
        <div className="relative overflow-hidden" style={{ height: compact ? 132 : 168 }}>
          {event.cover_url
            ? <img src={event.cover_url} alt={`${event.name} cover`} loading="lazy" className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.06]" />
            : <div className="w-full h-full navy-panel" />}
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
          <div className="absolute top-3 left-3 flex gap-2">
            <span className="badge badge-neutral bg-white/90 text-[#0b152b] border-transparent">{event.category}</span>
            {registered && <span className="badge badge-ok bg-white/90 border-transparent text-[#0b8f63]">Registered</span>}
          </div>
          <div className="absolute bottom-3 right-3"><Badge tone={toneMap[state.tone]}>{state.label}</Badge></div>
        </div>
        <div className="p-4.5 p-4">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-extrabold text-[15px] leading-snug line-clamp-2 flex-1">{event.name}</h3>
            <ArrowUpRight size={16} className="text-muted shrink-0 mt-0.5 group-hover:brand-text transition" />
          </div>
          <p className="text-muted text-[12px] mt-1.5">{event.organization || 'EVENTORA'}</p>
          <div className="mt-3.5 space-y-1.5 text-[12.5px] text-muted">
            <div className="flex items-center gap-2"><CalendarDays size={14} className="shrink-0" /><span>{fmtRange(event.starts_at, event.ends_at)}</span></div>
            <div className="flex items-center gap-2"><MapPin size={14} className="shrink-0" /><span className="truncate">{event.venue}</span></div>
          </div>
          <div className="mt-4">
            <div className="flex items-center justify-between text-[11px] font-bold text-muted mb-1.5">
              <span className="flex items-center gap-1.5"><Users size={12} /> {confirmed} / {event.capacity} seats</span>
              <span>{event.remaining_seats ?? Math.max(0, event.capacity - confirmed)} left</span>
            </div>
            <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
              <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: pct >= 100 ? 'var(--warn)' : 'linear-gradient(90deg,var(--brand),var(--brand-2))' }} />
            </div>
          </div>
        </div>
      </Card>
    </Link>
  );
}
