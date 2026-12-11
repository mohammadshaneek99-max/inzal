import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import { Field, requireAuth } from '../src/components/kit';
import { Button, Card, Label, Num, Screen, ScreenHeader } from '../src/components/ui';
import { applyReferral, fetchReferral } from '../src/data/api';
import { errorText } from '../src/lib/errors';
import { useQuery } from '../src/lib/useQuery';
import { colors, radius, space } from '../src/theme';

function ReferralScreen() {
  const { data: r } = useQuery(fetchReferral, null as Awaited<ReturnType<typeof fetchReferral>> | null);
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const invite = r ? `جرّب «إنزال - وصلك مضمون» لشراء حسابات ببجي وخدماتها بأمان عن طريق الوسيط المضمون. استخدم رمز الدعوة: ${r.code}` : '';

  return (
    <Screen>
      <ScreenHeader title="ادعُ أصدقاءك" />
      <Card glow style={{ alignItems: 'center', gap: space(3), paddingVertical: space(6) }}>
        <Ionicons name="gift" size={40} color={colors.gold} />
        <Label size={14} color={colors.textSoft} align="center">رمزك الخاص</Label>
        <Pressable accessibilityRole="button" accessibilityLabel="نسخ الرمز"
          onPress={async () => { if (r) { await Clipboard.setStringAsync(r.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } }} style={styles.code}>
          <Num size={28} color={colors.gold}>{r?.code ?? '...'}</Num>
          <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={20} color={colors.textSoft} />
        </Pressable>
        <Button label="مشاركة الدعوة" icon="share-social" style={{ alignSelf: 'stretch' }} onPress={() => invite && Share.share({ message: invite })} />
      </Card>
      <View style={styles.stats}>
        <Card style={styles.stat}><Num size={22}>{r?.invited ?? 0}</Num><Label size={12} color={colors.muted} align="center">سجّلوا برمزك</Label></Card>
        <Card style={styles.stat}><Num size={22} color={colors.success}>{r?.buyers ?? 0}</Num><Label size={12} color={colors.muted} align="center">أتمّوا أول عملية شراء</Label></Card>
      </View>
      <Label size={12} color={colors.muted} align="center" style={{ marginTop: space(2) }}>سنعلن عن مكافآت الدعوات قريباً.</Label>

      <Card style={{ gap: space(3), marginTop: space(5) }}>
        <Label size={15} weight="bold">لديك رمز من صديقك؟</Label>
        <Field placeholder="الرمز" autoCapitalize="characters" value={code} onChangeText={setCode} maxLength={12} />
        {msg && <Label size={13} color={msg.ok ? colors.success : colors.danger}>{msg.text}</Label>}
        <Button label="تفعيل الرمز" variant="outline" onPress={!code.trim() ? undefined : async () => {
          setMsg(null);
          try { await applyReferral(code); setMsg({ ok: true, text: 'رُبط حسابك برمز صديقك.' }); } catch (e) { setMsg({ ok: false, text: errorText(e) }); }
        }} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  code: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(5), paddingVertical: space(2), borderRadius: radius.md, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.lineStrong },
  stats: { flexDirection: 'row', gap: space(3), marginTop: space(3) },
  stat: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: space(4) },
});

export default requireAuth(ReferralScreen, 'ادعُ أصدقاءك');
