import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { NewPasswordForm } from '../src/components/NewPasswordForm';
import { Label, Screen } from '../src/components/ui';
import { supabase } from '../src/lib/supabase';
import { colors, space } from '../src/theme';

/** Reads tokens from both the #fragment (implicit flow) and the ?query (PKCE code). */
function params(url: string) {
  const out = new URLSearchParams(url.split('?')[1]?.split('#')[0] ?? '');
  new URLSearchParams(url.split('#')[1] ?? '').forEach((v, k) => out.set(k, v));
  return out;
}

/**
 * Opened by the link in the recovery email (inzal://reset-password). Signs the person in with
 * the one-time tokens from the link, then asks for a new password.
 */
export default function ResetPassword() {
  const url = Linking.useURL();
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  // No link arrived (opened directly, or the link was cut): stop waiting after a few seconds.
  useEffect(() => {
    const t = setTimeout(() => setState((s) => (s === 'loading' ? 'failed' : s)), 8000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!supabase || !url) return;
    const p = params(url);
    const run = async () => {
      try {
        if (p.get('error_description') || p.get('error')) throw new Error('link');
        const code = p.get('code');
        const access = p.get('access_token');
        const refresh = p.get('refresh_token');
        if (code) {
          const { error } = await supabase!.auth.exchangeCodeForSession(code);
          if (error) throw error;
        } else if (access && refresh) {
          const { error } = await supabase!.auth.setSession({ access_token: access, refresh_token: refresh });
          if (error) throw error;
        } else {
          const { data } = await supabase!.auth.getSession();
          if (!data.session) throw new Error('no session');
        }
        setState('ready');
      } catch { setState('failed'); }
    };
    run();
  }, [url]);

  return (
    <Screen>
      <View style={{ alignItems: 'center', marginTop: space(14), gap: space(3) }}>
        <Label size={22} weight="heavy" align="center">كلمة مرور جديدة</Label>
        {state === 'loading' && <Label size={14} color={colors.muted} align="center">لحظة، نتحقق من الرابط…</Label>}
        {state === 'failed' && (
          <>
            <Label size={14} color={colors.danger} align="center">انتهت صلاحية الرابط أو استُخدم من قبل.</Label>
            <Pressable accessibilityRole="button" onPress={() => router.replace('/forgot-password')}>
              <Label size={14} weight="bold" color={colors.primaryBright} align="center">طلب رمز جديد</Label>
            </Pressable>
          </>
        )}
      </View>
      {state === 'ready' && <NewPasswordForm />}
    </Screen>
  );
}
