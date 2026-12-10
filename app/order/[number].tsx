import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { StatusPill } from '../../src/components/kit';
import { Button, Card, Label, Num, Screen, ScreenHeader, money } from '../../src/components/ui';
import { acceptOrder, cancelOrder, confirmOrder, declineOrder, fetchOrder, markDelivered, type OrderDetail } from '../../src/data/api';
import { ar } from '../../src/i18n/ar';
import { useAuth } from '../../src/lib/auth';
import { errorText } from '../../src/lib/errors';
import { isLive } from '../../src/lib/supabase';
import { useQuery } from '../../src/lib/useQuery';
import { colors, radius, space } from '../../src/theme';

const clock = (s: number) =>
  [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':');

function useCountdown(deadline: string | null) {
  const calc = () => (deadline ? Math.max(0, Math.floor((new Date(deadline).getTime() - Date.now()) / 1000)) : 0);
  const [left, setLeft] = useState(calc);
  useEffect(() => {
    setLeft(calc());
    const t = setInterval(() => setLeft(calc()), 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadline]);
  return left;
}

export default function OrderScreen() {
  const { number } = useLocalSearchParams<{ number: string }>();
  const { session } = useAuth();
  const { data: o, reload } = useQuery<OrderDetail | null>(() => fetchOrder(number, session?.user.id), null, [number, session?.user.id]);
  const left = useCountdown(o?.deadline ?? null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const timerLabel = o.status === 'paid' ? 'لازم البائع يقبل خلال' : ar.order.autoConfirm;
  const showTimer = (o.status === 'paid' || o.status === 'delivered') && !!o.deadline;

  return (
    <Screen>
      <ScreenHeader title={ar.order.title} />

      <Card style={styles.numberCard}>
        <View style={{ flex: 1 }}>
          <Label size={13} color={colors.muted}>{ar.order.number}</Label>
          <Num size={26}>{o.number}</Num>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={ar.order.copy} onPress={copy} style={styles.copyBtn}>
          <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={20} color="#C4B5FD" />
        </Pressable>
      </Card>

      <View style={{ alignItems: 'center', marginVertical: space(4) }}><StatusPill status={o.status} /></View>

      <View style={styles.timeline}>
        {o.timeline.map((step, i) => {
          const last = i === o.timeline.length - 1;
          return (
            <View key={step.key} style={styles.step}>
              <View style={styles.rail}>
                <View style={[styles.node, step.done ? styles.nodeDone : styles.nodeTodo]}>
                  {step.done && <Ionicons name="checkmark" size={15} color={colors.text} />}
                </View>
                {!last && <View style={[styles.line, o.timeline[i + 1].done ? styles.lineDone : null]} />}
              </View>
              <View style={{ flex: 1, paddingBottom: last ? 0 : space(4) }}>
                <Label size={16} weight="heavy" color={step.done ? colors.text : colors.muted}>{ar.order.steps[step.key]}</Label>
                {step.at && <Label size={12} color={colors.muted}>{step.at}</Label>}
              </View>
            </View>
          );
        })}
      </View>

      {showTimer && (
        <Card style={styles.timer}>
          <View style={styles.timerLabel}>
            <Ionicons name="time-outline" size={15} color={colors.muted} />
            <Label size={13} color={colors.muted}>{timerLabel}</Label>
          </View>
          <Num size={26} style={{ fontVariant: ['tabular-nums'] }}>{clock(left)}</Num>
        </Card>
      )}

      <Card style={styles.item}>
        <View style={{ flex: 1, gap: 2 }}>
          <Label size={16} weight="heavy">{o.title}</Label>
          <Label size={13} color={colors.muted}>{o.subtitle}</Label>
          <Num size={20} color={colors.gold} style={{ marginTop: space(2) }}>{money(o.total)}</Num>
        </View>
        <Image source={o.image} style={styles.itemImage} contentFit="cover" />
      </Card>

      {error && <Label size={14} color={colors.danger} align="center" style={{ marginTop: space(3) }}>{error}</Label>}

      <View style={{ gap: space(3), marginTop: space(4) }}>
        {o.conversationId && (
          <Button label={o.isBuyer ? ar.order.contact : 'تواصل مع المشتري'} icon="chatbubble-ellipses" variant="outline"
            onPress={() => router.push(`/chat/${o.conversationId}`)} />
        )}

        {o.isBuyer && o.status === 'delivered' && (
          <Button label={ar.order.confirm} icon="checkmark" onPress={busy ? undefined : () => act(() => confirmOrder(o.id))} />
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

        {o.isBuyer && ['accepted', 'delivered', 'completed'].includes(o.status) && (
          <Pressable accessibilityRole="button" onPress={() => router.push(`/dispute/${o.number}`)} style={{ paddingVertical: space(2) }}>
            <Label size={14} weight="bold" color={colors.danger} align="center">عندي مشكلة بالطلب</Label>
          </Pressable>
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
  nodeDone: { backgroundColor: colors.success },
  nodeTodo: { borderWidth: 2, borderColor: colors.lineStrong, backgroundColor: colors.bg },
  line: { width: 2, flex: 1, backgroundColor: colors.lineStrong, marginVertical: 2 },
  lineDone: { backgroundColor: colors.success },
  timer: { alignItems: 'center', gap: space(1), marginTop: space(5) },
  timerLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  item: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginTop: space(3) },
  itemImage: { width: 84, height: 84, borderRadius: radius.md },
});
