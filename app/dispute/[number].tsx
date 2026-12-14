import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';
import { ConfirmDialog, EmptyState, Field, requireAuth } from '../../src/components/kit';
import { SkeletonDetail } from '../../src/components/Skeleton';
import { Button, Card, Label, Num, Screen, ScreenHeader } from '../../src/components/ui';
import { fetchOrder, openDispute, type OrderDetail } from '../../src/data/api';
import { useAuth } from '../../src/lib/auth';
import { useQuery } from '../../src/lib/useQuery';
import { ar } from '../../src/i18n/ar';
import { errorText } from '../../src/lib/errors';
import { isLive } from '../../src/lib/supabase';
import { pickMedia, type Picked } from '../../src/lib/upload';
import { colors, radius, space } from '../../src/theme';

/** Why this order can't take a dispute right now, or null when it can. */
function blockedReason(o: OrderDetail): string | null {
  if (!o.isBuyer) return 'فتح النزاع متاح للمشتري فقط.';
  if (o.status === 'disputed') return 'يوجد نزاع مفتوح على هذا الطلب، و«دعم إنزال» يراجعه. تابعه من صفحة الطلب.';
  if (o.resolutionNote) return 'صدر قرار «دعم إنزال» في هذا الطلب، ولا يمكن فتح نزاع جديد عليه.';
  if (o.status === 'accepted' || o.status === 'delivered') return null;
  if (o.status === 'completed' && o.disputeUntil && new Date(o.disputeUntil) > new Date()) return null;
  if (o.status === 'completed') return 'انتهت فترة الضمان لهذا الطلب، ولا يمكن فتح نزاع عليه. إن كانت هناك مشكلة فراسل الدعم.';
  if (o.status === 'paid') return 'لم يقبل البائع الطلب بعد. إن أردت فيمكنك إلغاؤه واسترداد مبلغك من صفحة الطلب.';
  return 'هذا الطلب مُغلق ولا يمكن فتح نزاع عليه.';
}

function DisputeScreen() {
  const { number } = useLocalSearchParams<{ number: string }>();
  const { session } = useAuth();
  const { data: order, loading, error: loadError, reload } = useQuery(() => fetchOrder(number, session?.user.id), null as OrderDetail | null, [number, session?.user.id]);
  const [reason, setReason] = useState(0);
  const [details, setDetails] = useState('');
  const [files, setFiles] = useState<Picked[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  // Checks first, then a confirmation: opening a dispute freezes the money and brings support in.
  const ask = () => {
    if (details.trim().length < 10) { setError('اشرح المشكلة في 10 أحرف على الأقل ليتمكن «دعم إنزال» من مساعدتك.'); return; }
    setError(null); setAsking(true);
  };
  const submit = async () => {
    setAsking(false);
    if (!isLive) return;
    setBusy(true); setError(null);
    try {
      if (!order) { setError('لم نعثر على هذا الطلب، أو أنه ليس لك.'); return; }
      await openDispute(order.id, `${ar.dispute.reasons[reason]}: ${details.trim()}`, files);
      router.replace(`/order/${number}`);
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  if (isLive && !order) {
    return (
      <Screen>
        <ScreenHeader title={ar.dispute.title} />
        {loading ? <SkeletonDetail />
          : loadError != null ? <EmptyState text={errorText(loadError)} icon="cloud-offline-outline" action="أعد المحاولة" onAction={reload} />
          : <EmptyState text="لم نعثر على هذا الطلب، أو أنه ليس لك." icon="receipt-outline" action="طلباتي" onAction={() => router.replace('/orders')} />}
      </Screen>
    );
  }
  const blocked = order ? blockedReason(order) : null;
  if (blocked) {
    return (
      <Screen>
        <ScreenHeader title={ar.dispute.title} />
        <EmptyState text={blocked} icon="shield-half-outline" action="العودة إلى الطلب" onAction={() => router.replace(`/order/${number}`)} />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader title={ar.dispute.title} />
      <Card style={styles.order}>
        <Label size={13} color={colors.muted}>{ar.order.number}</Label>
        <Num size={18}>{number}</Num>
      </Card>

      <Label size={16} weight="heavy" style={{ marginTop: space(5), marginBottom: space(3) }}>{ar.dispute.reason}</Label>
      <View style={{ gap: space(2) }}>
        {ar.dispute.reasons.map((r, i) => (
          <Pressable key={r} accessibilityRole="radio" accessibilityState={{ selected: reason === i }} onPress={() => setReason(i)}>
            <Card active={reason === i} style={styles.reason}>
              <Ionicons name={reason === i ? 'radio-button-on' : 'radio-button-off'} size={20} color={reason === i ? colors.primaryBright : colors.muted} />
              <Label size={15} weight="bold">{r}</Label>
            </Card>
          </Pressable>
        ))}
      </View>

      <View style={{ marginTop: space(5), gap: space(4) }}>
        <Field label={ar.dispute.details} multiline value={details} onChangeText={setDetails} />
        <Pressable accessibilityRole="button" accessibilityLabel={ar.dispute.proof} style={styles.upload}
          onPress={async () => { const picked = await pickMedia({ max: 6 - files.length }); setFiles((f) => [...f, ...picked].slice(0, 6)); }}>
          <Ionicons name="cloud-upload-outline" size={28} color={colors.icon} />
          <Label size={14} weight="bold" color={colors.textSoft}>{files.length ? `إضافة صور (${files.length}/6)` : 'أرفق صور الإثبات (حتى 6)'}</Label>
          <Label size={11} color={colors.muted}>لقطات شاشة للمحادثة أو الحساب أو رسالة اللعبة</Label>
        </Pressable>
        {files.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            {files.map((f) => (
              <Pressable key={f.uri} accessibilityRole="button" accessibilityLabel="إزالة الصورة" onPress={() => setFiles((x) => x.filter((y) => y.uri !== f.uri))}>
                <Image source={{ uri: f.uri }} style={styles.thumb} contentFit="cover" />
                <View style={styles.remove}><Ionicons name="close" size={14} color={colors.text} /></View>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      <View style={styles.note}>
        <Ionicons name="lock-closed" size={16} color={colors.gold} />
        <Label size={12} color={colors.textSoft} style={{ flex: 1 }}>{ar.dispute.note}</Label>
      </View>
      {error && <Label size={14} color={colors.danger} align="center" style={{ marginTop: space(3) }}>{error}</Label>}
      <Button label={busy ? '...' : ar.dispute.submit} icon="flag" style={{ marginTop: space(4) }} onPress={busy ? undefined : ask} />
      <ConfirmDialog visible={asking} title="فتح نزاع على هذا الطلب؟"
        message="يُجمَّد المبلغ فوراً ولا يصل إلى البائع، وينضم «دعم إنزال» إلى المحادثة. افتح النزاع فقط إن كانت هناك مشكلة حقيقية."
        confirmLabel="افتح النزاع" onCancel={() => setAsking(false)} onConfirm={submit} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  order: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  reason: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
  upload: {
    height: 110, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.lineStrong,
    alignItems: 'center', justifyContent: 'center', gap: space(2), backgroundColor: colors.surface,
  },
  thumb: { width: 72, height: 72, borderRadius: radius.md },
  remove: { position: 'absolute', top: 4, end: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center' },
  note: { flexDirection: 'row', alignItems: 'center', gap: space(2), marginTop: space(5), padding: space(3), borderRadius: radius.md, backgroundColor: colors.goldSoft },
});

export default requireAuth(DisputeScreen, 'فتح نزاع');
