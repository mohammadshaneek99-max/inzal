import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Chip, Field, requireAuth } from '../src/components/kit';
import { Button, Card, Label, Screen, ScreenHeader, Tap } from '../src/components/ui';
import { STORE_EDITION } from '../src/lib/edition';
import {
  docTypeNames, fetchMyPlayerIdentity, fetchMyVerification, submitVerification,
  type DocType, type MyVerification, type PlayerIdentity,
} from '../src/data/api';
import { useAuth } from '../src/lib/auth';
import { errorText } from '../src/lib/errors';
import { isLive } from '../src/lib/supabase';
import { pickMedia, type Picked } from '../src/lib/upload';
import { PledgeRecorder } from '../src/components/PledgeRecorder';
import { useQuery } from '../src/lib/useQuery';
import { colors, radius, space } from '../src/theme';

const MAX_VIDEO_SECONDS = 45;
const docKeys: DocType[] = ['national_id', 'passport', 'driving_license'];
/** How the document is named inside the pledge («وهاي هويتي»). */
const docMine: Record<DocType, string> = { national_id: 'هويتي', passport: 'جواز سفري', driving_license: 'رخصة قيادتي' };
const numberLabel: Record<DocType, string> = { national_id: 'الرقم الوطني', passport: 'رقم الجواز', driving_license: 'رقم الرخصة' };

/**
 * Identity verification for the person (buyer, seller, withdrawals): a photo of the original
 * document and a short video holding it while reading a pledge, both taken with the camera.
 * Needed for accounts, withdrawals and larger amounts; Metro and small amounts never need it.
 */
function VerifyScreen() {
  const { profile } = useAuth();
  const { data: mine, reload } = useQuery(fetchMyVerification, null as MyVerification);
  const { data: player, loading: playerLoading } = useQuery(fetchMyPlayerIdentity, null as PlayerIdentity | null);
  const [docType, setDocType] = useState<DocType>('national_id');
  const [legalName, setLegalName] = useState('');
  const [num, setNum] = useState('');
  const [doc, setDoc] = useState<Picked | null>(null);
  const [video, setVideo] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const cleanNum = docType === 'national_id' ? num.replace(/\D/g, '').slice(0, 10) : num.replace(/[^0-9A-Za-z]/g, '').toUpperCase().slice(0, 20);
  const numOk = docType === 'national_id' ? /^\d{10}$/.test(cleanNum) : /^[0-9A-Z]{5,20}$/.test(cleanNum);
  const nameOk = legalName.trim().split(/\s+/).length >= 2 && legalName.trim().length >= 6;
  const role = profile?.store_id ? 'بصفتي تاجراً' : 'بصفتي عميلاً';
  // Numbers and Latin names are isolated (FSI…PDI) so they don't reorder the Arabic around them.
  const iso = (t: string) => `\u2068${t}\u2069`;
  const [recording, setRecording] = useState(false);
  const pledge = `أنا ${legalName.trim() || '[اسمك الكامل]'}، ${numberLabel[docType]} ${numOk ? iso(cleanNum) : '[الرقم]'}، وهذه ${docMine[docType]}. `
    + `معرّف (ID) حسابي في ببجي ${player?.playerId ? iso(player.playerId) : '[المعرّف]'} واسمي في اللعبة ${player?.gameName ? iso(player.gameName) : '[اسمك في اللعبة]'}. `
    + `أنا مسؤول عن كل ما أفعله في تطبيق إنزال ${role}.`;

  const needsPlayer = !playerLoading && (!player?.playerId || !player?.gameName);
  const submit = async () => {
    if (needsPlayer) return setMsg({ ok: false, text: 'أضف معرّف اللاعب (ID) واسمك في اللعبة من ملفك الشخصي أولاً، لأنهما جزء من نص الفيديو.' });
    if (!nameOk) return setMsg({ ok: false, text: 'أدخل اسمك الكامل كما هو في الوثيقة.' });
    if (!numOk) return setMsg({ ok: false, text: docType === 'national_id' ? 'الرقم الوطني 10 أرقام.' : 'رقم الوثيقة من 5 إلى 20 حرفاً ورقماً.' });
    if (!doc || !video) return setMsg({ ok: false, text: 'صوّر الوثيقة وسجّل فيديو التحقق.' });
    if (!isLive) return setMsg({ ok: true, text: 'وصل طلب التوثيق.' });
    setBusy(true); setMsg(null);
    try {
      await submitVerification({ docType, docNumber: cleanNum, legalName: legalName.trim(), idDoc: doc, video });
      setMsg({ ok: true, text: 'وصل طلب التوثيق. تراجعه الإدارة وتصلك النتيجة في الإشعارات.' });
      reload();
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  if (mine?.status === 'approved') {
    return (
      <Screen>
        <ScreenHeader title="توثيق الهوية" />
        <Card style={[styles.state, { borderColor: colors.success }]}>
          <Ionicons name="shield-checkmark" size={40} color={colors.success} />
          <Label size={18} weight="heavy" align="center">هويتك موثّقة</Label>
          <Label size={15} align="center">{mine.legalName ?? ''}</Label>
          <View style={styles.lockRow}>
            <Ionicons name="lock-closed" size={14} color={colors.gold} />
            <Label size={12} color={colors.textSoft}>{`${docTypeNames[mine.docType]} • الاسم مقفل. لأي تعديل راسل الدعم.`}</Label>
          </View>
        </Card>
      </Screen>
    );
  }
  if (mine?.status === 'pending') {
    return (
      <Screen>
        <ScreenHeader title="توثيق الهوية" />
        <Card style={[styles.state, { borderColor: colors.gold }]}>
          <Ionicons name="time-outline" size={40} color={colors.gold} />
          <Label size={17} weight="heavy" align="center">طلبك لدى الإدارة</Label>
          <Label size={13} color={colors.textSoft} align="center">سيصلك إشعار فور مراجعته.</Label>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader title="توثيق الهوية" />
      {mine?.status === 'rejected' && (
        <Card style={{ borderColor: colors.danger, gap: space(1), marginBottom: space(3) }}>
          <Label size={14} weight="heavy" color={colors.danger}>رُفض الطلب السابق</Label>
          <Label size={13} color={colors.textSoft}>{mine.rejectReason ? `السبب: ${mine.rejectReason}` : 'أعد التصوير بوضوح واقرأ النص كاملاً.'}</Label>
        </Card>
      )}
      <Card style={{ gap: space(2) }}>
        <Label size={14} weight="heavy">لماذا التوثيق؟</Label>
        <Label size={13} color={colors.textSoft}>
          {STORE_EDITION ? 'يثبت أن صاحب الحساب شخص حقيقي، ويحمي من انتحال الشخصية والاحتيال.'
            : 'مطلوب لشراء الحسابات وبيعها، وللسحب، وللبيع بما يتجاوز ⁦$50⁩ أو الشراء بما يتجاوز ⁦$100⁩. المترو والمبالغ الصغيرة لا تتطلب توثيقاً.'}
        </Label>
      </Card>

      {needsPlayer && (
        <Card style={{ borderColor: colors.warn, gap: space(2), marginTop: space(3) }}>
          <Label size={14} weight="heavy">قبل أن تبدأ</Label>
          <Label size={13} color={colors.textSoft}>أضف معرّف اللاعب (ID) واسمك في اللعبة، لأنك ستقرؤهما في فيديو التحقق.</Label>
          <Button size="sm" label="إضافة معرّف اللاعب" icon="game-controller-outline" variant="outline" onPress={() => router.push('/profile')} />
        </Card>
      )}

      <Label size={15} weight="heavy" style={styles.h}>1. الوثيقة</Label>
      <View style={styles.chips}>
        {docKeys.map((k) => <Chip key={k} label={docTypeNames[k]} active={docType === k} onPress={() => { setDocType(k); setNum(''); }} />)}
      </View>
      <View style={{ gap: space(4), marginTop: space(3) }}>
        <Field label="الاسم الكامل (كما في الوثيقة)" icon="person-outline" value={legalName} onChangeText={setLegalName} placeholder="الاسم الرباعي" />
        <Field label={numberLabel[docType]} icon="card-outline" value={cleanNum} onChangeText={setNum}
          keyboardType={docType === 'national_id' ? 'number-pad' : 'default'} autoCapitalize="characters"
          placeholder={docType === 'national_id' ? '10 أرقام' : 'كما هو في الوثيقة'} />
      </View>

      <Label size={15} weight="heavy" style={styles.h}>2. طريقة التصوير</Label>
      <Card style={{ gap: space(3) }}>
        <ExampleFrame />
        {[
          'وجهك كاملاً وواضحاً، دون نظارة شمسية أو كمامة.',
          'أمسك الوثيقة الأصلية (لا صورة عنها) بجانب وجهك، على أن تكون الكتابة مقروءة.',
          'إضاءة جيدة، ودون ضوء خلفك.',
          'اقرأ النص أدناه كاملاً بصوت واضح.',
        ].map((t) => (
          <View key={t} style={styles.tip}>
            <Ionicons name="checkmark-circle" size={16} color={colors.success} />
            <Label size={13} color={colors.textSoft} style={{ flexShrink: 1 }}>{t}</Label>
          </View>
        ))}
      </Card>

      <Label size={15} weight="heavy" style={styles.h}>3. اقرأ هذا النص في الفيديو</Label>
      <Card style={{ borderColor: colors.primary }}>
        <Label size={16} style={styles.pledge}>{pledge}</Label>
      </Card>

      <View style={{ flexDirection: 'row', gap: space(3), marginTop: space(4) }}>
        <Slot label="صورة الوثيقة" hint="بالكاميرا أو من الصور، الوجه الأمامي" icon="card-outline" done={!!doc} preview={doc?.uri}
          onPick={async () => { const [p] = await pickMedia({ camera: true }); if (p) setDoc(p); }} />
        <Slot label="فيديو التحقق" hint={`حتى ${MAX_VIDEO_SECONDS} ثانية، والنص يظهر أمامك أثناء التسجيل`} icon="videocam-outline" done={!!video}
          onPick={Platform.OS === 'web' ? async () => { const [v] = await pickMedia({ video: true, camera: true, maxSeconds: MAX_VIDEO_SECONDS, frontCamera: true }); if (v) setVideo(v); } : () => setRecording(true)} />
      </View>

      <Pressable accessibilityRole="button" onPress={async () => { const [p] = await pickMedia(); if (p) setDoc(p); }} hitSlop={8} style={{ marginTop: space(3) }}>
        <Label size={14} weight="bold" color={colors.primaryBright} align="center">أو اختر صورة الوثيقة من صور هاتفك</Label>
      </Pressable>

      <PledgeRecorder visible={recording} text={pledge} maxSeconds={MAX_VIDEO_SECONDS}
        onDone={(v) => { setVideo(v); setRecording(false); }} onClose={() => setRecording(false)} />

      <View style={styles.note}>
        <Ionicons name="lock-closed" size={15} color={colors.gold} />
        <Label size={12} color={colors.textSoft} style={{ flex: 1 }}>
          يُحفظ الرقم مشفّراً، وتُحفظ الصورة والفيديو في مخزن خاص لا يفتحه إلا فريق المراجعة، ويُسجَّل كل فتح. يُقفل اسمك بعد التوثيق.
        </Label>
      </View>
      {msg && <Label size={14} color={msg.ok ? colors.success : colors.danger} align="center" style={{ marginTop: space(3) }}>{msg.text}</Label>}
      <Button label={busy ? 'جارٍ الرفع...' : 'إرسال للتوثيق'} icon="send" style={{ marginTop: space(3) }}
        onPress={busy || msg?.ok ? undefined : submit} />
    </Screen>
  );
}

/** A simple guide of the shot: the face in the middle and the document held beside it. */
function ExampleFrame() {
  return (
    <View style={styles.frame} accessibilityLabel="مثال: وجهك في المنتصف والوثيقة بجانبه">
      <View style={styles.face}><Ionicons name="person" size={54} color={colors.icon} /></View>
      <View style={styles.card}>
        <View style={styles.cardPhoto} />
        <View style={{ flex: 1, gap: 4 }}>
          <View style={[styles.cardLine, { width: '90%' }]} />
          <View style={[styles.cardLine, { width: '70%' }]} />
          <View style={[styles.cardLine, { width: '50%' }]} />
        </View>
      </View>
      <View style={styles.frameTag}><Label size={11} weight="bold" color={colors.onPrimary}>مثال</Label></View>
    </View>
  );
}

function Slot({ label, hint, done, preview, icon, onPick }: {
  label: string; hint: string; done: boolean; preview?: string; icon: 'card-outline' | 'videocam-outline'; onPick: () => void;
}) {
  return (
    <Tap label={label} onPress={onPick} style={[styles.slot, done && { borderStyle: 'solid', borderColor: colors.success }]} scaleTo={0.97}>
      {preview && icon === 'card-outline' ? <Image source={{ uri: preview }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      <View style={styles.slotInner}>
        <Ionicons name={done ? 'checkmark-circle' : icon} size={28} color={done ? colors.success : colors.icon} />
        <Label size={13} weight="bold" align="center">{label}</Label>
        <Label size={11} color={done ? colors.success : colors.muted} align="center">{done ? 'جاهز • اضغط للإعادة' : hint}</Label>
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  h: { marginTop: space(5), marginBottom: space(2) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  state: { alignItems: 'center', gap: space(2), paddingVertical: space(6) },
  lockRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tip: { flexDirection: 'row', alignItems: 'flex-start', gap: space(2) },
  pledge: { lineHeight: 30 },
  frame: {
    height: 170, borderRadius: radius.lg, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space(3), overflow: 'hidden',
  },
  face: { width: 96, height: 120, borderRadius: 48, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  card: { width: 104, height: 66, borderRadius: radius.sm, borderWidth: 2, borderColor: colors.primary, flexDirection: 'row', alignItems: 'center', gap: 6, padding: 6, backgroundColor: colors.surface },
  cardPhoto: { width: 26, height: 34, borderRadius: 4, backgroundColor: colors.surfaceHigh },
  cardLine: { height: 5, borderRadius: 3, backgroundColor: colors.surfaceHigh },
  frameTag: { position: 'absolute', top: 8, start: 8, backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 1 },
  slot: {
    flex: 1, height: 150, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.lineStrong,
    overflow: 'hidden', backgroundColor: colors.surface,
  },
  slotInner: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, padding: space(2), backgroundColor: 'rgba(14,15,17,0.45)' },
  note: { flexDirection: 'row', alignItems: 'center', gap: space(2), padding: space(3), borderRadius: radius.md, backgroundColor: colors.goldSoft, marginTop: space(4) },
});

export default requireAuth(VerifyScreen, 'توثيق الهوية');
