import { handler, authorize, supabase, methodNotAllowed, managedEventIds, attachEventMetrics, domain } from '../server/helpers.js';

const dayKey = (iso) => new Date(iso).toISOString().slice(0, 10);

export default handler(async (req, res) => {
  if (req.method !== 'GET') return methodNotAllowed(res);
  const auth = await authorize(req, res, ['organizer', 'staff', 'admin']);
  if (!auth) return;
  let ids = await managedEventIds(auth.user, auth.profile);
  const { eventId } = req.query;
  if (eventId) {
    if (!ids.includes(eventId)) throw domain('FORBIDDEN', 'You are not authorized to view analytics for this event.', 403);
    ids = [eventId];
  }
  if (!ids.length) {
    return res.status(200).json({ totals: {}, perEvent: [], registrationTrend: [], attendanceTrend: [], statusBreakdown: [], capacityTrend: [], generatedAt: new Date().toISOString() });
  }
  const [{ data: rawEvents }, { data: regs }, { data: att }, { data: seats }] = await Promise.all([
    supabase.from('events').select('*').in('id', ids).limit(200),
    supabase.from('registrations').select('*').in('event_id', ids).limit(5000),
    supabase.from('attendance').select('*').in('event_id', ids).limit(5000),
    supabase.from('seat_reservations').select('event_id, seat_no').in('event_id', ids).limit(5000),
  ]);
  const events = await attachEventMetrics(rawEvents || []);
  const registrations = regs || [];
  const attendance = att || [];
  const confirmed = registrations.filter((r) => r.status === 'confirmed');
  const waitlisted = registrations.filter((r) => r.status === 'waitlisted');
  const cancelled = registrations.filter((r) => r.status === 'cancelled');
  const capacity = events.reduce((s, e) => s + Number(e.capacity || 0), 0);
  const totalAttendance = attendance.length;

  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - (13 - i));
    return d.toISOString().slice(0, 10);
  });
  const regTrend = days.map((d) => ({ date: d.slice(5), registrations: registrations.filter((r) => dayKey(r.created_at) === d).length }));
  const attTrend = days.map((d) => ({ date: d.slice(5), checkIns: attendance.filter((a) => dayKey(a.checked_in_at) === d).length }));
  const capTrend = events.map((e) => ({ name: e.name.slice(0, 18), capacity: Number(e.capacity), confirmed: e.confirmed_count, attended: e.attendance_count }));
  const statusBreakdown = [
    { name: 'Confirmed', value: confirmed.length },
    { name: 'Waitlisted', value: waitlisted.length },
    { name: 'Cancelled', value: cancelled.length },
    { name: 'Checked in', value: totalAttendance },
  ];
  const perEvent = events.map((e) => ({
    id: e.id, name: e.name, category: e.category, startsAt: e.starts_at, status: e.status,
    capacity: e.capacity, confirmed: e.confirmed_count, waitlisted: e.waitlist_count,
    cancelled: e.cancelled_count, attended: e.attendance_count,
    absent: Math.max(0, e.confirmed_count - e.attendance_count),
    attendanceRate: e.confirmed_count ? Math.round((e.attendance_count / e.confirmed_count) * 100) : 0,
    utilization: e.capacity ? Math.round((e.confirmed_count / e.capacity) * 100) : 0,
  }));
  return res.status(200).json({
    totals: {
      events: events.length, published: events.filter((e) => e.status === 'published').length,
      capacity, confirmed: confirmed.length, waitlisted: waitlisted.length, cancelled: cancelled.length,
      checkedIn: totalAttendance, absent: Math.max(0, confirmed.length - totalAttendance),
      attendanceRate: confirmed.length ? Math.round((totalAttendance / confirmed.length) * 100) : 0,
      utilization: capacity ? Math.round((confirmed.length / capacity) * 100) : 0,
      seatsHeld: (seats || []).length,
    },
    perEvent, registrationTrend: regTrend, attendanceTrend: attTrend,
    capacityTrend: capTrend, statusBreakdown, generatedAt: new Date().toISOString(),
  });
});
