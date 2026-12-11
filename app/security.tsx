import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { ConfirmDialog, Field, requireAuth } from '../src/components/kit';
import { openTicket } from '../src/data/api';
import { Button, Card, Label, Pill, Screen, ScreenHeader } from '../src/components/ui';
import { useAppLock } from '../src/lib/appLock';
import { useAuth } from '../src/lib/auth';
import { errorText } from '../src/lib/errors';
import { isLeakedPassword, LEAKED_PASSWORD_TEXT, passwordTooWeak, WEAK_PASSWORD_TEXT } from '../src/lib/passwordCheck';
import { supabase } from '../src/lib/supabase';
import { colors, space } from '../src/theme';

function SecurityScreen() {
  const { session, profile } = useAuth();
  const lock = useAppLock();
  const providers = (session?.user.app_metadata?.providers as string[] | undefined) ?? [];
  const hasPassword = providers.includes('email');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteMsg, setDeleteMsg] = useState<string | null>(null);

  const changePassword = async () => {
    if (passwordTooWeak(pw)) { setMsg({ ok: false, text: WEAK_PASSWORD_TEXT }); return; }
    if (pw !== pw2) { setMsg({ ok: false, text: 'كلمتين السر مش متطابقات.' }); return; }
    setBusy(true); setMsg(null);
    try {
      if (await isLeakedPassword(pw)) { setMsg({ ok: false, text: LEAKED_PASSWORD_TEXT }); return; }
      const { error } = await supabase!.auth.updateUser({ password: pw });
      if (error) throw error;
      setPw(''); setPw2(''); setMsg({ ok: true, text: 'تغيّرت كلمة السر.' });
    } catch (e) { setMsg({ ok: false, text: errorText(e) }); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <ScreenHeader title="الأمان" />
      <Card style={styles.row}>
        <Ionicons name="finger-print" size={24} color={colors.icon} />
        <View style={{ flex: 1, gap: 2 }}>
          <Label size={15} weight="bold">قفل التطبيق بالبصمة أو Face ID</Label>
          <Label size={12} color={colors.muted}>{lock.available ? 'بيطلب البصمة لما تفتح التطبيق.' : 'جهازك ما فيه بصمة أو Face ID مفعّلة.'}</Label>
        </View>
        <Switch value={lock.enabled} disabled={!lock.available} onValueChange={(v) => { lock.setEnabled(v); }}
          trackColor={{ true: colors.success, false: colors.surfaceHigh }} thumbColor="#fff" />
      </Card>

      <Card style={[styles.row, { marginTop: space(3) }]}>
        <Ionicons name="call-outline" size={22} color={colors.icon} />
        <View style={{ flex: 1, gap: 2 }}>
          <Label size={15} weight="bold">توثيق رقم الهاتف</Label>
          <Label size={12} color={colors.muted}>بيحمي حسابك وبيرفع ثقة المتجر.</Label>
        </View>
        {profile?.phone_verified ? <Pill tone="success" icon="checkmark">موثّق</Pill> : <Pill tone="gold">قريباً</Pill>}
      </Card>

      <Card style={{ gap: space(3), marginTop: space(3) }}>
        <Label size={15} weight="bold">{hasPassword ? 'تغيير كلمة السر' : 'كلمة السر'}</Label>
        {hasPassword ? <>
          <Field placeholder="كلمة السر الجديدة" secureTextEntry value={pw} onChangeText={setPw} autoCapitalize="none" />
          <Field placeholder="أعد كتابتها" secureTextEntry value={pw2} onChangeText={setPw2} autoCapitalize="none" />
          {msg && <Label size={13} color={msg.ok ? colors.success : colors.danger}>{msg.text}</Label>}
          <Button label={busy ? '...' : 'غيّر كلمة السر'} icon="key-outline" variant="outline" onPress={busy ? undefined : changePassword} />
        </> : (
          <Label size={13} color={colors.muted}>{`بتسجّل دخول بـ ${providers.includes('apple') ? 'Apple' : 'Google'}، فما في كلمة سر بإنزال. أمان حسابك من حساب ${providers.includes('apple') ? 'Apple' : 'Google'} تبعك.`}</Label>
        )}
      </Card>

      <Card style={{ gap: space(2), marginTop: space(3), borderColor: colors.danger + '55' }}>
        <Label size={15} weight="bold" color={colors.danger}>حذف الحساب</Label>
        <Label size={12} color={colors.muted}>بنحذف حسابك وبياناتك خلال 30 يوم بعد ما نتأكد إنه ما في طلبات مفتوحة أو رصيد لازم يرجعلك.</Label>
        {deleteMsg && <Label size={13} color={colors.success}>{deleteMsg}</Label>}
        {!deleteMsg && <Button label="اطلب حذف حسابي" icon="trash-outline" variant="outline" onPress={() => setConfirmDelete(true)} />}
      </Card>
      <ConfirmDialog visible={confirmDelete} danger title="متأكد بدك تحذف حسابك؟"
        message="رح نبعث طلب الحذف لفريق الدعم، وبيوصلك تأكيد بتذاكر الدعم." confirmLabel="احذف حسابي"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          setConfirmDelete(false);
          try {
            const ref = await openTicket('account', 'طلب حذف الحساب', 'المستخدم طلب حذف حسابه وكل بياناته من داخل التطبيق.');
            setDeleteMsg(`وصل طلب الحذف (${ref}). بنتواصل معك بتذاكر الدعم.`);
          } catch (e) { setMsg({ ok: false, text: errorText(e) }); }
        }} />
    </Screen>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) } });

export default requireAuth(SecurityScreen, 'الأمان');
