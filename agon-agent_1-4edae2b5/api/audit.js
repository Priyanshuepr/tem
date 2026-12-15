import { handler, authorize, supabase, methodNotAllowed, managedEventIds } from '../server/helpers.js';

export default handler(async (req, res) => {
  if (req.method !== 'GET') return methodNotAllowed(res);
  const auth = await authorize(req, res, ['organizer', 'staff', 'admin']);
  if (!auth) return;
  const { eventId } = req.query;
  let query = supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(200);
  if (eventId) {
    const ids = await managedEventIds(auth.user, auth.profile);
    if (!ids.includes(eventId)) return res.status(403).json({ error: 'Not authorized for this event.', code: 'FORBIDDEN' });
    query = query.eq('event_id', eventId);
  } else if (auth.profile.role !== 'admin') {
    const ids = await managedEventIds(auth.user, auth.profile);
    query = ids.length ? query.in('event_id', ids) : query.eq('event_id', '00000000-0000-0000-0000-000000000000');
  }
  const { data, error } = await query;
  if (error) throw error;
  return res.status(200).json(data || []);
});
