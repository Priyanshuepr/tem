import crypto from 'node:crypto';
import supabase from '../api/db-client.js';

export const nowIso = () => new Date().toISOString();
export const uid = () => crypto.randomUUID();
export const shortId = (n = 8) => crypto.randomBytes(16).toString('base64url').replace(/[^a-zA-Z0-9]/g, '').slice(0, n);

export function cors(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') { res.status(204).end(); return true; }
  return false;
}

export function fail(res, status, code, message, extra = {}) {
  return res.status(status).json({ error: message, code, ...extra });
}

export class DomainError extends Error {
  constructor(code, message, status = 400, extra = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}
export const domain = (code, message, status = 400, extra = {}) => new DomainError(code, message, status, extra);

export function handler(fn) {
  return async (req, res) => {
    if (cors(req, res)) return;
    try {
      return await fn(req, res);
    } catch (err) {
      if (err instanceof DomainError) return fail(res, err.status, err.code, err.message, err.extra);
      if (err?.code && err?.status) return fail(res, err.status, err.code, err.message, { ...(err.extra || {}), ...(err.issues ? { issues: err.issues } : {}) });
      console.error('API error:', err);
      return fail(res, 500, 'OPERATIONAL_ERROR', err?.message || 'Unexpected server error. No changes were saved.');
    }
  };
}

/** Verify the caller's JWT against Supabase Auth. Never trust a client-supplied user id. */
export async function getAuthUser(req) {
  const raw = req.headers.authorization || '';
  const token = raw.startsWith('Bearer ') ? raw.slice(7).trim() : null;
  if (!token) return null;
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return null;
  return data.user;
}

/** A profile is the trusted role record. New users are always provisioned as students. */
export async function ensureProfile(user) {
  const { data: existing, error: readError } = await supabase
    .from('profiles').select('*').eq('id', user.id).maybeSingle();
  if (readError) throw readError;
  if (existing) return existing;
  const row = {
    id: user.id,
    email: user.email,
    full_name: user.user_metadata?.full_name || String(user.email || 'Member').split('@')[0],
    role: 'student',
    status: 'active',
    organization: null,
    created_at: nowIso(),
  };
  const { error } = await supabase.from('profiles').upsert(row, { onConflict: 'id', ignoreDuplicates: true });
  if (error) throw error;
  // Signup metadata survives email-verification flows where no session exists at signup time.
  // It creates a PENDING request only; the role itself is never elevated here.
  if (user.user_metadata?.requested_role === 'organizer') {
    await supabase.from('organizer_requests').upsert({
      id: user.id, user_id: user.id, email: user.email,
      full_name: row.full_name, organization: user.user_metadata?.organization || null,
      status: 'pending', reviewed_by: null, reviewed_at: null, created_at: nowIso(),
    }, { onConflict: 'id' });
  }
  const { data } = await supabase.from('profiles').select('*').eq('id', user.id).single();
  return data;
}

export async function authorize(req, res, roles = null) {
  const user = await getAuthUser(req);
  if (!user) { fail(res, 401, 'UNAUTHENTICATED', 'Please sign in to continue.'); return null; }
  const profile = await ensureProfile(user);
  if (!profile) { fail(res, 500, 'PROFILE_ERROR', 'Could not load your trusted profile record.'); return null; }
  if (profile.status !== 'active') { fail(res, 403, 'ACCOUNT_INACTIVE', 'This account is not active. Contact an administrator.'); return null; }
  if (roles && !roles.includes(profile.role)) {
    fail(res, 403, 'FORBIDDEN', `This action requires ${roles.join(' or ')} access. Your role: ${profile.role}.`);
    return null;
  }
  return { user, profile };
}

export async function loadEvent(eventId) {
  if (!eventId) return null;
  const { data, error } = await supabase.from('events').select('*').eq('id', eventId).maybeSingle();
  if (error) throw error;
  return data;
}

/** Organizer / manager authorization, derived only from DB rows. */
export async function canManageEvent(profile, user, event) {
  if (!event) return false;
  if (profile.role === 'admin') return true;
  if (profile.role === 'organizer' && event.organizer_id === user.id) return true;
  const { data } = await supabase.from('event_staff').select('role').eq('id', `${event.id}:${user.id}`).maybeSingle();
  return data?.role === 'manager';
}

/** Scan permission: event owner or explicitly assigned staff. */
export async function canScanEvent(profile, user, event) {
  if (!event) return false;
  if (profile.role === 'admin') return true;
  if (!['organizer', 'staff', 'admin'].includes(profile.role)) return false;
  if (event.organizer_id === user.id) return true;
  const { data } = await supabase.from('event_staff').select('id').eq('id', `${event.id}:${user.id}`).maybeSingle();
  return Boolean(data);
}

export async function managedEventIds(user, profile) {
  if (profile.role === 'admin') {
    const { data, error } = await supabase.from('events').select('id');
    if (error) throw error;
    return (data || []).map((e) => e.id);
  }
  const ids = new Set();
  const { data: staff } = await supabase.from('event_staff').select('event_id').eq('user_id', user.id);
  (staff || []).forEach((s) => ids.add(s.event_id));
  const { data: own } = await supabase.from('events').select('id').eq('organizer_id', user.id);
  (own || []).forEach((e) => ids.add(e.id));
  return [...ids];
}

/** Bulk, DB-derived event metrics. One query per table, never N+1. */
export async function attachEventMetrics(events) {
  const list = Array.isArray(events) ? events : [events];
  if (!list.length) return list;
  const ids = list.map((e) => e.id);
  const [{ data: regs }, { data: att }] = await Promise.all([
    supabase.from('registrations').select('id, event_id, status, created_at').in('event_id', ids).limit(5000),
    supabase.from('attendance').select('id, event_id, checked_in_at').in('event_id', ids).limit(5000),
  ]);
  return list.map((e) => {
    const rs = (regs || []).filter((r) => r.event_id === e.id);
    const confirmed = rs.filter((r) => r.status === 'confirmed').length;
    const waitlisted = rs.filter((r) => r.status === 'waitlisted').length;
    const cancelled = rs.filter((r) => r.status === 'cancelled').length;
    const checked = (att || []).filter((a) => a.event_id === e.id).length;
    return {
      ...e,
      confirmed_count: confirmed,
      waitlist_count: waitlisted,
      cancelled_count: cancelled,
      attendance_count: checked,
      remaining_seats: Math.max(0, Number(e.capacity) - confirmed),
      registrations: rs,
    };
  });
}

export async function notify(userId, payload) {
  if (!userId) return;
  const { error } = await supabase.from('notifications').insert({
    id: uid(), user_id: userId, title: payload.title, body: payload.body,
    type: payload.type || 'system', event_id: payload.eventId || null,
    is_read: false, created_at: nowIso(),
  });
  if (error) console.error('[eventora] notification insert failed:', error.message);
}

export async function audit(actor, action, entityType, entityId, reason = null, metadata = {}, eventId = null) {
  const { error } = await supabase.from('audit_logs').insert({
    id: uid(), actor_id: actor?.id || null, actor_name: actor?.name || 'system',
    action, entity_type: entityType, entity_id: entityId || null,
    reason, metadata: metadata || {}, event_id: eventId || null, created_at: nowIso(),
  });
  if (error) console.error('[eventora] audit insert failed:', error.message);
}

export async function activity(eventId, actor, action, detail) {
  if (!eventId) return;
  const { error } = await supabase.from('activity_logs').insert({
    id: uid(), event_id: eventId, actor_id: actor?.id || null,
    actor_name: actor?.name || 'system', action, detail, created_at: nowIso(),
  });
  if (error) console.error('[eventora] activity insert failed:', error.message);
}

/** Persistent, server-side rate limiting (survives cold starts, unlike in-memory counters). */
export async function rateLimit(key, limit = 30, windowSec = 60) {
  const minute = Math.floor(Date.now() / 60000);
  const bucket = `${key}:${minute}`;
  const since = new Date(Date.now() - windowSec * 1000).toISOString();
  const { count, error } = await supabase
    .from('request_logs').select('id', { count: 'exact', head: true })
    .eq('bucket', bucket).gte('created_at', since);
  if (error) { console.error('[eventora] rate-limit lookup failed:', error.message); return true; }
  if ((count || 0) >= limit) return false;
  await supabase.from('request_logs').insert({ id: uid(), bucket, actor: key, created_at: nowIso() });
  return true;
}

export const actorOf = (user, profile) => ({ id: user.id, name: profile.full_name || user.email });
export const methodNotAllowed = (res) => res.status(405).json({ error: 'Method not allowed' });

// Re-exported so API routes have a single import surface.
export { eventSchema, profileSchema, notificationSchema, parseOrThrow } from './validation.js';
export { supabase };
