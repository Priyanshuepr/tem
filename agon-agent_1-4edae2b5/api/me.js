import { z } from 'zod';
import { handler, authorize, supabase, methodNotAllowed, parseOrThrow, profileSchema, audit, actorOf, notify } from '../server/helpers.js';

export default handler(async (req, res) => {
  const auth = await authorize(req, res);
  if (!auth) return;
  const { user, profile } = auth;

  if (req.method === 'GET') {
    const [{ data: request }, { data: membership }, regCount, attCount, passCount, notifCount] = await Promise.all([
      supabase.from('organizer_requests').select('*').eq('id', user.id).maybeSingle(),
      supabase.from('organizer_memberships').select('*').eq('user_id', user.id).maybeSingle(),
      supabase.from('registrations').select('id', { count: 'exact', head: true }).eq('student_id', user.id).neq('status', 'cancelled'),
      supabase.from('attendance').select('id', { count: 'exact', head: true }).eq('student_id', user.id),
      supabase.from('registrations').select('id', { count: 'exact', head: true }).eq('student_id', user.id).eq('status', 'confirmed'),
      supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('is_read', false),
    ]);
    return res.status(200).json({
      user: { id: user.id, email: user.email, emailVerified: Boolean(user.email_confirmed_at) },
      profile,
      organizerRequest: request || null,
      membership: membership || null,
      counts: {
        registrations: regCount.count || 0,
        confirmedPasses: passCount.count || 0,
        attended: attCount.count || 0,
        unreadNotifications: notifCount.count || 0,
      },
    });
  }

  if (req.method === 'POST') {
    const body = parseOrThrow(profileSchema, req.body || {});
    // Role is NEVER taken from the request. Only the DB may grant organizer/admin.
    const { error } = await supabase.from('profiles').update({
      full_name: body.full_name, organization: body.organization || null,
    }).eq('id', user.id);
    if (error) throw error;
    if (body.requested_role === 'organizer' && profile.role === 'student') {
      await supabase.from('organizer_requests').upsert({
        id: user.id, user_id: user.id, email: user.email, full_name: body.full_name,
        organization: body.organization || null, status: 'pending',
        reviewed_by: null, reviewed_at: null, created_at: new Date().toISOString(),
      }, { onConflict: 'id' });
      await notify(user.id, { title: 'Organizer access pending', body: 'Your organizer request was submitted for administrator approval. You can use the student portal while you wait.', type: 'account' });
    }
    await audit(actorOf(user, profile), 'profile.updated', 'profile', user.id, body.requested_role === 'organizer' ? 'organizer access requested' : null, { requested_role: body.requested_role });
    const { data: fresh } = await supabase.from('profiles').select('*').eq('id', user.id).single();
    return res.status(200).json({ profile: fresh });
  }
  return methodNotAllowed(res);
});
