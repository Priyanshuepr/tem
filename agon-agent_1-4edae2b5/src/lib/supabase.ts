import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const authConfigured = Boolean(url && anonKey);
if (!authConfigured) console.error('[EVENTORA] Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Authentication is unavailable.');

const supabase = createClient(url || 'https://unconfigured.supabase.co', anonKey || 'unconfigured', {
  auth: {
    flowType: 'pkce',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export default supabase;
