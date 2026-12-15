import { handler, authorize, supabase, methodNotAllowed, loadEvent, canManageEvent, domain, audit, actorOf, activity, notify, nowIso } from '../server/helpers.js';

export default handler(async (req, res) => {
  const auth = await authorize(req, res, ['organizer', 'staff', 'admin']);
  if (!auth) return;
  const { user, profile } = auth;

  if (req.method === 'GET') {
    const { eventId } = req.query;
    if (!eventId) throw domain('VALIDATION_ERROR', 'eventId is required.', 400);
    const event = await loadEvent(eventId);
    if (!event) throw domain('EVENT_NOT_FOUND', 'Event not found.', 404);
    if (!(await canManageEvent(profile, user, event))) throw domain('FORBIDDEN', 'Not authorized for this event.', 403);
    const [{ data: regs }, { data: att }, { data: logs }] = await Promise.all([
      supabase.from('registrations').select('*').eq('event_id', eventId).order('created_at', { ascending: false }).limit(1000),
      supabase.from('attendance').select('*').eq('event_id', eventId).limit(1000),
      supabase.from('audit_logs').select('*').eq('event_id', eventId).in('action', ['attendance.corrected.add', 'attendance.corrected.remove']).order('created_at', { ascending: false }).limit(50),
    ]);
    const amap = new Map((att || []).map((a) => [a.registration_id, a]));
    return res.status(200).json({
      event,
      participants: (regs || []).filter((r) => r.status !== 'cancelled').map((r) => ({ ...r, attendance: amap.get(r.id) || null })),
      corrections: logs || [],
    });
  }

  if (req.method === 'POST') {
    const { eventId, registrationId, action, reason } = req.body || {};
    if (!eventId || !registrationId || !['add', 'remove'].includes(action)) throw domain('VALIDATION_ERROR', 'eventId, registrationId and a valid action are required.', 400);
    if (!reason || String(reason).trim().length < 8) throw domain('VALIDATION_ERROR', 'A correction reason of at least 8 characters is required for the audit log.', 400);
    const event = await loadEvent(eventId);
    if (!(await canManageEvent(profile, user, event))) throw domain('FORBIDDEN', 'You do not have permission to correct attendance here.', 403);
    const { data: reg } = await supabase.from('registrations').select('*').eq('id', registrationId).eq('event_id', eventId).maybeSingle();
    if (!reg) throw domain('NOT_FOUND', 'Registration not found for this event.', 404);
    const actor = actorOf(user, profile);
    if (action === 'add') {
      const { error } = await supabase.from('attendance').insert({
        id: reg.id, event_id: eventId, registration_id: reg.id, student_id: reg.student_id,
        student_name: reg.student_name, registration_code: reg.reg_code, checked_in_at: nowIso(),
        scanner_id: user.id, scanner_name: actor.name, device_label: 'manual-correction', method: 'manual',
        correction_reason: String(reason), corrected_by: actor.name, corrected_at: nowIso(),
      });
      if (error?.code === '23505') throw domain('DUPLICATE_ENTRY', 'Attendance already exists for this registration.', 409);
      if (error) throw error;
    } else {
      const { data: prior } = await supabase.from('attendance').select('*').eq('id', reg.id).maybeSingle();
      if (!prior) throw domain('NOT_FOUND', 'No attendance record to remove.', 404);
      const { error } = await supabase.from('attendance').delete().eq('id', reg.id);
      if (error) throw error;
      await audit(actor, 'attendance.corrected.remove', 'attendance', reg.id, String(reason), { prior }, eventId);
      await activity(eventId, actor, 'attendance_corrected', `Removed attendance for ${reg.student_name}: ${reason}`);
      await notify(reg.student_id, { title: 'Attendance corrected', body: `An organizer corrected your attendance for ${event.name}.`, type: 'attendance', eventId });
      return res.status(200).json({ ok: true, action });
    }
    await audit(actor, 'attendance.corrected.add', 'attendance', reg.id, String(reason), { registrationCode: reg.reg_code }, eventId);
    await activity(eventId, actor, 'attendance_corrected', `Added attendance for ${reg.student_name}: ${reason}`);
    await notify(reg.student_id, { title: 'Attendance corrected', body: `An organizer recorded your attendance for ${event.name}.`, type: 'attendance', eventId });
    return res.status(200).json({ ok: true, action });
  }
  return methodNotAllowed(res);
});
