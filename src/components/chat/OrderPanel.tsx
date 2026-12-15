// The open order at the top of a chat: what was bought (tap to open it), where it stands, how long is
// left, a reminder to the other side, and for the seller the buyer's delivery details.
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { remindOrder, type ChatOrderPanel } from '../../data/api';
import { errorText } from '../../lib/errors';
import { colors, radius, space } from '../../theme';
import { Label, Num, Price, Tap } from '../ui';
import { clockAt, ORDER_STEPS, orderStage, stepIndex, timeLeft } from './chatBits';
import { dirIcon } from '../../lib/rtl';
import { dateLocale } from '../../lib/lang';

const sinceText = (iso: string) => new Date(iso).toLocaleDateString(dateLocale, { month: 'long', year: 'numeric' });

function BuyerBox({ b }: { b: NonNullable<ChatOrderPanel['buyer']> }) {
  const [copied, setCopied] = useState(false);
  return (
    <View style={styles.buyerBox}>
      <View style={styles.rowLine}>
        <Ionicons name="person-circle-outline" size={16} color={colors.primary} />
        <Label size={13} weight="heavy">معلومات المشتري للتسليم</Label>
      </View>
      {b.playerUid ? (
        <View style={styles.rowLine}>
          <Label size={12} color={colors.muted}>معرّف اللاعب للتسليم</Label>
          <View style={{ flex: 1 }} />
          <Num size={15}>{b.playerUid}</Num>
          <Tap label="نسخ المعرّف" scaleTo={0.85} style={styles.copy}
            onPress={() => { Clipboard.setStringAsync(b.playerUid!).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
            <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={14} color={copied ? colors.success : colors.icon} />
            <Label size={11} color={copied ? colors.success : colors.icon}>{copied ? 'نُسخ' : 'نسخ'}</Label>
          </Tap>
        </View>
      ) : null}
      {(b.gameName || b.level) ? (
        <View style={styles.rowLine}>
          <Label size={12} color={colors.muted}>في اللعبة</Label>
          <View style={{ flex: 1 }} />
          {b.gameName ? <Label size={13} weight="bold">{b.gameName}</Label> : null}
          {b.level ? <Label size={12} color={colors.gold}>{`المستوى ${b.level}`}</Label> : null}
        </View>
      ) : null}
      <View style={styles.chips}>
        <View style={[styles.chip, b.verified && { backgroundColor: colors.successSoft }]}>
          <Ionicons name={b.verified ? 'shield-checkmark' : 'shield-outline'} size={12} color={b.verified ? colors.success : colors.muted} />
          <Label size={11} color={b.verified ? colors.success : colors.muted}>{b.verified ? 'موثّق بالهوية' : 'غير موثّق'}</Label>
        </View>
        <View style={styles.chip}><Label size={11} color={colors.textSoft}>{`مشتريات مكتملة: ${b.purchases}`}</Label></View>
        <View style={[styles.chip, b.disputes > 0 && { backgroundColor: colors.dangerSoft }]}>
          <Label size={11} color={b.disputes > 0 ? colors.danger : colors.textSoft}>{b.disputes > 0 ? `نزاعات: ${b.disputes}` : 'بلا نزاعات'}</Label>
        </View>
        <View style={styles.chip}><Label size={11} color={colors.textSoft}>{`مسجّل منذ ${sinceText(b.since)}`}</Label></View>
      </View>
    </View>
  );
}

export function OrderPanel({ o, onChanged }: { o: ChatOrderPanel; onChanged: () => void }) {
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, setTick] = useState(0);
  // Re-draws the «time left» once a minute.
  useEffect(() => { const t = setInterval(() => setTick((n) => n + 1), 60000); return () => clearInterval(t); }, []);
  const stage = orderStage(o.status, o.role);
  const step = stepIndex(o.status);
  const left = o.status === 'disputed' ? null : timeLeft(o.deadline);
  const waitingNext = !!o.remind.nextAt && new Date(o.remind.nextAt).getTime() > Date.now();
  const openOrder = () => router.push(`/order/${o.number}`);

  const remind = async () => {
    if (busy) return;
    setBusy(true); setError(null);
    try { await remindOrder(o.id); onChanged(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  // The main thing to do now, from this side.
  const main = o.role === 'seller'
    ? o.status === 'paid' ? { label: 'اقبل الطلب', icon: 'checkmark-circle' as const }
      : o.status === 'accepted' ? { label: 'سلّمت الطلب', icon: 'cube' as const } : null
    : o.status === 'delivered' ? { label: 'افحص وأكّد', icon: 'checkmark-done-circle' as const } : null;

  return (
    <View style={[styles.card, { borderColor: stage.tone }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={open ? 'تصغير بطاقة الطلب' : 'عرض بطاقة الطلب'} onPress={() => setOpen((v) => !v)} style={styles.head}>
        <Ionicons name="bag-handle" size={16} color={colors.gold} />
        <Label size={13} weight="heavy">طلب</Label>
        <Num size={13}>{o.number}</Num>
        <View style={[styles.stage, { backgroundColor: stage.soft }]}>
          <Label size={11} weight="bold" color={stage.tone}>{stage.text}</Label>
        </View>
        <View style={{ flex: 1 }} />
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
      </Pressable>
      {open && <>
        <Tap label={`عرض المنتج: ${o.title}`} scaleTo={0.98} onPress={() => (o.listingId ? router.push(`/listing/${o.listingId}`) : openOrder())}>
          <View style={styles.product}>
            <Image source={o.image} style={styles.img} contentFit="cover" />
            <View style={{ flex: 1, gap: 2 }}>
              <Label size={14} weight="bold" numberOfLines={2}>{o.title}</Label>
              <View style={styles.rowLine}>
                <Price value={o.total} size={14} />
                {o.quantity > 1 && <Label size={12} color={colors.muted}>{`× ${o.quantity}`}</Label>}
              </View>
            </View>
            <View style={styles.viewLink}>
              <Label size={12} weight="bold" color={colors.primaryBright}>عرض المنتج</Label>
              <Ionicons name={dirIcon('chevron-back')} size={14} color={colors.primaryBright} />
            </View>
          </View>
        </Tap>
        <View style={styles.steps}>
          {ORDER_STEPS.map((s, i) => (
            <View key={s} style={{ flex: 1, gap: 4 }}>
              <View style={[styles.bar, i <= step && { backgroundColor: o.status === 'disputed' && i === step ? colors.danger : colors.primary }]} />
              <Label size={11} color={i <= step ? colors.text : colors.muted} align="center">{s}</Label>
            </View>
          ))}
        </View>
        {left && (
          <View style={styles.rowLine}>
            <Ionicons name="time-outline" size={14} color={stage.tone} />
            <Label size={12} color={stage.tone}>
              {o.status === 'paid' ? `مهلة القبول: ${left}` : o.status === 'accepted' ? `مهلة التسليم: ${left}` : `يُؤكَّد تلقائياً: ${left}`}
            </Label>
          </View>
        )}
        {o.buyer && <BuyerBox b={o.buyer} />}
        <View style={styles.actions}>
          {main && (
            <Tap label={main.label} onPress={openOrder} style={[styles.btn, styles.btnMain]}>
              <Ionicons name={main.icon} size={16} color={colors.onPrimary} />
              <Label size={13} weight="heavy" color={colors.onPrimary}>{main.label}</Label>
            </Tap>
          )}
          {o.remind.allowed && (
            <Tap label={o.role === 'buyer' ? 'ذكّر البائع' : 'ذكّر المشتري'} onPress={waitingNext || busy ? undefined : remind}
              style={[styles.btn, (waitingNext || busy) && { opacity: 0.55 }]}>
              <Ionicons name="alarm-outline" size={16} color={colors.text} />
              <Label size={13} weight="bold">{busy ? '...' : o.role === 'buyer' ? 'ذكّر البائع' : 'ذكّر المشتري'}</Label>
            </Tap>
          )}
          <Tap label={o.status === 'disputed' ? 'تفاصيل النزاع' : 'مشكلة في الطلب؟'} onPress={openOrder} style={styles.btn}>
            <Ionicons name={o.status === 'disputed' ? 'alert-circle' : 'help-buoy-outline'} size={16} color={o.status === 'disputed' ? colors.danger : colors.text} />
            <Label size={13} weight="bold">{o.status === 'disputed' ? 'النزاع' : main ? 'الطلب' : 'مشكلة؟'}</Label>
          </Tap>
        </View>
        {o.remind.allowed && (
          <Label size={11} color={colors.muted}>
            {waitingNext
              ? `التذكير التالي متاح الساعة ${clockAt(o.remind.nextAt!)}.`
              : `يصل التذكير إشعاراً ${o.role === 'buyer' ? 'للبائع' : 'للمشتري'}، مرة واحدة كل ${o.remind.hours === 1 ? 'ساعة' : o.remind.hours === 2 ? 'ساعتين' : `${o.remind.hours} ساعات`}.`}
          </Label>
        )}
        {error && <Label size={12} color={colors.danger}>{error}</Label>}
      </>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: space(4), marginBottom: space(2), padding: space(3), gap: space(3), borderRadius: radius.lg, borderWidth: 1.5, backgroundColor: colors.surface },
  head: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  stage: { paddingHorizontal: space(2), paddingVertical: 2, borderRadius: radius.pill },
  product: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  img: { width: 56, height: 56, borderRadius: radius.md, backgroundColor: colors.surfaceRaised },
  viewLink: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  steps: { flexDirection: 'row', gap: space(1) },
  bar: { height: 4, borderRadius: 2, backgroundColor: colors.line },
  rowLine: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  actions: { flexDirection: 'row', gap: space(2), flexWrap: 'wrap' },
  btn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space(3), height: 38, borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.line,
  },
  btnMain: { backgroundColor: colors.primary, borderColor: colors.primary },
  buyerBox: { gap: space(2), padding: space(3), borderRadius: radius.md, backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.lineStrong },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space(1) },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: space(2), paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.surfaceRaised },
  copy: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: space(2), paddingVertical: 4, borderRadius: radius.pill, backgroundColor: colors.surface },
});
