import crypto from 'node:crypto';
import {
  supabase, domain, nowIso, loadEvent, notify, activity, audit, actorOf, attachEventMetrics,
} from './helpers.js';
import { issuePass } from './qr.js';

/**
 * Atomic seat reservation without a separate "check then write" race.
 * Each seat is a row whose PRIMARY KEY is `${eventId}:${seatNo}`. Postgres
 * rejects a second claim of the same seat with 23505, so concurrent requests
 * can never both own one seat, and seatNo is always <= capacity.
 */
export async function claimSeat(eventId, capacity, registrationId) {
  const max = Math.min(Number(capacity) || 0, 100000);
  if (max <= 0) return null;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const { data: taken, error: readError } = await supabase
      .from('seat_reservations').select('seat_no').like('id', `${eventId}:%`).limit(max);
    if (readError) throw readError;
    const used = new Set((taken || []).map((r) => Number(r.seat_no)));
    let conflict = false;
    for (let n = 1; n <= max; n += 1) {
      if (used.has(n)) continue;
      const { error } = await supabase.from('seat_reservations').insert({
        id: `${eventId}:${n}`, event_id: eventId, seat_no: n,
        registration_id: registrationId, created_at: nowIso(),
      });
      if (!error) return n;
      if (error.code === '23505') { conflict = true; break; }
      throw error;
    }
    if (!conflict) return null; // every seat is taken
  }
  return null;
}

async function reserveRegCode() {
  for (let i = 0; i < 8; i += 1) {
    const code = `EVT-${new Date().getFullYear()}-${crypto.randomBytes(5).toString('hex').toUpperCase().slice(0, 6)}`;
    const { error } = await supabase.from('reg_code_reservations').insert({ id: code, created_at: nowIso() });
    if (!error) return code;
    if (error.code !== '23505') throw error;
  }
  throw new Error('Could not allocate a unique registration ID');
}

function checkEligibility(event, user) {
  const domainName = (event.eligibility_domain || '').replace(/^@/, '').trim().toLowerCase();
  if (!domainName) return;
  const email = String(user.email || '').toLowerCase();
  if (!email.endsWith(`@${domainName}`)) {
    throw domain('NOT_ELIGIBLE', `This event is restricted to ${domainName} email addresses.`, 403);
  }
}

export async function registerForEvent(eventId, user, profile) {
  const event = await loadEvent(eventId);
  if (!event) throw domain('EVENT_NOT_FOUND', 'This event does not exist.', 404);
  if (event.status !== 'published') throw domain('EVENT_NOT_PUBLISHED', 'This event is not open for registration.', 409);
  const now = Date.now();
  if (now < Date.parse(event.registration_opens_at)) throw domain('REGISTRATION_NOT_OPEN', 'Registration has not opened yet.', 409);
  if (now > Date.parse(event.registration_closes_at)) throw domain('REGISTRATION_CLOSED', 'The registration deadline has passed.', 409);
  checkEligibility(event, user);

  const regId = `${eventId}:${user.id}`;
  const { data: existing, error: existingError } = await supabase
    .from('registrations').select('*').eq('id', regId).maybeSingle();
  if (existingError) throw existingError;
  if (existing && ['confirmed', 'waitlisted'].includes(existing.status)) {
    throw domain('DUPLICATE_REGISTRATION', 'You already have a registration for this event.', 409, { registrationId: regId, status: existing.status });
  }

  // Step 1: create/restore the registration row in a pending state (FK-safe).
  const regCode = existing?.reg_code || (await reserveRegCode());
  const nextVersion = Number(existing?.pass_version || 0) + 1;
  const row = {
    id: regId, reg_code: regCode, event_id: eventId, student_id: user.id,
    student_name: profile.full_name || user.email, student_email: user.email,
    status: 'pending', seat_no: null, pass_version: nextVersion,
    created_at: existing?.created_at || nowIso(), cancelled_at: null,
    cancellation_reason: null, waitlisted_at: null,
  };
  const { error: upsertError } = await supabase.from('registrations').upsert(row, { onConflict: 'id' });
  if (upsertError) throw upsertError;

  // Step 2: atomically reserve a physical seat.
  let seat = null;
  try { seat = await claimSeat(eventId, event.capacity, regId); }
  catch (e) { throw new Error(`Seat reservation failed: ${e.message}`); }

  // Step 3: no seat -> waitlist, or roll back the pending row and reject.
  if (seat === null) {
    if (event.waitlist_enabled) {
      const { data: waiting, error: waitError } = await supabase.from('registrations')
        .update({ status: 'waitlisted', waitlisted_at: nowIso() }).eq('id', regId).select('*').single();
      if (waitError) throw waitError;
      await notify(user.id, {
        title: 'Added to waitlist',
        body: `${event.name} is at capacity. You are in the waitlist queue and will be notified if a seat opens.`,
        type: 'waitlist', eventId,
      });
      await activity(eventId, actorOf(user, profile), 'waitlist_joined', `${row.student_name} joined the waitlist (${regCode})`);
      return { ...waiting, event_name: event.name, waitlist: true };
    }
    if (!existing) await supabase.from('registrations').delete().eq('id', regId);
    else await supabase.from('registrations').update({ status: 'cancelled', cancelled_at: nowIso() }).eq('id', regId);
    throw domain('EVENT_FULL', 'This event has reached capacity and has no waitlist.', 409, { capacity: event.capacity });
  }

  // Step 4: confirm + issue pass. Compensate on failure so no ghost seat remains.
  try {
    const { data: confirmed, error: confirmError } = await supabase.from('registrations')
      .update({ status: 'confirmed', seat_no: seat, pass_version: nextVersion, waitlisted_at: null })
      .eq('id', regId).select('*').single();
    if (confirmError) throw confirmError;
    await issuePass({ ...confirmed }, event, { revokeExisting: true });
    await notify(user.id, {
      title: 'Registration confirmed',
      body: `Your seat for ${event.name} is confirmed. Pass ${regCode} and your QR ticket are ready.`,
      type: 'registration', eventId,
    });
    await activity(eventId, actorOf(user, profile), 'registration_confirmed', `${row.student_name} registered (${regCode}, seat ${seat})`);
    const [metrics] = await attachEventMetrics(event);
    if (metrics && metrics.confirmed_count === Number(event.capacity)) {
      const owners = await eventRecipientIds(event, 'organizer');
      for (const id of owners) await notify(id, { title: 'Capacity reached', body: `${event.name} is now full at ${event.capacity} confirmed registrations.`, type: 'capacity', eventId });
    }
    return { ...confirmed, event_name: event.name, waitlist: false };
  } catch (err) {
    await supabase.from('seat_reservations').delete().eq('id', `${eventId}:${seat}`);
    await supabase.from('qr_passes').delete().eq('registration_id', regId);
    if (!existing) await supabase.from('registrations').delete().eq('id', regId);
    throw new Error(`Could not complete registration, seat released: ${err.message}`);
  }
}

export async function eventRecipientIds(event, kind = 'students') {
  if (kind === 'organizer') {
    const { data } = await supabase.from('event_staff').select('user_id').eq('event_id', event.id);
    return [event.organizer_id, ...(data || []).map((s) => s.user_id)].filter(Boolean);
  }
  const { data } = await supabase.from('registrations').select('student_id, status').eq('event_id', event.id);
  return (data || []).filter((r) => r.status !== 'cancelled').map((r) => r.student_id);
}

export async function promoteNext(eventId) {
  const event = await loadEvent(eventId);
  if (!event || event.status !== 'published') return null;
  const { data: waiting, error } = await supabase.from('registrations').select('*')
    .eq('event_id', eventId).eq('status', 'waitlisted')
    .order('waitlisted_at', { ascending: true }).limit(1);
  if (error) throw error;
  if (!waiting?.length) return null;
  const w = waiting[0];
  const seat = await claimSeat(eventId, event.capacity, w.id);
  if (seat === null) return null;
  const version = Number(w.pass_version || 1) + 1;
  const { data: updated, error: updateError } = await supabase.from('registrations')
    .update({ status: 'confirmed', seat_no: seat, pass_version: version, waitlisted_at: null })
    .eq('id', w.id).select('*').single();
  if (updateError) { await supabase.from('seat_reservations').delete().eq('id', `${eventId}:${seat}`); throw updateError; }
  try { await issuePass({ ...updated }, event, { revokeExisting: true }); }
  catch (e) {
    await supabase.from('seat_reservations').delete().eq('id', `${eventId}:${seat}`);
    await supabase.from('registrations').update({ status: 'waitlisted', waitlisted_at: w.waitlisted_at || nowIso() }).eq('id', w.id);
    throw e;
  }
  await notify(w.student_id, {
    title: 'You are in! Promoted from waitlist',
    body: `A seat opened for ${event.name}. Your registration ${w.reg_code} is confirmed and a new QR pass has been issued.`,
    type: 'waitlist', eventId,
  });
  await activity(eventId, { id: null, name: 'EVENTORA' }, 'waitlist_promoted', `${w.student_name} promoted from waitlist (${w.reg_code})`);
  return updated;
}

export async function cancelRegistration(regId, actor, reason = 'Cancelled by participant') {
  const { data: reg, error } = await supabase.from('registrations').select('*').eq('id', regId).maybeSingle();
  if (error) throw error;
  if (!reg) throw domain('NOT_FOUND', 'Registration not found.', 404);
  if (reg.status === 'cancelled') throw domain('ALREADY_CANCELLED', 'This registration is already cancelled.', 409);
  const seatNo = reg.seat_no;
  const { error: cancelError } = await supabase.from('registrations').update({
    status: 'cancelled', cancelled_at: nowIso(), cancellation_reason: reason, seat_no: null,
  }).eq('id', regId);
  if (cancelError) throw cancelError;
  await supabase.from('qr_passes').update({
    status: 'revoked', revoked_at: nowIso(), revoked_reason: 'registration_cancelled',
  }).eq('registration_id', regId).eq('status', 'active');
  if (seatNo) await supabase.from('seat_reservations').delete().eq('id', `${reg.event_id}:${seatNo}`);
  await notify(reg.student_id, {
    title: 'Registration cancelled',
    body: `Your registration ${reg.reg_code} was cancelled and its QR pass is now invalid.`,
    type: 'cancellation', eventId: reg.event_id,
  });
  await activity(reg.event_id, actor, 'registration_cancelled', `${reg.student_name} cancelled ${reg.reg_code}: ${reason}`);
  await audit(actor, 'registration.cancelled', 'registration', regId, reason, { seatNo }, reg.event_id);
  if (seatNo) await promoteNext(reg.event_id);
  return reg;
}
