import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Field, requireAuth, StatusPill } from '../../src/components/kit';
import { Button, Card, Label, Num, Screen, ScreenHeader, money } from '../../src/components/ui';
import { acceptOrder, cancelOrder, confirmOrder, declineOrder, fetchOrder, markDelivered, respondDispute, type OrderDetail } from '../../src/data/api';
import { checklistFor, stagesFor, type ChecklistItem, type Stage } from '../../src/data/escrow';
import { ar } from '../../src/i18n/ar';
import { useAuth } from '../../src/lib/auth';
import { errorText } from '../../src/lib/errors';
import { isLive } from '../../src/lib/supabase';
import { useQuery } from '../../src/lib/useQuery';
import { colors, radius, space } from '../../src/theme';
import { formatCountdown, useCountdown } from '../../src/lib/useCountdown';

function Stepper({ stages }: { stages: Stage[] }) {
  return (
    <View style={styles.timeline} accessibilityRole="list">
      {stages.map((st, i) => {
        const last = i === stages.length - 1;
        const color = st.state === 'done' ? colors.success : st.state === 'current' ? colors.primaryBright
          : st.state === 'problem' ? colors.danger : colors.lineStrong;
        const icon = st.state === 'done' ? 'checkmark' : st.state === 'problem' ? 'alert' : st.state === 'current' ? 'ellipse' : null;
        return (
          <View key={st.key} style={styles.step} accessibilityLabel={`${st.title}${st.sub ? `، ${st.sub}` : ''}`}>
            <View style={styles.rail}>
              <View style={[styles.node, st.state === 'todo' ? styles.nodeTodo : { backgroundColor: color }]}>
                {icon && <Ionicons name={icon} size={st.state === 'current' ? 9 : 15} color={colors.text} />}
              </View>
              {!last && <View style={[styles.line, stages[i + 1].state !== 'todo' && { backgroundColor: color }]} />}
            </View>
            <View style={{ flex: 1, paddingBottom: last ? 0 : space(4), gap: 2 }}>
              <Label size={16} weight="heavy" color={st.state === 'todo' ? colors.muted : st.state === 'problem' ? colors.danger : colors.text}>{st.title}</Label>
              {st.sub && <Label size={12} color={colors.textSoft}>{st.sub}</Label>}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** Every box must be ticked before «تأكيد الاستلام» works; the server checks the same keys. */
function Checklist({ items, ticked, onToggle }: { items: ChecklistItem[]; ticked: string[]; onToggle: (k: string) => void }) {
  return (
    <Card style={{ gap: space(3), marginTop: space(4) }}>
      <View style={styles.rowCenter}>
        <Ionicons name="clipboard-outline" size={20} color={colors.gold} />
        <Label size={15} weight="heavy" style={{ flex: 1 }}>قبل ما تأكد الاستلام</Label>
        <Num size={13} color={colors.muted}>{`${ticked.length}/${items.length}`}</Num>
      </View>
      {items.map((it) => {
        const on = ticked.includes(it.key);
        return (
          <Pressable key={it.key} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={it.label}
            onPress={() => onToggle(it.key)} style={styles.checkRow}>
            <View style={[styles.box, on && styles.boxOn]}>{on && <Ionicons name="checkmark" size={16} color={colors.text} />}</View>
            <View style={{ flex: 1, gap: 2 }}>
              <Label size={14} weight="bold">{it.label}</Label>
              <Label size={12} color={colors.muted}>{it.hint}</Label>
            </View>
          </Pressable>
        );
      })}
    </Card>
  );
}

function OrderScreen() {
  const { number } = useLocalSearchParams<{ number: string }>();
  const { session } = useAuth();
  const { data: o, reload } = useQuery<OrderDetail | null>(() => fetchOrder(number, session?.user.id), null, [number, session?.user.id]);
  const left = useCountdown(o?.deadline ?? null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  const [response, setResponse] = useState('');

  const act = async (fn: () => Promise<void>) => {
    if (!isLive) return;
    setBusy(true); setError(null);
    try { await fn(); await reload(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  const copy = async () => {
    await Clipboard.setStringAsync(number);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (!o) {
    return <Screen><ScreenHeader title={ar.order.title} /><Label color={colors.muted} align="center">...</Label></Screen>;
  }

  const stages = stagesFor({ status: o.status, accepted: o.accepted, inspectionHours: o.inspectionHours, isBuyer: o.isBuyer });
  const items = checklistFor(o.deliveryMethod);
  const allTicked = items.every((it) => ticked.includes(it.key));
  const toggle = (k: string) => setTicked((t) => (t.includes(k) ? t.filter((x) => x !== k) : [...t, k]));
  const canDisputeAfter = o.status === 'completed' && !!o.disputeUntil && new Date(o.disputeUntil) > new Date();
  const showTimer = (o.status === 'paid' || o.status === 'delivered') && !!o.deadline && left > 0;

  return (
    <Screen>
      <ScreenHeader title={ar.order.title} />

      <Card style={styles.numberCard}>
        <View style={{ flex: 1 }}>
          <Label size={13} color={colors.muted}>{ar.order.number}</Label>
          <Num size={24}>{o.number}</Num>
        </View>
        <StatusPill status={o.status} />
        <Pressable accessibilityRole="button" accessibilityLabel={ar.order.copy} onPress={copy} style={styles.copyBtn}>
          <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={20} color="#C4B5FD" />
        </Pressable>
      </Card>

      <Card style={styles.item}>
        <View style={{ flex: 1, gap: 2 }}>
          <Label size={16} weight="heavy">{o.title}</Label>
          <Label size={13} color={colors.muted}>{o.subtitle}</Label>
          <Num size={20} color={colors.gold} style={{ marginTop: space(2) }}>{money(o.total)}</Num>
        </View>
        <Image source={o.image} style={styles.itemImage} contentFit="cover" />
      </Card>

      <View style={{ marginTop: space(5) }}><Stepper stages={stages} /></View>

      {showTimer && (
        <Card style={[styles.timer, o.status === 'delivered' && { borderColor: colors.warn + '66' }]}>
          <View style={styles.rowCenter}>
            <Ionicons name="time-outline" size={15} color={colors.muted} />
            <Label size={13} color={colors.muted}>{o.status === 'paid' ? 'لازم البائع يقبل خلال' : 'باقي من فترة الفحص'}</Label>
          </View>
          <Num size={28} style={{ fontVariant: ['tabular-nums'] }}>{formatCountdown(left)}</Num>
          {o.status === 'delivered' && (
            <Label size={12} color={colors.textSoft} align="center">
              {o.isBuyer ? 'إذا خلص الوقت بدون تأكيد أو نزاع، الطلب بيتأكد تلقائياً والمبلغ بيروح للبائع.' : 'إذا ما فتح المشتري نزاع، المبلغ بيوصلك بعد ما يخلص الوقت.'}
            </Label>
          )}
          {o.status === 'paid' && o.isBuyer && <Label size={12} color={colors.textSoft} align="center">إذا ما قبل البائع بالوقت، الطلب بينلغى وفلوسك بترجع.</Label>}
        </Card>
      )}

      {o.isBuyer && o.status === 'delivered' && <Checklist items={items} ticked={ticked} onToggle={toggle} />}

      {o.status === 'disputed' && (
        <Card style={[styles.dispute]}>
          <View style={styles.rowCenter}>
            <Ionicons name="shield-half" size={20} color={colors.danger} />
            <Label size={15} weight="heavy" style={{ flex: 1 }}>النزاع مفتوح والمبلغ مجمّد</Label>
          </View>
          {o.disputeReason && <Label size={13} color={colors.textSoft}>{`سبب النزاع: ${o.disputeReason}`}</Label>}
          {o.sellerResponse && <Label size={13} color={colors.textSoft}>{`رد البائع: ${o.sellerResponse}`}</Label>}
          <Label size={12} color={colors.muted}>«دعم إنزال» انضم لمحادثة الطلب وبيراجع الأدلة من الطرفين.</Label>
          {!o.isBuyer && !o.sellerResponse && (
            <View style={{ gap: space(2) }}>
              <Field label="ردّك على النزاع" multiline value={response} onChangeText={setResponse} placeholder="اشرح شو صار ومتى سلّمت" />
              <Button label={busy ? '...' : 'أرسل الرد'} icon="send" variant="outline"
                onPress={busy || response.trim().length < 5 ? undefined : () => act(() => respondDispute(o.id, response.trim()))} />
            </View>
          )}
        </Card>
      )}

      {(o.status === 'refunded' || (o.status === 'completed' && o.resolutionNote)) && o.resolutionNote && (
        <Card style={{ gap: space(1), marginTop: space(4) }}>
          <Label size={14} weight="heavy">{`قرار «دعم إنزال»${o.refunded > 0 ? ` • استرجاع ${money(o.refunded)}` : ''}`}</Label>
          <Label size={13} color={colors.textSoft}>{o.resolutionNote}</Label>
        </Card>
      )}

      {error && <Label size={14} color={colors.danger} align="center" style={{ marginTop: space(3) }}>{error}</Label>}

      <View style={{ gap: space(3), marginTop: space(4) }}>
        {o.isBuyer && o.status === 'delivered' && (
          <View style={{ opacity: allTicked ? 1 : 0.45 }}>
            <Button label={busy ? '...' : ar.order.confirm} icon="checkmark-done"
              onPress={busy || !allTicked ? undefined : () => act(() => confirmOrder(o.id, ticked))} />
          </View>
        )}

        {o.conversationId && (
          <Button label={o.status === 'disputed' ? 'محادثة الطلب مع «دعم إنزال»' : o.isBuyer ? ar.order.contact : 'تواصل مع المشتري'}
            icon="chatbubble-ellipses" variant="outline" onPress={() => router.push(`/chat/${o.conversationId}`)} />
        )}

        {o.isBuyer && o.status === 'paid' && (
          <Button label="ألغِ الطلب واسترجع فلوسك" icon="close" variant="outline" onPress={busy ? undefined : () => act(() => cancelOrder(o.id))} />
        )}

        {!o.isBuyer && o.status === 'paid' && (
          <View style={{ flexDirection: 'row', gap: space(3) }}>
            <Button label={ar.seller.accept} icon="checkmark" style={{ flex: 1 }} onPress={busy ? undefined : () => act(() => acceptOrder(o.id))} />
            <Button label={ar.seller.decline} variant="outline" style={{ flex: 1 }} onPress={busy ? undefined : () => act(() => declineOrder(o.id))} />
          </View>
        )}
        {!o.isBuyer && o.status === 'accepted' && (
          <Button label="سلّمت الطلب" icon="send" variant="gold" onPress={busy ? undefined : () => act(() => markDelivered(o.id, ['chat']))} />
        )}

        {o.isBuyer && (o.status === 'accepted' || o.status === 'delivered' || canDisputeAfter) && (
          <Button label="فتح نزاع (Dispute)" icon="flag" variant="outline" onPress={() => router.push(`/dispute/${o.number}`)} />
        )}
        {canDisputeAfter && (
          <Label size={12} color={colors.muted} align="center">{`بتقدر تفتح نزاع لحد ${new Date(o.disputeUntil!).toLocaleDateString('ar-JO')}`}</Label>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  numberCard: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  copyBtn: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  timeline: { paddingHorizontal: space(2) },
  step: { flexDirection: 'row', gap: space(3) },
  rail: { alignItems: 'center', width: 26 },
  node: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  nodeTodo: { borderWidth: 2, borderColor: colors.lineStrong, backgroundColor: colors.bg },
  line: { width: 2, flex: 1, backgroundColor: colors.lineStrong, marginVertical: 2 },
  timer: { alignItems: 'center', gap: space(1), marginTop: space(4) },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(1) },
  box: { width: 26, height: 26, borderRadius: 7, borderWidth: 2, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.success, borderColor: colors.success },
  dispute: { gap: space(2), marginTop: space(4), borderColor: colors.danger + '66' },
  item: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginTop: space(3) },
  itemImage: { width: 84, height: 84, borderRadius: radius.md },
});

export default requireAuth(OrderScreen, 'تفاصيل الطلب');
