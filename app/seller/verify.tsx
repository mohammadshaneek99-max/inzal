import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Field, requireAuth } from '../../src/components/kit';
import { Button, Card, Label, Screen, ScreenHeader } from '../../src/components/ui';
import { fetchMyStoreIdentity, fetchMyVerificationStatus, submitVerification } from '../../src/data/api';
import { countryName, INTERNATIONAL_PRICE_CAP, LOCAL_COUNTRY } from '../../src/data/countries';
import { useAuth } from '../../src/lib/auth';
import { errorText } from '../../src/lib/errors';
import { pickMedia, type Picked } from '../../src/lib/upload';
import { useQuery } from '../../src/lib/useQuery';
import { colors, radius, space } from '../../src/theme';

const MAX_VIDEO_SECONDS = 15;

function Slot({ label, hint, done, preview, icon, onPick }: {
  label: string; hint: string; done: boolean; preview?: string; icon: 'card-outline' | 'videocam-outline'; onPick: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ checked: done }} onPress={onPick} style={styles.slot}>
      {preview ? <Image source={{ uri: preview }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      <View style={styles.slotInner}>
        <Ionicons name={done ? 'checkmark-circle' : icon} size={28} color={done ? colors.success : colors.icon} />
        <Label size={13} weight="bold" align="center">{label}</Label>
        <Label size={11} color={done ? colors.success : colors.muted} align="center">{done ? 'جاهز • اضغط للتغيير' : hint}</Label>
      </View>
    </Pressable>
  );
}

/**
 * Seller identity check (KYC): legal name, national number (stored encrypted), a photo of the
 * ID, and a 10–15 second video of the seller reading the pledge while showing the original ID.
 * Files go to the private «verification» bucket that only the seller and admins can open.
 */
function VerifyScreen() {
  const { profile } = useAuth();
  const { data: store } = useQuery(() => fetchMyStoreIdentity(profile?.store_id), null, [profile?.store_id]);
  const { data: vStatus } = useQuery(fetchMyVerificationStatus, null as string | null);
  const [legalName, setLegalName] = useState('');
  const [nid, setNid] = useState('');
  const [doc, setDoc] = useState<Picked | null>(null);
  const [video, setVideo] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const digits = nid.replace(/\D/g, '');
  const nameOk = legalName.trim().split(/\s+/).length >= 2 && legalName.trim().length >= 6;
  const pledge = `أنا ${legalName.trim() || '[اسمك الرباعي]'}، رقمي الوطني ${digits.length === 10 ? digits : '[رقمك الوطني]'}، صاحب متجر ${store?.name?.replace(/^متجر\s+/, '') ?? '[اسم المتجر]'}، أتعهد بعدم استرجاع أي حساب أبيعه عبر تطبيق إنزال، وأتحمل كامل المسؤولية القانونية عن ذلك.`;

  const recordVideo = async () => {
    const [v] = await pickMedia({ video: true, camera: true, maxSeconds: MAX_VIDEO_SECONDS, frontCamera: true });
    if (v) setVideo(v);
  };

  const submit = async () => {
    if (!nameOk) { setMsg({ ok: false, text: 'اكتب اسمك الكامل زي ما هو على الهوية.' }); return; }
    if (digits.length !== 10) { setMsg({ ok: false, text: 'الرقم الوطني لازم يكون 10 أرقام.' }); return; }
    if (!doc || !video) { setMsg({ ok: false, text: 'ارفع صورة الهوية وصوّر فيديو التحقق.' }); return; }
    setBusy(true); setMsg(null);
    try {
      await submitVerification({ nationalId: digits, legalName: legalName.trim(), idDoc: doc, video });
      setMsg({ ok: true, text: 'وصل طلب التوثيق. الإدارة بتراجعه وبتوصلك النتيجة بالإشعارات.' });
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  if (!profile?.store_id) {
    return <Screen><ScreenHeader title="توثيق المتجر" /><Label color={colors.textSoft} align="center">التوثيق للمتاجر المفعّلة بس. افتح متجرك أول.</Label></Screen>;
  }
  if (store?.idVerified) {
    return (
      <Screen>
        <ScreenHeader title="توثيق المتجر" />
        <Card style={[styles.intro, { borderColor: colors.success }]}>
          <Ionicons name="shield-checkmark" size={30} color={colors.success} />
          <Label size={15} weight="heavy" style={{ flex: 1 }}>متجرك «موثق بالهوية» ✓</Label>
        </Card>
      </Screen>
    );
  }

  if (vStatus === 'pending' && !msg?.ok) {
    return (
      <Screen>
        <ScreenHeader title="توثيق المتجر" />
        <Card style={[styles.intro, { borderColor: colors.gold }]}>
          <Ionicons name="time-outline" size={30} color={colors.gold} />
          <Label size={15} weight="heavy" style={{ flex: 1 }}>طلب التوثيق عند الإدارة. بيوصلك إشعار بالنتيجة.</Label>
        </Card>
      </Screen>
    );
  }

  const international = store && store.country !== LOCAL_COUNTRY;
  return (
    <Screen>
      <ScreenHeader title="توثيق المتجر" />
      {vStatus === 'rejected' && (
        <Card style={{ borderColor: colors.danger, gap: space(1), marginBottom: space(3) }}>
          <Label size={14} weight="heavy" color={colors.danger}>انرفض طلب التوثيق السابق</Label>
          <Label size={12} color={colors.textSoft}>تأكد إنه الصورة واضحة، والاسم والرقم مطابقين للهوية، وإنك قرأت التعهد كامل بالفيديو.</Label>
        </Card>
      )}
      <Card style={styles.intro}>
        <Ionicons name="shield-checkmark" size={28} color={colors.gold} />
        <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>
          المتجر الموثّق بالهوية بياخد شارة «موثق بالهوية»، وحدود أسعار ومنتجات أعلى، وثقة أكثر من المشترين.
        </Label>
      </Card>
      {international && (
        <Card style={[styles.intro, { marginTop: space(3), borderColor: colors.warn }]}>
          <Ionicons name="earth" size={24} color={colors.warn} />
          <Label size={12} color={colors.textSoft} style={{ flex: 1 }}>
            {`متجرك مسجّل من ${countryName(store?.country)} (تاجر دولي). لحد ما تتوثّق بهوية أردنية: الحد الأعلى للمنتج $${INTERNATIONAL_PRICE_CAP}، وأرباحك بتضل محجوزة ضعف مدة الضمان.`}
          </Label>
        </Card>
      )}

      <View style={{ gap: space(4), marginTop: space(4) }}>
        <Field label="الاسم الكامل (زي الهوية)" icon="person-outline" value={legalName} onChangeText={setLegalName} placeholder="الاسم الرباعي" />
        <Field label="الرقم الوطني" icon="card-outline" keyboardType="number-pad" maxLength={10} value={nid} onChangeText={setNid} placeholder="10 أرقام" />

        <Card style={{ gap: space(2), borderColor: colors.primaryBright }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
            <Ionicons name="mic-outline" size={20} color={colors.gold} />
            <Label size={15} weight="heavy">اقرأ هالإقرار بالفيديو</Label>
          </View>
          <Label size={15} style={styles.pledge}>{pledge}</Label>
          <Label size={12} color={colors.muted}>
            {`صوّر فيديو من ${10} لـ ${MAX_VIDEO_SECONDS} ثانية: وجهك واضح، وهويتك الأصلية (مش صورة) قدام الكاميرا، واقرأ الإقرار بصوت مسموع.`}
          </Label>
        </Card>

        <View style={{ flexDirection: 'row', gap: space(3) }}>
          <Slot label="صورة الهوية" hint="الوجه الأمامي واضح" icon="card-outline" done={!!doc} preview={doc?.uri}
            onPick={async () => { const [p] = await pickMedia(); if (p) setDoc(p); }} />
          <Slot label="فيديو التحقق" hint={`صوّر ${MAX_VIDEO_SECONDS} ثانية بالكاميرا الأمامية`} icon="videocam-outline" done={!!video}
            onPick={recordVideo} />
        </View>

        <View style={styles.note}>
          <Ionicons name="lock-closed" size={15} color={colors.gold} />
          <Label size={12} color={colors.textSoft} style={{ flex: 1 }}>الرقم الوطني بينحفظ مشفّر، والصورة والفيديو بمخزن خاص ما حدا بيفتحه غير فريق المراجعة، وكل فتح بيتسجّل.</Label>
        </View>
        {msg && <Label size={14} color={msg.ok ? colors.success : colors.danger} align="center">{msg.text}</Label>}
        <Button label={busy ? 'عم يرفع...' : 'أرسل للتوثيق'} icon="send" variant="gold" onPress={busy || msg?.ok ? undefined : submit} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  pledge: { lineHeight: 26, padding: space(3), borderRadius: radius.md, backgroundColor: colors.primarySoft },
  slot: { flex: 1, height: 160, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.lineStrong, overflow: 'hidden', backgroundColor: colors.surface },
  slotInner: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, padding: space(2), backgroundColor: 'rgba(14,15,17,0.45)' },
  note: { flexDirection: 'row', alignItems: 'center', gap: space(2), padding: space(3), borderRadius: radius.md, backgroundColor: colors.goldSoft },
});

export default requireAuth(VerifyScreen, 'توثيق المتجر');
