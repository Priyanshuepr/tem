import { handler, authorize, supabase, methodNotAllowed, loadEvent, canManageEvent, domain, audit, actorOf, notify, nowIso } from '../server/helpers.js';
import { buildToken, hashToken, activePassFor, issuePass } from '../server/qr.js';

/** Raw tokens are returned ONLY to the pass owner. Organizers see metadata only. */
export default handler(async (req, res) => {
  const auth = await authorize(req, res);
  if (!auth) return;
  const { user, profile } = auth;

  if (req.method === 'GET') {
    const { registrationId, mine } = req.query;
    if (mine === '1') {
      const { data: regs, error } = await supabase.from('registrations').select('*')
        .eq('student_id', user.id).eq('status', 'confirmed').order('created_at', { ascending: false }).limit(200);
      if (error) throw error;
      const ids = [...new Set((regs || []).map((r) => r.event_id))];
      const { data: events } = ids.length ? await supabase.from('events').select('*').in('id', ids) : { data: [] };
      const emap = new Map((events || []).map((e) => [e.id, e]));
      const out = [];
      for (const reg of regs || []) {
        const pass = await activePassFor(reg.id);
        if (!pass) continue;
        out.push({
          registration: reg, event: emap.get(reg.event_id) || null,
          token: await buildToken(reg.id, Number(reg.pass_version || 1)),
          pass: { version: pass.version, created_at: pass.created_at, status: pass.status },
        });
      }
      return res.status(200).json(out);
    }
    if (!registrationId) throw domain('VALIDATION_ERROR', 'registrationId is required.', 400);
    const { data: reg } = await supabase.from('registrations').select('*').eq('id', registrationId).maybeSingle();
    if (!reg) throw domain('NOT_FOUND', 'Registration not found.', 404);
    const event = await loadEvent(reg.event_id);
    const isOwner = reg.student_id === user.id;
    const isManager = await canManageEvent(profile, user, event);
    if (!isOwner && !isManager) throw domain('FORBIDDEN', 'You cannot view this pass.', 403);
    const pass = await activePassFor(reg.id);
    return res.status(200).json({
      registration: reg, event,
      pass: pass ? { version: pass.version, created_at: pass.created_at, status: pass.status, revoked_at: pass.revoked_at } : null,
      token: isOwner && pass && reg.status === 'confirmed' ? await buildToken(reg.id, Number(reg.pass_version || 1)) : null,
    });
  }

  if (req.method === 'POST') {
    const { registrationId } = req.body || {};
    if (!registrationId) throw domain('VALIDATION_ERROR', 'registrationId is required.', 400);
    const { data: reg } = await supabase.from('registrations').select('*').eq('id', registrationId).maybeSingle();
    if (!reg) throw domain('NOT_FOUND', 'Registration not found.', 404);
    const event = await loadEvent(reg.event_id);
    const isOwner = reg.student_id === user.id;
    const isManager = await canManageEvent(profile, user, event);
    if (!isOwner && !isManager) throw domain('FORBIDDEN', 'You cannot reissue this pass.', 403);
    if (reg.status !== 'confirmed') throw domain('PASS_NOT_ACTIVE', 'Only confirmed registrations have QR passes.', 409);
    const version = Number(reg.pass_version || 1) + 1;
    await supabase.from('registrations').update({ pass_version: version }).eq('id', reg.id);
    const issued = await issuePass({ ...reg, pass_version: version }, event, { revokeExisting: true });
    await audit(actorOf(user, profile), 'pass.reissued', 'qr_pass', reg.id, 'old token permanently invalidated', { version }, event.id);
    await notify(reg.student_id, { title: 'QR pass reissued', body: `A new QR pass was issued for ${event.name}. Your previous pass no longer works.`, type: 'pass', eventId: event.id });
    return res.status(200).json({
      version,
      token: isOwner ? issued.token : null,
      message: isOwner ? 'New pass issued.' : 'New pass issued and delivered to the participant.',
      tokenHashVerified: hashToken(issued.token) === issued.token_hash,
    });
  }

  if (req.method === 'PUT') {
    const { registrationId, reason } = req.body || {};
    const auth2 = await authorize(req, res, ['organizer', 'staff', 'admin']);
    if (!auth2) return;
    if (!registrationId || !reason || String(reason).trim().length < 5) throw domain('VALIDATION_ERROR', 'A revocation reason of at least 5 characters is required.', 400);
    const { data: reg } = await supabase.from('registrations').select('*').eq('id', registrationId).maybeSingle();
    if (!reg) throw domain('NOT_FOUND', 'Registration not found.', 404);
    const event = await loadEvent(reg.event_id);
    if (!(await canManageEvent(auth2.profile, auth2.user, event))) throw domain('FORBIDDEN', 'Not authorized.', 403);
    const { error } = await supabase.from('qr_passes').update({ status: 'revoked', revoked_at: nowIso(), revoked_reason: reason })
      .eq('registration_id', registrationId).eq('status', 'active');
    if (error) throw error;
    await audit(actorOf(auth2.user, auth2.profile), 'pass.revoked', 'qr_pass', registrationId, reason, {}, event.id);
    await notify(reg.student_id, { title: 'QR pass revoked', body: `Your pass for ${event.name} was revoked. Contact the organizer.`, type: 'pass', eventId: event.id });
    return res.status(200).json({ ok: true });
  }
  return methodNotAllowed(res);
});
