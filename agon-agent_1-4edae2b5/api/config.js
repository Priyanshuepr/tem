import { handler, methodNotAllowed } from '../server/helpers.js';

export default handler(async (req, res) => {
  if (req.method !== 'GET') return methodNotAllowed(res);
  return res.status(200).json({
    app: 'EVENTORA',
    version: '1.0.0',
    serverTime: new Date().toISOString(),
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL || null,
    anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || null,
    credentials: {
      serviceRoleKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
      dedicatedQrSecret: Boolean(process.env.QR_TOKEN_SECRET),
      googleClientId: Boolean(process.env.VITE_GOOGLE_CLIENT_ID),
      googleAuthProxy: Boolean(process.env.VITE_GOOGLE_AUTH_PROXY),
      storageBucket: 'event-covers',
      smtpEmailDelivery: Boolean(process.env.SMTP_URL),
    },
  });
});
