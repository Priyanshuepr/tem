import crypto from 'node:crypto';
import { supabase, nowIso } from './helpers.js';

/**
 * QR tokens are HMAC-SHA256 derived, 256-bit, unpredictable and bound to one
 * registration + version. The database stores ONLY sha256(token). A revoked or
 * re-issued pass changes the version, which permanently invalidates old tokens.
 * The signing key is server-only: env QR_TOKEN_SECRET, else derived from the
 * service-role secret, else a random key persisted in the private app_secrets
 * table. It is never sent to a browser.
 */
let cachedSecret = null;

export async function getQrSecret() {
  if (process.env.QR_TOKEN_SECRET) return process.env.QR_TOKEN_SECRET;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceKey) return crypto.createHash('sha256').update(`eventora:qr:v1:${serviceKey}`).digest('hex');
  if (cachedSecret) return cachedSecret;
  const { data, error } = await supabase.from('app_secrets').select('value').eq('id', 'qr_signing_key').maybeSingle();
  if (data?.value) { cachedSecret = data.value; return cachedSecret; }
  if (error) throw new Error(`Signing key store unavailable: ${error.message}`);
  const generated = crypto.randomBytes(32).toString('hex');
  const { error: insertError } = await supabase.from('app_secrets').insert({ id: 'qr_signing_key', value: generated, created_at: nowIso() });
  if (insertError) {
    const { data: again } = await supabase.from('app_secrets').select('value').eq('id', 'qr_signing_key').maybeSingle();
    if (!again?.value) throw new Error('Could not initialise the QR signing key');
    cachedSecret = again.value;
    return cachedSecret;
  }
  cachedSecret = generated;
  return cachedSecret;
}

export async function buildToken(registrationId, version) {
  const secret = await getQrSecret();
  const mac = crypto.createHmac('sha256', secret)
    .update(`evtq1:${registrationId}:${version}`)
    .digest('base64url');
  return `EVTQ1.${registrationId}.${version}.${mac}`;
}

export const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

export async function issuePass(registration, event, { revokeExisting = true } = {}) {
  const version = Number(registration.pass_version || 1);
  if (revokeExisting) {
    const { error } = await supabase.from('qr_passes')
      .update({ status: 'revoked', revoked_at: nowIso(), revoked_reason: 'reissued' })
      .eq('registration_id', registration.id).eq('status', 'active');
    if (error) throw error;
  }
  const token = await buildToken(registration.id, version);
  const token_hash = hashToken(token);
  const { error } = await supabase.from('qr_passes').insert({
    token_hash, registration_id: registration.id, event_id: event.id,
    version, status: 'active', created_at: nowIso(), revoked_at: null, revoked_reason: null,
  });
  if (error) throw error;
  return { token, token_hash, version };
}

export async function activePassFor(registrationId) {
  const { data, error } = await supabase.from('qr_passes').select('*')
    .eq('registration_id', registrationId).eq('status', 'active').maybeSingle();
  if (error) throw error;
  return data;
}
