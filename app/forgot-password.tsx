import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Field, latinDigits } from '../src/components/kit';
import { NewPasswordForm } from '../src/components/NewPasswordForm';
import { Button, Label, Screen } from '../src/components/ui';
import { ar } from '../src/i18n/ar';
import { errorText } from '../src/lib/errors';
import { supabase } from '../src/lib/supabase';
import { colors, fonts, radius, space } from '../src/theme';

/** Link in the recovery email opens the app here (see app/reset-password.tsx). */
const RESET_REDIRECT = 'inzal://reset-password';

type Step = 'email' | 'code' | 'password';

/**
 * Forgot password: email → 6-digit code from the Arabic recovery email → new password.
 * The same email also carries a link back to inzal:// for people who prefer tapping.
 * The reply never says whether an email is registered.
 */
export default function ForgotPassword() {
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const clean = email.trim().toLowerCase();
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const send = async () => {
    if (!supabase) return;
    if (!/^\S+@\S+\.\S+$/.test(clean)) { setMessage({ ok: false, text: 'أدخل بريداً إلكترونياً صحيحاً.' }); return; }
    setBusy(true); setMessage(null);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(clean, { redirectTo: RESET_REDIRECT });
      if (error) throw error;
      setStep('code');
      setCooldown(60);
    } catch (e) {
      const status = (e as { status?: number })?.status;
      setMessage({ ok: false, text: status === 429 ? 'انتظر قليلاً قبل طلب رمز جديد.' : errorText(e) });
    } finally { setBusy(false); }
  };

  const verify = async () => {
    if (!supabase) return;
    setBusy(true); setMessage(null);
    try {
      const { error } = await supabase.auth.verifyOtp({ email: clean, token: code, type: 'recovery' });
      if (error) throw error;
      setStep('password');
    } catch (e) {
      const msg = (e as { message?: string })?.message ?? '';
      setMessage({ ok: false, text: /expired|invalid/i.test(msg) ? 'الرمز غير صحيح أو انتهت صلاحيته.' : errorText(e) });
    } finally { setBusy(false); }
  };

  return (
    <Screen>
      <View style={{ alignItems: 'center', marginTop: space(10), gap: space(3) }}>
        <Image source={require('../assets/x/logo.png')} style={{ width: 200, height: 76 }} contentFit="contain" accessibilityLabel={ar.appName} />
        <Label size={22} weight="heavy" align="center" style={{ marginTop: space(4) }}>
          {step === 'password' ? 'كلمة مرور جديدة' : 'نسيت كلمة المرور'}
        </Label>
        <Label size={14} color={colors.muted} align="center">
          {step === 'email' ? 'أدخل بريدك الإلكتروني لنرسل إليك رمزاً لتغيير كلمة المرور.'
            : step === 'code' ? `إذا كان البريد ${clean} مسجّلاً لدينا، فقد وصلك عليه رمز من 6 أرقام.`
              : 'اختر كلمة مرور قوية لم تستخدمها في مكان آخر.'}
        </Label>
      </View>

      {step === 'email' && (
        <View style={{ gap: space(4), marginTop: space(8) }}>
          <Field label={ar.auth.email} icon="mail-outline" keyboardType="email-address" autoCapitalize="none" autoComplete="email"
            value={email} onChangeText={setEmail} returnKeyType="send" onSubmitEditing={busy ? undefined : send} />
          {message && <Label size={14} color={message.ok ? colors.success : colors.danger} align="center">{message.text}</Label>}
          <Button label={busy ? '...' : 'إرسال الرمز'} onPress={busy ? undefined : send} />
        </View>
      )}

      {step === 'code' && (
        <>
          <TextInput value={code} onChangeText={(t) => setCode(latinDigits(t).replace(/[^0-9]/g, '').slice(0, 6))} keyboardType="number-pad"
            autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} placeholder="••••••" placeholderTextColor={colors.muted}
            accessibilityLabel="رمز الاسترجاع" style={styles.code} />
          {message && <Label size={14} color={message.ok ? colors.success : colors.danger} align="center" style={{ marginTop: space(3) }}>{message.text}</Label>}
          <Button label={busy ? '...' : 'تأكيد'} style={{ marginTop: space(6) }} onPress={busy || code.length < 6 ? undefined : verify} />
          <Label size={12} color={colors.muted} align="center" style={{ marginTop: space(3) }}>إذا لم تجده، افحص مجلد الرسائل غير المرغوب فيها (Spam).</Label>
          <Pressable accessibilityRole="button" disabled={busy || cooldown > 0} onPress={send} style={{ marginTop: space(4) }}>
            <Label size={14} weight="bold" color={cooldown > 0 ? colors.muted : colors.primaryBright} align="center">
              {cooldown > 0 ? `إعادة الإرسال بعد ${cooldown} ثانية` : 'لم يصلني الرمز، أعيدوا إرساله'}
            </Label>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => { setStep('email'); setCode(''); setMessage(null); }} style={{ marginTop: space(4) }}>
            <Label size={13} color={colors.muted} align="center">تغيير البريد</Label>
          </Pressable>
        </>
      )}

      {step === 'password' && <NewPasswordForm />}

      {step !== 'password' && (
        <Pressable accessibilityRole="button" onPress={() => (router.canGoBack() ? router.back() : router.replace('/login'))} style={{ marginTop: space(6) }}>
          <Label size={13} color={colors.muted} align="center">العودة إلى تسجيل الدخول</Label>
        </Pressable>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  code: {
    marginTop: space(8), height: 72, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.primaryBright,
    backgroundColor: colors.surface, color: colors.gold, fontFamily: fonts.number, fontSize: 34, letterSpacing: 12,
    textAlign: 'center', writingDirection: 'ltr', outlineStyle: 'none',
  } as never,
});
