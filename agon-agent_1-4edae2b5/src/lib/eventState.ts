import type { EventItem } from './types';

export type EventStateKey =
  | 'draft' | 'cancelled' | 'completed' | 'ongoing' | 'registration_closed'
  | 'full' | 'registration_open' | 'upcoming';
export type Tone = 'ok' | 'warn' | 'danger' | 'info' | 'neutral';

export interface EventState {
  key: EventStateKey;
  label: string;
  tone: Tone;
  registrationOpen: boolean;
  isFull: boolean;
  isUpcoming: boolean;
  isOngoing: boolean;
  isCompleted: boolean;
  canRegister: boolean;
  reason?: string;
}

/** Pure, deterministic state derivation from persisted DB fields only. */
export function deriveEventState(event: Pick<EventItem,
  'status' | 'capacity' | 'starts_at' | 'ends_at' | 'registration_opens_at' | 'registration_closes_at' | 'waitlist_enabled'
> & { confirmed_count?: number; remaining_seats?: number }, now = Date.now()): EventState {
  const remaining = event.remaining_seats ?? Math.max(0, Number(event.capacity) - Number(event.confirmed_count || 0));
  const isFull = remaining <= 0;
  const isUpcoming = Date.parse(event.starts_at) > now;
  const isOngoing = Date.parse(event.starts_at) <= now && Date.parse(event.ends_at) >= now;
  const isCompleted = Date.parse(event.ends_at) < now;
  const windowOpen = now >= Date.parse(event.registration_opens_at) && now <= Date.parse(event.registration_closes_at);
  const registrationOpen = event.status === 'published' && windowOpen && !isCompleted;
  const base = { registrationOpen, isFull, isUpcoming, isOngoing, isCompleted };

  if (event.status === 'draft') return { ...base, key: 'draft', label: 'Draft', tone: 'neutral', canRegister: false, reason: 'Not published' };
  if (event.status === 'cancelled') return { ...base, key: 'cancelled', label: 'Cancelled', tone: 'danger', canRegister: false, reason: 'Event cancelled' };
  if (event.status === 'completed' || isCompleted) return { ...base, key: 'completed', label: 'Completed', tone: 'neutral', canRegister: false, reason: 'Event has ended' };
  if (isOngoing) return { ...base, key: 'ongoing', label: 'Ongoing', tone: 'info', canRegister: false, reason: 'Event in progress' };
  if (isFull) return { ...base, key: 'full', label: event.waitlist_enabled ? 'Full · Waitlist' : 'Full', tone: 'warn', canRegister: Boolean(event.waitlist_enabled), reason: event.waitlist_enabled ? 'Join the waitlist' : 'No seats remaining' };
  if (!windowOpen) {
    const notYet = now < Date.parse(event.registration_opens_at);
    return { ...base, key: 'registration_closed', label: notYet ? 'Opens soon' : 'Registration closed', tone: 'warn', canRegister: false, reason: notYet ? 'Registration not open yet' : 'Registration deadline passed' };
  }
  if (isUpcoming) return { ...base, key: 'registration_open', label: 'Registration open', tone: 'ok', canRegister: true };
  return { ...base, key: 'upcoming', label: 'Upcoming', tone: 'info', canRegister: false, reason: 'Outside registration window' };
}
