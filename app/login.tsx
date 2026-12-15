import * as AppleAuthentication from 'expo-apple-authentication';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Field, latinDigits } from '../src/components/kit';
import { Button, Label, Screen } from '../src/components/ui';
import { ar } from '../src/i18n/ar';
import { errorText } from '../src/lib/errors';
import { isLeakedPassword, LEAKED_PASSWORD_TEXT, passwordTooWeak, WEAK_PASSWORD_TEXT } from '../src/lib/passwordCheck';
import { askPushOnce } from '../src/lib/push';
import { appleAvailable, googleAvailable, signInWithApple, signInWithGoogle } from '../src/lib/socialAuth';
import { supabase } from '../src/lib/supabase';
import { colors, fonts, radius, space } from '../src/theme';
import { lang } from '../src/lib/lang';

export default function LoginScreen() {
  const [signup, setSignup] = useState(false);
  const [name, setName] = useState('');
  // Where to go after signing in: the screen that sent the guest here (a listing, the cart…).
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const done = () => router.replace((returnTo && /^\/[A-Za-z0-9/_\-()]*$/.test(returnTo) ? returnTo : '/') as never);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [awaitingCode, setAwaitingCode] = useState(false);
  const [code, setCode] = useState('');
  const [canApple, setCanApple] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => { appleAvailable().then(setCanApple); }, []);
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const canGoogle = googleAvailable();
  const social = async (provider: 'apple' | 'google') => {
    setBusy(true); setMessage(null);
    try {
      const result = provider === 'apple' ? await signInWithApple() : await signInWithGoogle();
      if (result === 'ok') { askPushOnce(); done(); }
    } catch (e) {
      setMessage({ ok: false, text: errorText(e) });
    } finally { setBusy(false); }
  };

  const verify = async () => {
    if (!supabase) return;
    setBusy(true); setMessage(null);
    try {
      const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'signup' });
      if (error) throw error;
      askPushOnce();
      done();
    } catch (e) {
      const msg = (e as { message?: string })?.message ?? '';
      setMessage({ ok: false, text: /expired|invalid/i.test(msg) ? 'الرمز غير صحيح أو انتهت صلاحيته.' : errorText(e) });
    } finally { setBusy(false); }
  };

  const resend = async () => {
    if (!supabase || cooldown > 0) return;
    const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim() });
    setMessage(error ? { ok: false, text: 'انتظر قليلاً قبل طلب رمز جديد.' } : { ok: true, text: 'أرسلنا إليك رمزاً جديداً.' });
    setCooldown(60);
  };

  const submit = async () => {
    if (!supabase) { router.replace('/'); return; }
    const mail = email.trim();
    if (signup && name.trim().length < 2) { setMessage({ ok: false, text: 'اكتب اسمك (حرفان على الأقل).' }); return; }
    if (!/^\S+@\S+\.\S+$/.test(mail)) { setMessage({ ok: false, text: 'أدخل بريداً إلكترونياً صحيحاً.' }); return; }
    if (!password) { setMessage({ ok: false, text: 'أدخل كلمة المرور.' }); return; }
    setBusy(true); setMessage(null);
    try {
      if (signup) {
        if (passwordTooWeak(password)) { setMessage({ ok: false, text: WEAK_PASSWORD_TEXT }); return; }
        if (await isLeakedPassword(password)) { setMessage({ ok: false, text: LEAKED_PASSWORD_TEXT }); return; }
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(), password, options: { data: { full_name: name.trim(), lang } },
        });
        if (error) throw error;
        if (!data.session) {
          setAwaitingCode(true);
          setCooldown(60);
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      }
      askPushOnce();
      done();
    } catch (e) {
      setMessage({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  if (awaitingCode) {
    return (
      <Screen>
        <View style={{ alignItems: 'center', marginTop: space(12), gap: space(3) }}>
          <Image source={require('../assets/x/logo.png')} style={{ width: 200, height: 76 }} contentFit="contain" accessibilityLabel={ar.appName} />
          <Label size={22} weight="heavy" align="center" style={{ marginTop: space(4) }}>رمز التحقق</Label>
          <Label size={14} color={colors.muted} align="center">{`أرسلنا رمزاً من 6 أرقام إلى ${email.trim()}`}</Label>
        </View>
        <TextInput value={code} onChangeText={(t) => setCode(latinDigits(t).replace(/[^0-9]/g, '').slice(0, 6))} keyboardType="number-pad"
          autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} placeholder="••••••" placeholderTextColor={colors.muted}
          accessibilityLabel="رمز التحقق" style={styles.code} />
        {message && <Label size={14} color={message.ok ? colors.success : colors.danger} align="center" style={{ marginTop: space(3) }}>{message.text}</Label>}
        <Button label={busy ? '...' : 'تأكيد'} style={{ marginTop: space(6) }} onPress={busy || code.length < 6 ? undefined : verify} />
        <Label size={12} color={colors.muted} align="center" style={{ marginTop: space(3) }}>إذا لم تجده، افحص مجلد الرسائل غير المرغوب فيها (Spam).</Label>
        <Pressable accessibilityRole="button" disabled={cooldown > 0} onPress={resend} style={{ marginTop: space(4) }}>
          <Label size={14} weight="bold" color={cooldown > 0 ? colors.muted : colors.primaryBright} align="center">
            {cooldown > 0 ? `إعادة الإرسال بعد ${cooldown} ثانية` : 'لم يصلني الرمز، أعيدوا إرساله'}
          </Label>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => { setAwaitingCode(false); setCode(''); setMessage(null); }} style={{ marginTop: space(4) }}>
          <Label size={13} color={colors.muted} align="center">تغيير البريد</Label>
        </Pressable>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={{ alignItems: 'center', marginTop: space(10), gap: space(2) }}>
        <Image source={require('../assets/x/logo.png')} style={{ width: 240, height: 90 }} contentFit="contain" accessibilityLabel={ar.appName} />
        <Label size={22} weight="heavy" align="center" style={{ marginTop: space(4) }}>{ar.auth.welcome}</Label>
        <Label size={14} color={colors.muted} align="center">{ar.auth.sub}</Label>
      </View>

      {(canApple || canGoogle) && (
        <View style={{ marginTop: space(10), gap: space(3) }}>
          {canApple && (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
            cornerRadius={radius.lg}
            style={{ height: 54, width: '100%' }}
            onPress={busy ? () => {} : () => social('apple')}
          />
          )}
          {canGoogle && (
            <Pressable accessibilityRole="button" accessibilityLabel="المتابعة باستخدام Google"
              onPress={busy ? undefined : () => social('google')} style={styles.google}>
              <Ionicons name="logo-google" size={20} color="#1F1F1F" />
              <Label size={17} weight="bold" color="#1F1F1F">المتابعة باستخدام Google</Label>
            </Pressable>
          )}
          <View style={styles.orRow}>
            <View style={styles.orLine} />
            <Label size={13} color={colors.muted}>أو بالبريد الإلكتروني</Label>
            <View style={styles.orLine} />
          </View>
        </View>
      )}

      <View style={{ gap: space(4), marginTop: canApple || canGoogle ? space(4) : space(10) }}>
        {signup && <Field label={ar.auth.name} icon="person-outline" value={name} onChangeText={setName} maxLength={40} autoComplete="name" />}
        <Field label={ar.auth.email} icon="mail-outline" keyboardType="email-address" autoCapitalize="none"
          autoComplete="email" value={email} onChangeText={setEmail} />
        <Field label={ar.auth.password} icon="lock-closed-outline" secureTextEntry autoComplete={signup ? 'new-password' : 'password'}
          value={password} onChangeText={setPassword} returnKeyType="go" onSubmitEditing={busy ? undefined : submit} />
        {signup && <Label size={12} color={colors.muted}>8 أحرف على الأقل، فيها حرف ورقم.</Label>}
      </View>

      {message && (
        <Label size={14} color={message.ok ? colors.success : colors.danger} align="center" style={{ marginTop: space(4) }}>
          {message.text}
        </Label>
      )}

      <Button label={busy ? '...' : signup ? ar.auth.signup : ar.auth.login} style={{ marginTop: space(6) }} onPress={busy ? undefined : submit} />
      {!signup && (
        <Pressable accessibilityRole="link" onPress={() => router.push('/forgot-password')} style={{ marginTop: space(4) }}>
          <Label size={13} color={colors.textSoft} align="center">نسيت كلمة المرور؟</Label>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" onPress={() => { setSignup((v) => !v); setMessage(null); }} style={{ marginTop: space(4) }}>
        <Label size={14} weight="bold" color={colors.primaryBright} align="center">{signup ? ar.auth.haveAccount : ar.auth.noAccount}</Label>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={{ marginTop: space(6) }}>
        <Label size={13} color={colors.muted} align="center">تصفّح دون تسجيل</Label>
      </Pressable>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 4, marginTop: space(5) }}>
        <Label size={12} color={colors.muted}>بتسجيلك توافق على</Label>
        <Pressable accessibilityRole="link" onPress={() => router.push('/legal/terms')}><Label size={12} weight="bold" color={colors.primaryBright}>الشروط والأحكام</Label></Pressable>
        <Label size={12} color={colors.muted}>و</Label>
        <Pressable accessibilityRole="link" onPress={() => router.push('/legal/privacy')}><Label size={12} weight="bold" color={colors.primaryBright}>سياسة الخصوصية</Label></Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  google: {
    height: 54, borderRadius: radius.lg, backgroundColor: '#FFFFFF',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space(2),
  },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  orLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  code: {
    marginTop: space(8), height: 72, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.primaryBright,
    backgroundColor: colors.surface, color: colors.gold, fontFamily: fonts.number, fontSize: 34, letterSpacing: 12,
    textAlign: 'center', writingDirection: 'ltr', outlineStyle: 'none',
  } as never,
});
