import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ConfirmDialog, Field, requireAuth } from '../src/components/kit';
import { openTicket } from '../src/data/api';
import { Button, Card, Label, Pill, Screen, ScreenHeader, Toggle } from '../src/components/ui';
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
    if (pw !== pw2) { setMsg({ ok: false, text: 'كلمتا المرور غير متطابقتين.' }); return; }
    setBusy(true); setMsg(null);
    try {
      if (await isLeakedPassword(pw)) { setMsg({ ok: false, text: LEAKED_PASSWORD_TEXT }); return; }
      const { error } = await supabase!.auth.updateUser({ password: pw });
      if (error) throw error;
      setPw(''); setPw2(''); setMsg({ ok: true, text: 'تغيّرت كلمة المرور.' });
    } catch (e) { setMsg({ ok: false, text: errorText(e) }); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <ScreenHeader title="الأمان" />
      <Card style={styles.row}>
        <Ionicons name="finger-print" size={24} color={colors.icon} />
        <View style={{ flex: 1, gap: 2 }}>
          <Label size={15} weight="bold">قفل التطبيق بالبصمة أو Face ID</Label>
          <Label size={12} color={colors.muted}>{lock.available ? 'يطلب البصمة عند فتح التطبيق.' : 'لا توجد في جهازك بصمة أو Face ID مفعّلة.'}</Label>
        </View>
        <Toggle label="قفل التطبيق" value={lock.enabled} disabled={!lock.available} onValueChange={(v) => { lock.setEnabled(v); }} />
      </Card>

      <Card style={[styles.row, { marginTop: space(3) }]}>
        <Ionicons name="call-outline" size={22} color={colors.icon} />
        <View style={{ flex: 1, gap: 2 }}>
          <Label size={15} weight="bold">توثيق رقم الهاتف</Label>
          <Label size={12} color={colors.muted}>يحمي حسابك ويرفع الثقة بمتجرك.</Label>
        </View>
        {profile?.phone_verified ? <Pill tone="success" icon="checkmark">موثّق</Pill> : <Pill tone="gold">قريباً</Pill>}
      </Card>

      <Card style={{ gap: space(3), marginTop: space(3) }}>
        <Label size={15} weight="bold">{hasPassword ? 'تغيير كلمة المرور' : 'كلمة المرور'}</Label>
        {hasPassword ? <>
          <Field placeholder="كلمة المرور الجديدة" secureTextEntry value={pw} onChangeText={setPw} autoCapitalize="none" />
          <Field placeholder="أعد كتابتها" secureTextEntry value={pw2} onChangeText={setPw2} autoCapitalize="none" />
          {msg && <Label size={13} color={msg.ok ? colors.success : colors.danger}>{msg.text}</Label>}
          <Button label={busy ? '...' : 'تغيير كلمة المرور'} icon="key-outline" variant="outline" onPress={busy ? undefined : changePassword} />
        </> : (
          <Label size={13} color={colors.muted}>{`تسجّل الدخول عبر ${providers.includes('apple') ? 'Apple' : 'Google'}، فلا توجد كلمة مرور في إنزال. أمان حسابك من حساب ${providers.includes('apple') ? 'Apple' : 'Google'} الخاص بك.`}</Label>
        )}
      </Card>

      <Card style={{ gap: space(2), marginTop: space(3), borderColor: colors.danger + '55' }}>
        <Label size={15} weight="bold" color={colors.danger}>حذف الحساب</Label>
        <Label size={12} color={colors.muted}>نحذف حسابك وبياناتك خلال 30 يوماً بعد التأكد من عدم وجود طلبات مفتوحة أو رصيد مستحق لك.</Label>
        {deleteMsg && <Label size={13} color={colors.success}>{deleteMsg}</Label>}
        {!deleteMsg && <Button label="طلب حذف حسابي" icon="trash-outline" variant="outline" onPress={() => setConfirmDelete(true)} />}
      </Card>
      <ConfirmDialog visible={confirmDelete} danger title="هل تريد حذف حسابك؟"
        message="سنرسل طلب الحذف إلى فريق الدعم، وسيصلك التأكيد في تذاكر الدعم." confirmLabel="حذف حسابي"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          setConfirmDelete(false);
          try {
            const ref = await openTicket('account', 'طلب حذف الحساب', 'طلب المستخدم حذف حسابه وجميع بياناته من داخل التطبيق.');
            setDeleteMsg(`وصل طلب الحذف (${ref}). سنتواصل معك عبر تذاكر الدعم.`);
          } catch (e) { setMsg({ ok: false, text: errorText(e) }); }
        }} />
    </Screen>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) } });

export default requireAuth(SecurityScreen, 'الأمان');
