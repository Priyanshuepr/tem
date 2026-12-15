import { handler, supabase, methodNotAllowed } from '../server/helpers.js';

export default handler(async (req, res) => {
  if (req.method !== 'GET') return methodNotAllowed(res);
  const { error } = await supabase.from('categories').select('id', { count: 'exact', head: true });
  const missing = [];
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) missing.push('SUPABASE_SERVICE_ROLE_KEY (server-side database writes)');
  if (!process.env.QR_TOKEN_SECRET) missing.push('QR_TOKEN_SECRET (a derived key is used instead)');
  if (!process.env.SMTP_URL) missing.push('SMTP_URL (optional outbound email; in-app notifications work)');
  return res.status(error ? 503 : 200).json({
    status: error ? 'degraded' : 'ok',
    database: error ? 'unreachable' : 'connected',
    databaseError: error?.message || null,
    missingConfiguration: missing,
    timestamp: new Date().toISOString(),
  });
});
