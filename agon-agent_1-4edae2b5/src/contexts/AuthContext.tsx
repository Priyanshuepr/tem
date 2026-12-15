import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import supabase from '../lib/supabase';
import { get, ApiError } from '../lib/api';
import type { MeResponse, Profile } from '../lib/types';

interface AuthValue {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  me: MeResponse | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}
const AuthContext = createContext<AuthValue>({
  user: null, session: null, profile: null, me: null, loading: true, error: null,
  refresh: async () => {}, signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) { setMe(null); setError(null); return; }
    try {
      const result = await get<MeResponse>('/api/me');
      setMe(result);
      setError(null);
    } catch (err) {
      setMe(null);
      setError(err instanceof ApiError ? err.message : 'Could not load your account.');
    }
  }, []);

  useEffect(() => {
    let active = true;
    const boot = async () => {
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (data.session) await refresh();
      if (active) setLoading(false);
    };
    boot();
    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, next) => {
      if (!active) return;
      setSession(next);
      setUser(next?.user ?? null);
      if (next) await refresh(); else setMe(null);
      setLoading(false);
    });
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, [refresh]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setMe(null); setSession(null); setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, session, profile: me?.profile ?? null, me, loading, error, refresh, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}
export const useAuth = () => useContext(AuthContext);
