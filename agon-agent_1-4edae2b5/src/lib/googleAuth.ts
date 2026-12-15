import supabase from './supabase';

const isMobile = () => /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

function buildGoogleUrl(appName: string): string | null {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
  const redirectUri = import.meta.env.VITE_GOOGLE_AUTH_PROXY as string | undefined;
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (!clientId || !redirectUri || !supabaseUrl || !supabaseAnonKey) return null;
  const state = btoa(JSON.stringify({ origin: window.location.origin, appName, supabaseUrl, supabaseAnonKey }));
  const params = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, response_type: 'code',
    scope: 'openid email profile', prompt: 'select_account', state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export function googleAuthConfigured(): boolean {
  return Boolean(buildGoogleUrl('EVENTORA'));
}

/** Returns false when OAuth is not configured, so the UI can say so honestly. */
export function signInWithGoogle(appName = 'EVENTORA'): boolean {
  const target = buildGoogleUrl(appName);
  if (!target) return false;
  const popup = window.open(target, 'google-auth', isMobile() ? '' : 'width=500,height=600');
  if (!popup) return false;
  const handler = async (event: MessageEvent) => {
    if (event.source !== popup) return;
    if (event.data?.type === 'google-auth-denied') { window.removeEventListener('message', handler); return; }
    if (event.data?.type !== 'google-auth-success') return;
    window.removeEventListener('message', handler);
    const { access_token, refresh_token } = event.data;
    const { error } = await supabase.auth.setSession({ access_token, refresh_token });
    if (error) console.error('[google-auth] setSession failed:', error.message);
  };
  window.addEventListener('message', handler);
  return true;
}

/** Redirect fallback: callback popup returns with the session in the hash. */
export async function handleGoogleRedirect(): Promise<void> {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  if (!fragment.has('google_auth_popup')) return;
  const accessToken = fragment.get('access_token');
  const refreshToken = fragment.get('refresh_token');
  if (accessToken && refreshToken) {
    const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    if (error) { console.error('[google-auth] redirect sign-in failed:', error.message); return; }
  } else {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) { console.error('[google-auth] redirect sign-in failed:', error?.message); return; }
  }
  window.close();
}
