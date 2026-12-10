import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Field, requireAuth } from '../../src/components/kit';
import { Button, Card, Label, Screen, ScreenHeader } from '../../src/components/ui';
import { submitVerification } from '../../src/data/api';
import { useAuth } from '../../src/lib/auth';
import { errorText } from '../../src/lib/errors';
import { pickMedia, type Picked } from '../../src/lib/upload';
import { colors, radius, space } from '../../src/theme';

function DocSlot({ label, hint, value, onPick }: { label: string; hint: string; value: Picked | null; onPick: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPick} style={styles.slot}>
      {value ? <Image source={{ uri: value.uri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      <View style={styles.slotInner}>
        <Ionicons name={value ? 'checkmark-circle' : 'camera-outline'} size={26} color={value ? colors.success : '#A78BFA'} />
        <Label size={13} weight="bold" align="center">{label}</Label>
        {!value && <Label size={11} color={colors.muted} align="center">{hint}</Label>}
      </View>
    </Pressable>
  );
}

/**
 * Seller identity check (KYC). The national number is encrypted in the database and the
 * photos go to a private bucket that only the seller and admins can open.
 */
function VerifyScreen() {
  const { profile } = useAuth();
  const [nid, setNid] = useState('');
  const [doc, setDoc] = useState<Picked | null>(null);
  const [selfie, setSelfie] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async () => {
    if (!doc || !selfie || nid.replace(/\D/g, '').length !== 10) { setMsg({ ok: false, text: 'عبّي الرقم الوطني (10 أرقام) وارفع الصورتين.' }); return; }
    setBusy(true); setMsg(null);
    try { await submitVerification(nid, doc, selfie); setMsg({ ok: true, text: 'وصل طلب التوثيق. الإدارة بتراجعه وبتوصلك النتيجة بالإشعارات.' }); }
    catch (e) { setMsg({ ok: false, text: errorText(e) }); } finally { setBusy(false); }
  };

  if (!profile?.store_id) {
    return <Screen><ScreenHeader title="توثيق المتجر" /><Label color={colors.textSoft} align="center">التوثيق للمتاجر المفعّلة بس. افتح متجرك أول.</Label></Screen>;
  }
  return (
    <Screen>
      <ScreenHeader title="توثيق المتجر" />
      <Card style={styles.intro}>
        <Ionicons name="shield-checkmark" size={28} color={colors.gold} />
        <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>
          المتاجر الموثّقة بتاخد شارة التوثيق، وحدود أسعار ومنتجات أعلى، وثقة أكثر من المشترين.
        </Label>
      </Card>
      <View style={{ gap: space(4), marginTop: space(4) }}>
        <Field label="الرقم الوطني" icon="card-outline" keyboardType="number-pad" maxLength={10} value={nid} onChangeText={setNid} placeholder="10 أرقام" />
        <View style={{ flexDirection: 'row', gap: space(3) }}>
          <DocSlot label="صورة الهوية" hint="الوجه الأمامي واضح" value={doc} onPick={async () => { const [p] = await pickMedia(); if (p) setDoc(p); }} />
          <DocSlot label="سيلفي مع الهوية" hint="وجهك والهوية بنفس الصورة" value={selfie} onPick={async () => { const [p] = await pickMedia({ camera: true }); if (p) setSelfie(p); }} />
        </View>
        <View style={styles.note}>
          <Ionicons name="lock-closed" size={15} color={colors.gold} />
          <Label size={12} color={colors.textSoft} style={{ flex: 1 }}>الرقم الوطني بينحفظ مشفّر، والصور خاصة وما حدا بيشوفها غير فريق المراجعة.</Label>
        </View>
        {msg && <Label size={14} color={msg.ok ? colors.success : colors.danger} align="center">{msg.text}</Label>}
        <Button label={busy ? '...' : 'أرسل للتوثيق'} icon="send" variant="gold" onPress={busy ? undefined : submit} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  slot: { flex: 1, height: 150, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.lineStrong, overflow: 'hidden', backgroundColor: colors.surface },
  slotInner: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, padding: space(2), backgroundColor: 'rgba(13,9,32,0.45)' },
  note: { flexDirection: 'row', alignItems: 'center', gap: space(2), padding: space(3), borderRadius: radius.md, backgroundColor: colors.goldSoft },
});

export default requireAuth(VerifyScreen, 'توثيق المتجر');
