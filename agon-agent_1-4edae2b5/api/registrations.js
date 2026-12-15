import { handler, authorize, supabase, methodNotAllowed, loadEvent, canManageEvent, domain, rateLimit, audit, actorOf, nowIso } from '../server/helpers.js';
import { registerForEvent, cancelRegistration, promoteNext } from '../server/registration.js';

async function withEvents(rows) {
  if (!rows?.length) return [];
  const ids = [...new Set(rows.map((r) => r.event_id))];
  const { data: events } = await supabase.from('events').select('*').in('id', ids);
  const map = new Map((events || []).map((e) => [e.id, e]));
  return rows.map((r) => ({ ...r, event: map.get(r.event_id) || null }));
}

export default handler(async (req, res) => {
  const auth = await authorize(req, res);
  if (!auth) return;
  const { user, profile } = auth;

  if (req.method === 'GET') {
    const { scope = 'mine', eventId, limit = 200 } = req.query;
    if (scope === 'mine') {
      const { data, error } = await supabase.from('registrations').select('*')
        .eq('student_id', user.id).order('created_at', { ascending: false }).limit(Math.min(Number(limit) || 200, 500));
      if (error) throw error;
      const rows = await withEvents(data || []);
      const { data: attendance } = await supabase.from('attendance').select('registration_id, checked_in_at, method').eq('student_id', user.id);
      const amap = new Map((attendance || []).map((a) => [a.registration_id, a]));
      return res.status(200).json(rows.map((r) => ({ ...r, attendance: amap.get(r.id) || null })));
    }
    if (scope === 'event') {
      if (!eventId) throw domain('VALIDATION_ERROR', 'eventId is required.', 400);
      const event = await loadEvent(eventId);
      if (!(await canManageEvent(profile, user, event))) throw domain('FORBIDDEN', 'You are not authorized to view these registrations.', 403);
      const { data, error } = await supabase.from('registrations').select('*')
        .eq('event_id', eventId).order('created_at', { ascending: false }).limit(1000);
      if (error) throw error;
      const { data: attendance } = await supabase.from('attendance').select('*').eq('event_id', eventId);
      const amap = new Map((attendance || []).map((a) => [a.registration_id, a]));
      return res.status(200).json((data || []).map((r) => ({ ...r, attendance: amap.get(r.id) || null })));
    }
    throw domain('VALIDATION_ERROR', 'Unknown registrations scope.', 400);
  }

  if (req.method === 'POST') {
    const { eventId, action } = req.body || {};
    if (action === 'promote') {
      const auth2 = await authorize(req, res, ['organizer', 'admin', 'staff']);
      if (!auth2) return;
      const event = await loadEvent(eventId);
      if (!(await canManageEvent(auth2.profile, auth2.user, event))) throw domain('FORBIDDEN', 'Not authorized.', 403);
      const promoted = await promoteNext(eventId);
      if (!promoted) throw domain('NO_WAITLIST', 'No eligible waitlisted participant could be promoted.', 409);
      await audit(actorOf(auth2.user, auth2.profile), 'waitlist.promoted', 'registration', promoted.id, 'manual promotion', {}, eventId);
      return res.status(200).json(promoted);
    }
    if (!eventId) throw domain('VALIDATION_ERROR', 'eventId is required.', 400);
    if (!['student', 'admin'].includes(profile.role)) throw domain('FORBIDDEN', 'Only student accounts can register for events.', 403);
    if (!(await rateLimit(`register:${user.id}`, 12, 60))) throw domain('RATE_LIMITED', 'Too many registration attempts. Please wait a minute.', 429);
    const result = await registerForEvent(eventId, user, profile);
    return res.status(201).json(result);
  }

  if (req.method === 'PUT') {
    const { registrationId, reason } = req.body || {};
    if (!registrationId) throw domain('VALIDATION_ERROR', 'registrationId is required.', 400);
    const { data: reg } = await supabase.from('registrations').select('*').eq('id', registrationId).maybeSingle();
    if (!reg) throw domain('NOT_FOUND', 'Registration not found.', 404);
    const isOwner = reg.student_id === user.id;
    let authorized = isOwner;
    if (!isOwner) {
      const event = await loadEvent(reg.event_id);
      authorized = await canManageEvent(profile, user, event);
    }
    if (!authorized) throw domain('FORBIDDEN', 'You may only cancel your own registration.', 403);
    const result = await cancelRegistration(registrationId, actorOf(user, profile), reason || (isOwner ? 'Cancelled by participant' : 'Cancelled by organizer'));
    return res.status(200).json({ ...result, cancelledAt: nowIso() });
  }
  return methodNotAllowed(res);
});
