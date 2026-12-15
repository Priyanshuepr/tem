import { z } from 'zod';

const iso = z.string().refine((v) => typeof v === 'string' && !Number.isNaN(Date.parse(v)), 'Enter a valid date and time');
const optionalIso = iso.nullable().optional();
const text = (max) => z.string().trim().max(max).nullable().optional();

export const eventSchema = z.object({
  name: z.string().trim().min(3, 'Event name must be at least 3 characters').max(120),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(4000),
  category: z.string().trim().min(2, 'Choose a category').max(60),
  cover_url: text(600),
  venue: z.string().trim().min(2, 'Venue is required').max(180),
  starts_at: iso,
  ends_at: iso,
  capacity: z.coerce.number().int('Capacity must be a whole number').positive('Capacity must be greater than zero').max(100000),
  registration_opens_at: iso,
  registration_closes_at: iso,
  eligibility: text(400),
  eligibility_domain: text(120),
  instructions: text(2000),
  contact_email: z.string().trim().email('Enter a valid contact email').max(180),
  visibility: z.enum(['public', 'unlisted']),
  waitlist_enabled: z.boolean(),
  checkin_enabled: z.boolean(),
  checkin_opens_at: optionalIso,
  checkin_closes_at: optionalIso,
  status: z.enum(['draft', 'published', 'cancelled', 'completed']),
}).superRefine((d, ctx) => {
  const t = (k) => Date.parse(d[k]);
  if (t('ends_at') <= t('starts_at')) ctx.addIssue({ code: 'custom', path: ['ends_at'], message: 'End time must be after start time' });
  if (t('registration_opens_at') >= t('registration_closes_at')) ctx.addIssue({ code: 'custom', path: ['registration_closes_at'], message: 'Registration close must be after it opens' });
  if (t('registration_closes_at') > t('starts_at')) ctx.addIssue({ code: 'custom', path: ['registration_closes_at'], message: 'Registration must close before the event starts' });
  if (d.checkin_opens_at && d.checkin_closes_at && Date.parse(d.checkin_closes_at) <= Date.parse(d.checkin_opens_at)) {
    ctx.addIssue({ code: 'custom', path: ['checkin_closes_at'], message: 'Check-in close must be after check-in opens' });
  }
  if (d.eligibility_domain && !/^@?[a-z0-9.-]+\.[a-z]{2,}$/i.test(d.eligibility_domain)) {
    ctx.addIssue({ code: 'custom', path: ['eligibility_domain'], message: 'Enter a valid email domain, e.g. college.edu' });
  }
});

export const profileSchema = z.object({
  full_name: z.string().trim().min(2, 'Enter your full name').max(120),
  organization: z.string().trim().max(160).nullable().optional(),
  requested_role: z.enum(['student', 'organizer']),
});

export const notificationSchema = z.object({
  eventId: z.string().min(1),
  title: z.string().trim().min(3).max(140),
  body: z.string().trim().min(3).max(600),
});

export function parseOrThrow(schema, payload) {
  const result = schema.safeParse(payload);
  if (!result.success) {
    const first = result.error.issues[0];
    const field = first?.path?.join('.') || 'input';
    const e = new Error(`${field}: ${first?.message || 'Invalid value'}`);
    e.code = 'VALIDATION_ERROR';
    e.status = 400;
    e.issues = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    throw e;
  }
  return result.data;
}
