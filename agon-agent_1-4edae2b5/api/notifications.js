import { handler, authorize, supabase, methodNotAllowed, loadEvent, canManageEvent, domain, audit, actorOf, nowIso, uid, parseOrThrow, notificationSchema } from '../server/helpers.js';
import { eventRecipientIds } from '../server/registration.js';

export default handler(async (req, res) => {
  const auth = await authorize(req, res);
  if (!auth) return;
  const { user, profile } = auth;

  if (req.method === 'GET') {
    const { data, error } = await supabase.from('notifications').select('*')
      .eq('user_id', user.id).order('created_at', { ascending: false }).limit(100);
    if (error) throw error;
    const { count } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('is_read', false);
    return res.status(200).json({ notifications: data || [], unread: count || 0 });
  }

  if (req.method === 'PUT') {
    const { id, all } = req.body || {};
    if (all) {
      const { error } = await supabase.from('notifications').update({ is_read: true }).eq('user_id', user.id);
      if (error) throw error;
    } else if (id) {
      const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', id).eq('user_id', user.id);
      if (error) throw error;
    } else throw domain('VALIDATION_ERROR', 'Provide a notification id or all=true.', 400);
    return res.status(200).json({ ok: true });
  }

  if (req.method === 'POST') {
    const body = parseOrThrow(notificationSchema, req.body || {});
    const event = await loadEvent(body.eventId);
    if (!(await canManageEvent(profile, user, event))) throw domain('FORBIDDEN', 'Not authorized to notify participants of this event.', 403);
    const recipients = await eventRecipientIds(event, 'students');
    if (!recipients.length) throw domain('NO_RECIPIENTS', 'This event has no registered participants to notify.', 409);
    // Never include QR tokens or credentials in notifications.
    const inserts = [...new Set(recipients)].map((rid) => ({
      id: uid(), user_id: rid, title: body.title, body: body.body, type: 'announcement',
      event_id: event.id, is_read: false, created_at: nowIso(),
    }));
    const { error } = await supabase.from('notifications').insert(inserts);
    if (error) throw error;
    await audit(actorOf(user, profile), 'notification.broadcast', 'event', event.id, body.title, { recipients: inserts.length }, event.id);
    return res.status(201).json({ sent: inserts.length });
  }
  return methodNotAllowed(res);
});
