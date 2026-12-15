import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { forgetPushToken } from './push';
import { isLive, supabase } from './supabase';
import { lang } from './lang';

export type Profile = {
  id: string; display_name: string; avatar_url: string | null; role: 'user' | 'admin';
  phone_verified: boolean; store_id: string | null; store_status: string | null; created_at: string;
};

type AuthState = {
  ready: boolean;
  session: Session | null;
  profile: Profile | null;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  ready: true, session: null, profile: null, refreshProfile: async () => {}, signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!isLive);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

  const refreshProfile = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.rpc('get_my_profile');
    setProfile((data as Profile[] | null)?.[0] ?? null);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  // Emails (codes, password reset) are written in the language the person uses the app in.
  useEffect(() => {
    const user = session?.user;
    if (!supabase || !user || user.user_metadata?.lang === lang) return;
    supabase.auth.updateUser({ data: { lang } }).catch(() => undefined);
  }, [session?.user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (session) refreshProfile();
    else setProfile(null);
  }, [session, refreshProfile]);

  const signOut = useCallback(async () => {
    await forgetPushToken();
    await supabase?.auth.signOut();
  }, []);

  return (
    <AuthContext.Provider value={{ ready, session, profile, refreshProfile, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
