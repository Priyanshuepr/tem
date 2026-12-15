import { handler, authorize, supabase, methodNotAllowed, loadEvent, canManageEvent, managedEventIds, attachEventMetrics, parseOrThrow, eventSchema, domain, audit, activity, actorOf, nowIso, uid, notify } from '../server/helpers.js';
import { eventRecipientIds } from '../server/registration.js';

const PUBLIC_FIELDS = '*';

function publicFilter(events, q) {
  const { category, from, to, state, search } = q;
  const needle = String(search || '').trim().toLowerCase();
  const now = Date.now();
  return events.filter((e) => {
    if (category && category !== 'all' && e.category !== category) return false;
    if (from && Date.parse(e.starts_at) < Date.parse(String(from))) return false;
    if (to && Date.parse(e.starts_at) > Date.parse(String(to)) + 86400000) return false;
    if (needle && !`${e.name} ${e.description} ${e.venue} ${e.category} ${e.organization || ''}`.toLowerCase().includes(needle)) return false;
    if (state && state !== 'all') {
      const full = e.remaining_seats <= 0;
      const open = now >= Date.parse(e.registration_opens_at) && now <= Date.parse(e.registration_closes_at);
      const ongoing = now >= Date.parse(e.starts_at) && now <= Date.parse(e.ends_at);
      const completed = now > Date.parse(e.ends_at);
      if (state === 'upcoming' && !(Date.parse(e.starts_at) > now)) return false;
      if (state === 'open' && !(open && !full)) return false;
      if (state === 'full' && !full) return false;
      if (state === 'ongoing' && !ongoing) return false;
      if (state === 'completed' && !completed) return false;
    }
    return true;
  });
}

export default handler(async (req, res) => {
  if (req.method === 'GET') {
    const { scope = 'public', id } = req.query;
    if (scope === 'single') {
      const event = await loadEvent(id);
      if (!event) throw domain('EVENT_NOT_FOUND', 'Event not found.', 404);
      if (event.status !== 'published' || event.visibility !== 'public') {
        const auth = await authorize(req, res);
        if (!auth || !(await canManageEvent(auth.profile, auth.user, event))) {
          throw domain('EVENT_NOT_FOUND', 'Event not found.', 404);
        }
      }
      const [withMetrics] = await attachEventMetrics(event);
      const { data: staff } = await supabase.from('event_staff').select('user_id, role').eq('event_id', id);
      return res.status(200).json({ ...withMetrics, staff: staff || [] });
    }
    if (scope === 'managed') {
      const auth = await authorize(req, res, ['organizer', 'staff', 'admin']);
      if (!auth) return;
      const ids = await managedEventIds(auth.user, auth.profile);
      if (!ids.length) return res.status(200).json([]);
      const { data, error } = await supabase.from('events').select(PUBLIC_FIELDS).in('id', ids).order('created_at', { ascending: false }).limit(200);
      if (error) throw error;
      return res.status(200).json(await attachEventMetrics(data || []));
    }
    const { data, error } = await supabase.from('events').select(PUBLIC_FIELDS)
      .eq('status', 'published').eq('visibility', 'public')
      .order('starts_at', { ascending: true }).limit(200);
    if (error) throw error;
    const withMetrics = await attachEventMetrics(data || []);
    return res.status(200).json(publicFilter(withMetrics, req.query));
  }

  if (req.method === 'POST') {
    const auth = await authorize(req, res, ['organizer', 'admin']);
    if (!auth) return;
    const body = parseOrThrow(eventSchema, req.body || {});
    const row = {
      ...body,
      id: uid(),
      organizer_id: auth.user.id, // trusted: never from the client
      organization: auth.profile.organization || auth.profile.full_name,
      created_at: nowIso(), updated_at: nowIso(),
      cover_url: body.cover_url || null,
      eligibility: body.eligibility || null,
      eligibility_domain: body.eligibility_domain || null,
      instructions: body.instructions || null,
      checkin_opens_at: body.checkin_opens_at || null,
      checkin_closes_at: body.checkin_closes_at || null,
    };
    const { data, error } = await supabase.from('events').insert(row).select('*').single();
    if (error) throw error;
    await activity(data.id, actorOf(auth.user, auth.profile), 'event_created', `Created "${data.name}" (capacity ${data.capacity})`);
    await audit(actorOf(auth.user, auth.profile), 'event.created', 'event', data.id, null, { status: data.status }, data.id);
    return res.status(201).json(data);
  }

  if (req.method === 'PUT') {
    const auth = await authorize(req, res, ['organizer', 'staff', 'admin']);
    if (!auth) return;
    const { id, action, ...input } = req.body || {};
    const event = await loadEvent(id);
    if (!event) throw domain('EVENT_NOT_FOUND', 'Event not found.', 404);
    if (!(await canManageEvent(auth.profile, auth.user, event))) throw domain('FORBIDDEN', 'You are not assigned to manage this event.', 403);
    const actor = actorOf(auth.user, auth.profile);

    if (action) {
      const allowed = ['publish', 'unpublish', 'cancel', 'complete'];
      if (!allowed.includes(action)) throw domain('VALIDATION_ERROR', 'Unknown event action.', 400);
      const next = { publish: 'published', unpublish: 'draft', cancel: 'cancelled', complete: 'completed' }[action];
      const { data, error } = await supabase.from('events').update({ status: next, updated_at: nowIso() }).eq('id', id).select('*').single();
      if (error) throw error;
      await activity(id, actor, `event_${action}`, `Event status changed to ${next}`);
      await audit(actor, `event.${action}`, 'event', id, null, { from: event.status, to: next }, id);
      const recipients = await eventRecipientIds(event, 'students');
      for (const rid of recipients) {
        await notify(rid, { title: `Event ${action === 'cancel' ? 'cancelled' : 'updated'}`, body: `${event.name} is now ${next}. Check your passes and schedule for details.`, type: 'event_change', eventId: id });
      }
      return res.status(200).json(data);
    }

    const merged = parseOrThrow(eventSchema, { ...event, ...input, id: undefined });
    const [metrics] = await attachEventMetrics(event);
    if (Number(merged.capacity) < Number(metrics.confirmed_count)) {
      throw domain('CAPACITY_BELOW_CONFIRMED', `Capacity cannot be reduced below ${metrics.confirmed_count} confirmed registrations.`, 409, { confirmed: metrics.confirmed_count });
    }
    const { data, error } = await supabase.from('events').update({ ...merged, updated_at: nowIso() }).eq('id', id).select('*').single();
    if (error) throw error;
    await activity(id, actor, 'event_updated', `Updated event details for "${event.name}"`);
    await audit(actor, 'event.updated', 'event', id, null, { changed: Object.keys(input || {}) }, id);
    const recipients = await eventRecipientIds(event, 'students');
    for (const rid of recipients) {
      await notify(rid, { title: 'Event details updated', body: `${event.name} has updated details. Please review the schedule, venue and rules.`, type: 'event_change', eventId: id });
    }
    return res.status(200).json(data);
  }
  return methodNotAllowed(res);
});
