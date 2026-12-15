import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';
import { get } from '../../lib/api';
import type { EventItem } from '../../lib/types';
import { toLocalInput } from '../../lib/utils';
import { Field, Select } from '../../components/ui';

export function useManagedEvents() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { setEvents(await get<EventItem[]>('/api/events?scope=managed')); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load events.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  return { events, loading, error, load };
}

export function EventPicker({ events, value, onChange, label = 'Event' }: { events: EventItem[]; value: string; onChange: (v: string) => void; label?: string }) {
  return (
    <Field label={label}>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Select an event…</option>
        {events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
      </Select>
    </Field>
  );
}

export const eventFormSchema = z.object({
  name: z.string().trim().min(3, 'Name must be at least 3 characters').max(120),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(4000),
  category: z.string().min(2, 'Choose a category'),
  venue: z.string().trim().min(2, 'Venue is required'),
  starts_at: z.string().min(1, 'Start date is required'),
  ends_at: z.string().min(1, 'End date is required'),
  capacity: z.number().int('Whole number required').positive('Must be greater than zero').max(100000),
  registration_opens_at: z.string().min(1, 'Required'),
  registration_closes_at: z.string().min(1, 'Required'),
  contact_email: z.string().email('Enter a valid email'),
  eligibility: z.string().max(400).optional(),
  eligibility_domain: z.string().max(120).optional(),
  instructions: z.string().max(2000).optional(),
  visibility: z.enum(['public', 'unlisted']),
  status: z.enum(['draft', 'published']),
  waitlist_enabled: z.boolean(),
  checkin_enabled: z.boolean(),
  checkin_opens_at: z.string().optional(),
  checkin_closes_at: z.string().optional(),
}).superRefine((d, ctx) => {
  if (Date.parse(d.ends_at) <= Date.parse(d.starts_at)) ctx.addIssue({ code: 'custom', path: ['ends_at'], message: 'End must be after start' });
  if (Date.parse(d.registration_opens_at) >= Date.parse(d.registration_closes_at)) ctx.addIssue({ code: 'custom', path: ['registration_closes_at'], message: 'Close must be after open' });
  if (Date.parse(d.registration_closes_at) > Date.parse(d.starts_at)) ctx.addIssue({ code: 'custom', path: ['registration_closes_at'], message: 'Must close before the event starts' });
  if (d.checkin_opens_at && d.checkin_closes_at && Date.parse(d.checkin_closes_at) <= Date.parse(d.checkin_opens_at)) ctx.addIssue({ code: 'custom', path: ['checkin_closes_at'], message: 'Check-in close must be after open' });
});
export type EventForm = z.infer<typeof eventFormSchema>;

export function defaultEventForm(): EventForm {
  const start = new Date(Date.now() + 14 * 86400000); start.setHours(10, 0, 0, 0);
  const end = new Date(start.getTime() + 8 * 3600000);
  const close = new Date(start.getTime() - 86400000);
  return {
    name: '', description: '', category: 'Technology', venue: '',
    starts_at: toLocalInput(start.toISOString()), ends_at: toLocalInput(end.toISOString()),
    capacity: 100, registration_opens_at: toLocalInput(new Date().toISOString()),
    registration_closes_at: toLocalInput(close.toISOString()), contact_email: '',
    eligibility: '', eligibility_domain: '', instructions: '', visibility: 'public',
    status: 'draft', waitlist_enabled: true, checkin_enabled: true,
    checkin_opens_at: toLocalInput(new Date(start.getTime() - 3600000).toISOString()),
    checkin_closes_at: toLocalInput(end.toISOString()),
  };
}
