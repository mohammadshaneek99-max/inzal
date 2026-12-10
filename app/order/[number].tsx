import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Label, Num, Pill, Screen, ScreenHeader, money } from '../../src/components/ui';
import { order } from '../../src/data/mock';
import { ar } from '../../src/i18n/ar';
import { colors, radius, space } from '../../src/theme';

const clock = (s: number) =>
  [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':');

function useCountdown(start: number) {
  const [left, setLeft] = useState(start);
  useEffect(() => {
    const t = setInterval(() => setLeft((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(t);
  }, []);
  return left;
}

export default function OrderScreen() {
  const { number } = useLocalSearchParams<{ number: string }>();
  const orderNumber = number ?? order.number;
  const left = useCountdown(order.autoConfirmSeconds);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await Clipboard.setStringAsync(orderNumber);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Screen>
      <ScreenHeader title={ar.order.title} />

      <Card style={styles.numberCard}>
        <View style={{ flex: 1 }}>
          <Label size={13} color={colors.muted}>{ar.order.number}</Label>
          <Num size={26}>{orderNumber}</Num>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={ar.order.copy} onPress={copy} style={styles.copyBtn}>
          <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={20} color="#C4B5FD" />
        </Pressable>
      </Card>

      <View style={{ alignItems: 'center', marginVertical: space(4) }}>
        <Pill tone="success" icon="checkmark" center>{ar.order.statusDelivered}</Pill>
      </View>

      <View style={styles.timeline}>
        {order.timeline.map((step, i) => {
          const last = i === order.timeline.length - 1;
          return (
            <View key={step.key} style={styles.step}>
              <View style={styles.rail}>
                <View style={[styles.node, step.done ? styles.nodeDone : styles.nodeTodo]}>
                  {step.done && <Ionicons name="checkmark" size={15} color={colors.text} />}
                </View>
                {!last && <View style={[styles.line, order.timeline[i + 1].done ? styles.lineDone : null]} />}
              </View>
              <View style={{ flex: 1, paddingBottom: last ? 0 : space(4) }}>
                <Label size={16} weight="heavy" color={step.done ? colors.text : colors.muted}>{ar.order.steps[step.key]}</Label>
                {step.at && <Label size={12} color={colors.muted}>{step.at}</Label>}
              </View>
            </View>
          );
        })}
      </View>

      <Card style={styles.timer}>
        <View style={styles.timerLabel}>
          <Ionicons name="time-outline" size={15} color={colors.muted} />
          <Label size={13} color={colors.muted}>{ar.order.autoConfirm}</Label>
        </View>
        <Num size={26} style={{ fontVariant: ['tabular-nums'] }}>{clock(left)}</Num>
      </Card>

      <Card style={styles.item}>
        <View style={{ flex: 1, gap: 2 }}>
          <Label size={16} weight="heavy">{order.title}</Label>
          <Label size={13} color={colors.muted}>{order.subtitle}</Label>
          <Num size={20} color={colors.gold} style={{ marginTop: space(2) }}>{money(order.total)}</Num>
        </View>
        <Image source={require('../../assets/x/chest-sm.png')} style={styles.itemImage} contentFit="cover" />
      </Card>

      <View style={{ gap: space(3), marginTop: space(4) }}>
        <Button label={ar.order.contact} icon="chatbubble-ellipses" variant="outline" onPress={() => router.push('/chat/c1')} />
        <Button label={ar.order.confirm} icon="checkmark" />
        <Pressable accessibilityRole="button" onPress={() => router.push(`/dispute/${orderNumber}`)} style={{ paddingVertical: space(2) }}>
          <Label size={14} weight="bold" color={colors.danger} align="center">عندي مشكلة بالطلب</Label>
        </Pressable>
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
