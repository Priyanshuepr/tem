import { handler, authorize, supabase, methodNotAllowed, loadEvent, canScanEvent, domain, rateLimit, audit, activity, actorOf, notify, nowIso, uid } from '../server/helpers.js';
import { hashToken, activePassFor } from '../server/qr.js';

async function logScan(payload) {
  const { error } = await supabase.from('scan_logs').insert({ id: uid(), created_at: nowIso(), ...payload });
  if (error) console.error('[eventora] scan log failed:', error.message);
}

function outcome(res, status, payload) { return res.status(status).json(payload); }

export default handler(async (req, res) => {
  const auth = await authorize(req, res, ['organizer', 'staff', 'admin']);
  if (!auth) return;
  const { user, profile } = auth;
  const actor = actorOf(user, profile);

  if (req.method === 'GET') {
    const { eventId } = req.query;
    if (!eventId) throw domain('VALIDATION_ERROR', 'eventId is required.', 400);
    const event = await loadEvent(eventId);
    if (!event) throw domain('EVENT_NOT_FOUND', 'Event not found.', 404);
    if (!(await canScanEvent(profile, user, event))) throw domain('FORBIDDEN', 'You are not assigned to scan this event.', 403);
    const [{ data: logs }, confirmed, checked] = await Promise.all([
      supabase.from('scan_logs').select('*').eq('event_id', eventId).order('created_at', { ascending: false }).limit(30),
      supabase.from('registrations').select('id', { count: 'exact', head: true }).eq('event_id', eventId).eq('status', 'confirmed'),
      supabase.from('attendance').select('id', { count: 'exact', head: true }).eq('event_id', eventId),
    ]);
    return res.status(200).json({
      event, logs: logs || [],
      metrics: { confirmed: confirmed.count || 0, checkedIn: checked.count || 0, capacity: event.capacity },
    });
  }

  if (req.method !== 'POST') return methodNotAllowed(res);

  const { eventId, token, regCode, deviceLabel, reason } = req.body || {};
  if (!eventId) throw domain('VALIDATION_ERROR', 'Select an event before scanning.', 400);
  if (!token && !regCode) throw domain('VALIDATION_ERROR', 'A QR token or manual registration ID is required.', 400);
  if (!(await rateLimit(`scan:${user.id}`, 90, 60))) throw domain('RATE_LIMITED', 'Scan rate limit reached. Please wait a moment.', 429);

  const event = await loadEvent(eventId);
  if (!event) throw domain('EVENT_NOT_FOUND', 'Event not found.', 404);
  if (!(await canScanEvent(profile, user, event))) {
    await logScan({ event_id: eventId, scanner_id: user.id, outcome: 'FORBIDDEN', detail: 'Scanner not assigned to this event', registration_id: null });
    return outcome(res, 403, { outcome: 'FORBIDDEN', code: 'NOT_AUTHORIZED', message: 'You are not assigned to scan this event.' });
  }

  const reject = async (code, message, detail, registrationId = null) => {
    await logScan({ event_id: eventId, scanner_id: user.id, outcome: code, detail, registration_id: registrationId });
    return { outcome: code === 'CHECKIN_UNAVAILABLE' ? 'CHECK-IN UNAVAILABLE' : 'ENTRY REJECTED', code, message, eventName: event.name };
  };

  // Resolve the credential first so wrong-event / revoked / cancelled passes
  // are reported accurately instead of being masked by a closed check-in window.
  let reg = null;
  if (token) {
    const token_hash = hashToken(token);
    const { data: pass, error: passError } = await supabase.from('qr_passes').select('*').eq('token_hash', token_hash).maybeSingle();
    if (passError) throw passError;
    if (!pass || pass.status !== 'active') {
      return outcome(res, 200, await reject('INVALID_PASS', 'INVALID OR REVOKED PASS. This QR code cannot be used for entry.', 'token hash not found or revoked'));
    }
    const { data: found, error: regError } = await supabase.from('registrations').select('*').eq('id', pass.registration_id).maybeSingle();
    if (regError) throw regError;
    if (!found) return outcome(res, 200, await reject('INVALID_PASS', 'Registration for this pass no longer exists.', 'orphan pass', pass.registration_id));
    if (found.event_id !== eventId) {
      return outcome(res, 200, await reject('WRONG_EVENT', `WRONG EVENT. This pass belongs to a different event (${found.reg_code}).`, `pass event ${found.event_id} != ${eventId}`, found.id));
    }
    if (found.status === 'cancelled') {
      return outcome(res, 200, await reject('CANCELLED_PASS', 'CANCELLED REGISTRATION. This pass was invalidated.', 'registration cancelled', found.id));
    }
    if (found.status !== 'confirmed') {
      return outcome(res, 200, await reject('INVALID_PASS', 'This registration is waitlisted and has no valid entry pass.', `status ${found.status}`, found.id));
    }
    // Version binding: a reissued pass must invalidate the older token.
    const current = await activePassFor(found.id);
    if (!current || current.token_hash !== pass.token_hash || Number(current.version) !== Number(found.pass_version)) {
      return outcome(res, 200, await reject('REVOKED_PASS', 'REVOKED PASS. A newer QR pass has been issued for this registration.', 'version mismatch', found.id));
    }
    reg = found;
  } else {
    if (!reason || String(reason).trim().length < 5) {
      return outcome(res, 400, { outcome: 'ENTRY REJECTED', code: 'MANUAL_REASON_REQUIRED', message: 'Manual check-in requires an auditable reason.' });
    }
    const { data: found } = await supabase.from('registrations').select('*').eq('reg_code', String(regCode).trim().toUpperCase()).eq('event_id', eventId).maybeSingle();
    if (!found) return outcome(res, 200, await reject('INVALID_PASS', 'No registration with that ID exists for this event.', 'manual lookup miss'));
    if (found.status !== 'confirmed') return outcome(res, 200, await reject('INVALID_PASS', 'That registration is not confirmed.', `manual status ${found.status}`, found.id));
    reg = found;
  }

  // Check-in policy is evaluated before any attendance write.
  if (event.status === 'cancelled' || event.status === 'draft') {
    return outcome(res, 200, await reject('CHECKIN_UNAVAILABLE', `Check-in is unavailable: this event is ${event.status}.`, `event status ${event.status}`, reg.id));
  }
  if (!event.checkin_enabled) {
    return outcome(res, 200, await reject('CHECKIN_UNAVAILABLE', 'Check-in is disabled for this event by the organizer.', 'checkin_enabled=false', reg.id));
  }
  const now = Date.now();
  if (event.checkin_opens_at && now < Date.parse(event.checkin_opens_at)) {
    return outcome(res, 200, await reject('CHECKIN_UNAVAILABLE', `Check-in opens at ${new Date(event.checkin_opens_at).toLocaleString()}.`, 'before checkin window', reg.id));
  }
  if (event.checkin_closes_at && now > Date.parse(event.checkin_closes_at)) {
    return outcome(res, 200, await reject('CHECKIN_UNAVAILABLE', 'The check-in window has closed.', 'after checkin window', reg.id));
  }

  // One attendance row per registration, enforced by PRIMARY KEY. Two gates
  // scanning at the same instant: exactly one INSERT succeeds.
  const record = {
    id: reg.id, event_id: eventId, registration_id: reg.id,
    student_id: reg.student_id, student_name: reg.student_name,
    registration_code: reg.reg_code, checked_in_at: nowIso(),
    scanner_id: user.id, scanner_name: actor.name,
    device_label: String(deviceLabel || 'web-scanner').slice(0, 120),
    method: token ? 'qr' : 'manual', correction_reason: token ? null : String(reason),
    corrected_by: null, corrected_at: null,
  };
  const { error: insertError } = await supabase.from('attendance').insert(record);
  if (insertError) {
    if (insertError.code === '23505') {
      const { data: prior } = await supabase.from('attendance').select('*').eq('id', reg.id).maybeSingle();
      await logScan({ event_id: eventId, scanner_id: user.id, outcome: 'DUPLICATE_ENTRY', detail: `Duplicate scan of ${reg.reg_code}`, registration_id: reg.id });
      return outcome(res, 200, {
        outcome: 'DUPLICATE ENTRY', code: 'DUPLICATE_ENTRY',
        message: 'DUPLICATE ENTRY — this pass was already used. No new attendance record was created.',
        participant: reg.student_name, registrationCode: reg.reg_code, eventName: event.name,
        originalTimestamp: prior?.checked_in_at || null,
        originalScanner: prior?.scanner_name || null,
      });
    }
    throw insertError; // 500 OPERATIONAL_ERROR, no attendance, no false success
  }

  await logScan({ event_id: eventId, scanner_id: user.id, outcome: 'ENTRY_APPROVED', detail: `${reg.reg_code} via ${record.method}`, registration_id: reg.id });
  await activity(eventId, actor, 'check_in', `${reg.student_name} checked in (${reg.reg_code})`);
  await audit(actor, 'attendance.check_in', 'attendance', reg.id, null, { method: record.method, device: record.device_label }, eventId);
  await notify(reg.student_id, {
    title: 'Attendance recorded',
    body: `You were checked in to ${event.name} at ${new Date(record.checked_in_at).toLocaleString()}.`,
    type: 'attendance', eventId,
  });
  return outcome(res, 200, {
    outcome: 'ENTRY APPROVED', code: 'ENTRY_APPROVED',
    message: 'ENTRY APPROVED — attendance recorded exactly once.',
    participant: reg.student_name, registrationCode: reg.reg_code,
    eventName: event.name, venue: event.venue, timestamp: record.checked_in_at,
    method: record.method, scanner: actor.name,
  });
});
