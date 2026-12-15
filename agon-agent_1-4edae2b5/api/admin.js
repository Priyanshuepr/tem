import { handler, authorize, supabase, methodNotAllowed, audit, actorOf, notify, domain } from '../server/helpers.js';

export default handler(async (req, res) => {
  const auth = await authorize(req, res, ['admin']);
  if (!auth) return;
  const { user, profile } = auth;

  if (req.method === 'GET') {
    const [{ data: requests }, profiles, events, registrations, attendance, passes] = await Promise.all([
      supabase.from('organizer_requests').select('*').order('created_at', { ascending: false }).limit(100),
      supabase.from('profiles').select('id', { count: 'exact', head: true }),
      supabase.from('events').select('id', { count: 'exact', head: true }),
      supabase.from('registrations').select('id', { count: 'exact', head: true }),
      supabase.from('attendance').select('id', { count: 'exact', head: true }),
      supabase.from('qr_passes').select('token_hash', { count: 'exact', head: true }),
    ]);
    return res.status(200).json({
      requests: requests || [],
      totals: {
        profiles: profiles.count || 0, events: events.count || 0,
        registrations: registrations.count || 0, attendance: attendance.count || 0, passes: passes.count || 0,
        pendingOrganizers: (requests || []).filter((r) => r.status === 'pending').length,
      },
    });
  }

  if (req.method === 'POST') {
    const { requestId, action } = req.body || {};
    if (!requestId || !['approve', 'reject'].includes(action)) throw domain('VALIDATION_ERROR', 'A request id and approve/reject action are required.', 400);
    const { data: request } = await supabase.from('organizer_requests').select('*').eq('id', requestId).maybeSingle();
    if (!request) throw domain('NOT_FOUND', 'Organizer request not found.', 404);
    if (request.status !== 'pending') throw domain('ALREADY_REVIEWED', 'This request has already been reviewed.', 409);
    const now = new Date().toISOString();
    await supabase.from('organizer_requests').update({
      status: action === 'approve' ? 'approved' : 'rejected', reviewed_by: user.id, reviewed_at: now,
    }).eq('id', requestId);
    if (action === 'approve') {
      await supabase.from('profiles').update({ role: 'organizer', status: 'active', organization: request.organization })
        .eq('id', request.user_id);
      await supabase.from('organizer_memberships').upsert({
        id: request.user_id, user_id: request.user_id, organization: request.organization,
        status: 'approved', approved_by: user.id, created_at: now,
      }, { onConflict: 'id' });
      await notify(request.user_id, { title: 'Organizer access approved', body: 'Your organizer account is approved. You can now create and publish events.', type: 'account' });
    } else {
      await notify(request.user_id, { title: 'Organizer request declined', body: 'Your organizer access request was not approved. Contact an administrator for details.', type: 'account' });
    }
    await audit(actorOf(user, profile), `organizer_request.${action}`, 'organizer_request', requestId, null, { email: request.email });
    return res.status(200).json({ ok: true, action });
  }
  return methodNotAllowed(res);
});
