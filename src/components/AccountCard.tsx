import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { fetchMyAccount, fetchMyVerification, setMyPhone, setUsername, type MyAccount, type MyVerification } from '../data/api';
import { errorText } from '../lib/errors';
import { isLive } from '../lib/supabase';
import { useQuery } from '../lib/useQuery';
import { colors, space } from '../theme';
import { Field } from './kit';
import { Button, Card, Label, Tap } from './ui';
import { dirIcon } from '../lib/rtl';

/**
 * Account details on the profile page: the unique @username (changeable every 30 days), a phone
 * number (kept private; verification comes later), and the legal name once identity is verified.
 */
export function AccountCard() {
  const { data: acc, reload } = useQuery(fetchMyAccount, { username: null, nextUsernameChange: null, phone: null } as MyAccount);
  const { data: verif } = useQuery(fetchMyVerification, null as MyVerification);
  const [user, setUser] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { setUser(acc.username ?? ''); setPhone(acc.phone ?? ''); }, [acc.username, acc.phone]);

  const locked = !!acc.nextUsernameChange && new Date(acc.nextUsernameChange).getTime() > Date.now();
  const days = acc.nextUsernameChange ? Math.max(0, Math.ceil((new Date(acc.nextUsernameChange).getTime() - Date.now()) / 864e5)) : 0;
  const cleanUser = user.toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 20);
  const dirty = cleanUser !== (acc.username ?? '') || phone.trim() !== (acc.phone ?? '');

  const save = async () => {
    if (!isLive) { setMsg({ ok: true, text: 'حُفظ.' }); return; }
    setBusy(true); setMsg(null);
    try {
      if (cleanUser && cleanUser !== (acc.username ?? '')) await setUsername(cleanUser);
      if (phone.trim() !== (acc.phone ?? '')) await setMyPhone(phone.trim());
      setMsg({ ok: true, text: 'حُفظ.' });
      reload();
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: space(3) }}>
      <View style={styles.row}>
        <Ionicons name="at" size={18} color={colors.primary} />
        <Label size={15} weight="heavy">الحساب</Label>
      </View>
      <Field label="اسم المستخدم" icon="at" value={cleanUser} onChangeText={setUser} autoCapitalize="none" autoCorrect={false}
        editable={!locked || !acc.username} placeholder="مثلاً shaneek_99" />
      <Label size={12} color={colors.muted} style={{ marginTop: -space(2) }}>
        {locked && acc.username ? `يمكنك تغييره بعد ${days} يوم.` : 'خاص بك وحدك: أحرف إنجليزية صغيرة وأرقام و _ و . (من 3 إلى 20).'}
      </Label>
      <Field label="رقم الهاتف" icon="call-outline" value={phone} onChangeText={(t) => setPhone(t.replace(/[^0-9+]/g, '').slice(0, 16))}
        keyboardType="phone-pad" placeholder="0791234567" />
      <Label size={12} color={colors.muted} style={{ marginTop: -space(2) }}>خاص بك ولا يظهر لأحد. التفعيل برسالة نصية قريباً.</Label>

      <Tap label="توثيق الهوية" onPress={() => router.push('/verify')} style={styles.verify} scaleTo={0.98}>
        <Ionicons name={verif?.status === 'approved' ? 'shield-checkmark' : 'finger-print'} size={20}
          color={verif?.status === 'approved' ? colors.success : colors.gold} />
        <View style={{ flex: 1, gap: 2 }}>
          <Label size={14} weight="bold">{verif?.status === 'approved' ? 'هويتك موثّقة' : verif?.status === 'pending' ? 'التوثيق قيد المراجعة' : 'وثّق هويتك'}</Label>
          {verif?.status === 'approved' && verif.legalName && <Label size={12} color={colors.textSoft}>{`${verif.legalName} • مقفول`}</Label>}
        </View>
        <Ionicons name={dirIcon('chevron-back')} size={18} color={colors.muted} />
      </Tap>

      {msg && <Label size={13} color={msg.ok ? colors.success : colors.danger} align="center">{msg.text}</Label>}
      {dirty && <Button label={busy ? '...' : 'احفظ'} onPress={busy ? undefined : save} />}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  verify: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(2) },
});
