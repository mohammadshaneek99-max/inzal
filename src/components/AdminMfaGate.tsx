import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, StyleSheet, View } from 'react-native';
import { errorText } from '../lib/errors';
import { supabase } from '../lib/supabase';
import { colors, radius, space } from '../theme';
import { Field } from './kit';
import { Button, Card, Label, Screen, ScreenHeader } from './ui';

type Stage =
  | { kind: 'loading' }
  | { kind: 'ready' }                                                    // session is already at aal2
  | { kind: 'verify'; factorId: string }                                 // factor exists, code needed
  | { kind: 'enroll'; factorId: string; qr: string; secret: string; uri: string };

/**
 * The admin panel only works with two-step verification: the server refuses admin actions unless
 * the session was confirmed with an authenticator code (aal2). This gate enrolls a TOTP factor the
 * first time, asks for the 6-digit code on every new session, and only then shows the panel.
 */
export function AdminMfaGate({ title, children }: { title: string; children: ReactNode }) {
  const [stage, setStage] = useState<Stage>({ kind: 'loading' });
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) { setStage({ kind: 'ready' }); return; }
    setMsg(null);
    try {
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal?.currentLevel === 'aal2') { setStage({ kind: 'ready' }); return; }
      const { data: factors, error } = await supabase.auth.mfa.listFactors();
      if (error) throw error;
      const verified = factors?.totp?.[0];
      if (verified) { setStage({ kind: 'verify', factorId: verified.id }); return; }
      // Drop any half-finished enrollment, then start a fresh one.
      for (const f of factors?.all ?? []) {
        if (f.factor_type === 'totp' && f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data: en, error: enErr } = await supabase.auth.mfa.enroll({
        factorType: 'totp', friendlyName: `Inzal admin ${new Date().toISOString().slice(0, 10)}`, issuer: 'Inzal',
      });
      if (enErr) throw enErr;
      setStage({ kind: 'enroll', factorId: en.id, qr: en.totp.qr_code, secret: en.totp.secret, uri: en.totp.uri });
    } catch (e) {
      setMsg(errorText(e));
      setStage({ kind: 'verify', factorId: '' });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const submit = async () => {
    if (!supabase || stage.kind === 'ready' || stage.kind === 'loading' || !stage.factorId) return;
    if (!/^\d{6}$/.test(code.trim())) { setMsg('أدخل الرمز المكوّن من 6 أرقام.'); return; }
    setBusy(true); setMsg(null);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: stage.factorId, code: code.trim() });
      if (error) throw error;
      setCode('');
      setStage({ kind: 'ready' });
    } catch (e) {
      const m = (e as { message?: string })?.message ?? '';
      setMsg(/invalid|expired/i.test(m) ? 'الرمز غير صحيح أو انتهى وقته. جرّب الرمز الجديد.' : errorText(e));
    } finally { setBusy(false); }
  };

  if (stage.kind === 'ready') return <>{children}</>;

  return (
    <Screen>
      <ScreenHeader title={title} />
      {stage.kind === 'loading' ? <ActivityIndicator color={colors.primary} style={{ marginTop: space(10) }} /> : (
        <Card style={styles.card}>
          <View style={styles.head}>
            <Ionicons name="shield-checkmark" size={28} color={colors.icon} />
            <Label size={17} weight="heavy">التحقق بخطوتين للإدارة</Label>
          </View>
          {stage.kind === 'enroll' ? (
            <>
              <Label size={13} color={colors.textSoft}>
                للمرة الأولى فقط: أضف إنزال إلى تطبيق الرموز (كلمات المرور في الآيفون، أو Google Authenticator)، ثم أدخل الرمز الذي يظهر لك.
              </Label>
              <View style={styles.qrWrap}>
                <Image source={{ uri: stage.qr }} style={styles.qr} contentFit="contain" accessibilityLabel="رمز QR للمصادقة" />
              </View>
              <Button label="أضفه إلى تطبيق الرموز" icon="key" variant="outline"
                onPress={() => { Linking.openURL(stage.uri).catch(() => setMsg('لا يوجد تطبيق رموز يفتح الرابط. انسخ المفتاح.')); }} />
              <Button label="نسخ المفتاح" icon="copy" variant="outline"
                onPress={async () => { await Clipboard.setStringAsync(stage.secret); setCopied(true); }} />
              {copied && <Label size={13} color={colors.success}>نُسخ المفتاح</Label>}
            </>
          ) : (
            <Label size={13} color={colors.textSoft}>افتح تطبيق الرموز وأدخل رمز إنزال الحالي.</Label>
          )}
          <Field label="الرمز (6 أرقام)" keyboardType="number-pad" maxLength={6} value={code} onChangeText={setCode}
            textContentType="oneTimeCode" autoComplete="one-time-code" />
          {msg && <Label size={13} color={colors.danger}>{msg}</Label>}
          <Button label={busy ? 'لحظة…' : 'تأكيد'} icon="checkmark" onPress={busy ? undefined : submit} />
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: space(3), marginTop: space(4) },
  head: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  qrWrap: { alignSelf: 'center', backgroundColor: '#FFFFFF', borderRadius: radius.md, padding: space(3) },
  qr: { width: 180, height: 180 },
});
