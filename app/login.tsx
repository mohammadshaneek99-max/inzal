import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Field } from '../src/components/kit';
import { Button, Label, Screen } from '../src/components/ui';
import { ar } from '../src/i18n/ar';
import { errorText } from '../src/lib/errors';
import { supabase } from '../src/lib/supabase';
import { colors, space } from '../src/theme';

export default function LoginScreen() {
  const [signup, setSignup] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  const submit = async () => {
    if (!supabase) { router.replace('/'); return; }
    setBusy(true); setMessage(null);
    try {
      if (signup) {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(), password, options: { data: { full_name: name.trim() } },
        });
        if (error) throw error;
        if (!data.session) {
          setMessage({ ok: true, text: 'بعتنالك رابط تأكيد على بريدك. افتحه وبعدين سجّل دخول.' });
          setSignup(false);
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      }
      router.replace('/');
    } catch (e) {
      setMessage({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <View style={{ alignItems: 'center', marginTop: space(10), gap: space(2) }}>
        <Image source={require('../assets/x/logo.png')} style={{ width: 240, height: 90 }} contentFit="contain" accessibilityLabel={ar.appName} />
        <Label size={22} weight="heavy" align="center" style={{ marginTop: space(4) }}>{ar.auth.welcome}</Label>
        <Label size={14} color={colors.muted} align="center">{ar.auth.sub}</Label>
      </View>

      <View style={{ gap: space(4), marginTop: space(10) }}>
        {signup && <Field label={ar.auth.name} icon="person-outline" value={name} onChangeText={setName} />}
        <Field label={ar.auth.email} icon="mail-outline" keyboardType="email-address" autoCapitalize="none"
          autoComplete="email" value={email} onChangeText={setEmail} />
        <Field label={ar.auth.password} icon="lock-closed-outline" secureTextEntry autoComplete={signup ? 'new-password' : 'password'}
          value={password} onChangeText={setPassword} />
      </View>

      {message && (
        <Label size={14} color={message.ok ? colors.success : colors.danger} align="center" style={{ marginTop: space(4) }}>
          {message.text}
        </Label>
      )}

      <Button label={busy ? '...' : signup ? ar.auth.signup : ar.auth.login} style={{ marginTop: space(6) }} onPress={busy ? undefined : submit} />
      <Pressable accessibilityRole="button" onPress={() => { setSignup((v) => !v); setMessage(null); }} style={{ marginTop: space(4) }}>
        <Label size={14} weight="bold" color={colors.primaryBright} align="center">{signup ? ar.auth.haveAccount : ar.auth.noAccount}</Label>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={{ marginTop: space(6) }}>
        <Label size={13} color={colors.muted} align="center">تصفح بدون تسجيل</Label>
      </Pressable>
    </Screen>
  );
}
