import { handler, authorize, supabase, methodNotAllowed, managedEventIds, domain, audit, actorOf } from '../server/helpers.js';

const COLUMNS = {
  registrations: ['Registration ID', 'Participant', 'Email', 'Event', 'Status', 'Seat', 'Registered At', 'Cancelled At'],
  attendance: ['Registration ID', 'Participant', 'Event', 'Checked In At', 'Method', 'Scanner / Staff', 'Device', 'Correction Reason'],
  events: ['Event', 'Category', 'Status', 'Venue', 'Starts', 'Ends', 'Capacity', 'Confirmed', 'Checked In', 'Attendance %'],
  participants: ['Participant', 'Email', 'Event', 'Registration ID', 'Status', 'Attendance', 'Checked In At'],
};

export default handler(async (req, res) => {
  if (req.method !== 'GET') return methodNotAllowed(res);
  const auth = await authorize(req, res, ['organizer', 'staff', 'admin']);
  if (!auth) return;
  const { type = 'registrations', eventId, from, to } = req.query;
  if (!COLUMNS[type]) throw domain('VALIDATION_ERROR', 'Unknown report type.', 400);
  let ids = await managedEventIds(auth.user, auth.profile);
  if (eventId) {
    if (!ids.includes(eventId)) throw domain('FORBIDDEN', 'You are not authorized to export this event.', 403);
    ids = [eventId];
  }
  if (!ids.length) return res.status(200).json({ columns: COLUMNS[type], rows: [], meta: { count: 0 } });

  const [{ data: events }, { data: regs }, { data: att }] = await Promise.all([
    supabase.from('events').select('*').in('id', ids).limit(200),
    supabase.from('registrations').select('*').in('event_id', ids).limit(5000),
    supabase.from('attendance').select('*').in('event_id', ids).limit(5000),
  ]);
  const emap = new Map((events || []).map((e) => [e.id, e]));
  const amap = new Map((att || []).map((a) => [a.registration_id, a]));
  const inRange = (iso) => {
    if (!iso) return true;
    const t = Date.parse(iso);
    if (from && t < Date.parse(String(from))) return false;
    if (to && t > Date.parse(String(to)) + 86400000) return false;
    return true;
  };
  let rows = [];
  if (type === 'registrations') {
    rows = (regs || []).filter((r) => inRange(r.created_at)).map((r) => [
      r.reg_code, r.student_name, r.student_email, emap.get(r.event_id)?.name || r.event_id,
      r.status, r.seat_no ?? '', r.created_at, r.cancelled_at || '',
    ]);
  } else if (type === 'attendance') {
    rows = (att || []).filter((a) => inRange(a.checked_in_at)).map((a) => [
      a.registration_code, a.student_name, emap.get(a.event_id)?.name || a.event_id,
      a.checked_in_at, a.method, a.scanner_name, a.device_label, a.correction_reason || '',
    ]);
  } else if (type === 'events') {
    rows = (events || []).filter((e) => inRange(e.starts_at)).map((e) => {
      const confirmed = (regs || []).filter((r) => r.event_id === e.id && r.status === 'confirmed').length;
      const checked = (att || []).filter((a) => a.event_id === e.id).length;
      return [e.name, e.category, e.status, e.venue, e.starts_at, e.ends_at, e.capacity, confirmed, checked, `${confirmed ? Math.round((checked / confirmed) * 100) : 0}%`];
    });
  } else {
    rows = (regs || []).filter((r) => r.status !== 'cancelled' && inRange(r.created_at)).map((r) => {
      const a = amap.get(r.id);
      return [r.student_name, r.student_email, emap.get(r.event_id)?.name || r.event_id, r.reg_code, r.status, a ? 'Present' : 'Absent', a?.checked_in_at || ''];
    });
  }
  await audit(actorOf(auth.user, auth.profile), 'report.exported', 'report', type, null, { eventId: eventId || 'all', count: rows.length });
  return res.status(200).json({
    columns: COLUMNS[type], rows,
    meta: { type, count: rows.length, eventFilter: eventId || 'all', from: from || null, to: to || null, generatedAt: new Date().toISOString() },
  });
});
