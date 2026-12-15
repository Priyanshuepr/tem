import { handler, authorize, supabase, methodNotAllowed, loadEvent, canManageEvent, domain, audit, actorOf, nowIso } from '../server/helpers.js';

export default handler(async (req, res) => {
  const auth = await authorize(req, res, ['organizer', 'staff', 'admin']);
  if (!auth) return;
  const { user, profile } = auth;

  if (req.method === 'GET') {
    const { eventId } = req.query;
    if (!eventId) throw domain('VALIDATION_ERROR', 'eventId is required.', 400);
    const event = await loadEvent(eventId);
    if (!(await canManageEvent(profile, user, event))) throw domain('FORBIDDEN', 'Not authorized.', 403);
    const { data, error } = await supabase.from('event_staff').select('*').eq('event_id', eventId);
    if (error) throw error;
    const ids = (data || []).map((s) => s.user_id);
    const { data: profiles } = ids.length ? await supabase.from('profiles').select('id, full_name, email, role').in('id', ids) : { data: [] };
    const pmap = new Map((profiles || []).map((p) => [p.id, p]));
    return res.status(200).json((data || []).map((s) => ({ ...s, profile: pmap.get(s.user_id) || null })));
  }

  if (req.method === 'POST') {
    const { eventId, email, role = 'scanner' } = req.body || {};
    if (!eventId || !email) throw domain('VALIDATION_ERROR', 'eventId and email are required.', 400);
    const event = await loadEvent(eventId);
    if (!(await canManageEvent(profile, user, event))) throw domain('FORBIDDEN', 'Only an event manager can assign staff.', 403);
    const { data: target } = await supabase.from('profiles').select('*').eq('email', String(email).trim().toLowerCase()).maybeSingle();
    if (!target) throw domain('USER_NOT_FOUND', 'No account exists with that email. Ask them to sign up first.', 404);
    const id = `${eventId}:${target.id}`;
    const { error } = await supabase.from('event_staff').upsert({
      id, event_id: eventId, user_id: target.id, role: role === 'manager' ? 'manager' : 'scanner',
      assigned_by: user.id, created_at: nowIso(),
    }, { onConflict: 'id' });
    if (error) throw error;
    if (target.role === 'student') await supabase.from('profiles').update({ role: 'staff' }).eq('id', target.id);
    await audit(actorOf(user, profile), 'staff.assigned', 'event_staff', id, null, { email, role }, eventId);
    return res.status(201).json({ id, userId: target.id });
  }

  if (req.method === 'DELETE') {
    const { eventId, staffUserId } = req.body || {};
    const event = await loadEvent(eventId);
    if (!(await canManageEvent(profile, user, event))) throw domain('FORBIDDEN', 'Only an event manager can remove staff.', 403);
    const id = `${eventId}:${staffUserId}`;
    const { error } = await supabase.from('event_staff').delete().eq('id', id);
    if (error) throw error;
    await audit(actorOf(user, profile), 'staff.removed', 'event_staff', id, null, {}, eventId);
    return res.status(200).json({ ok: true });
  }
  return methodNotAllowed(res);
});
