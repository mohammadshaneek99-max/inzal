import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, GradientButton, Label, Num, Pill, ScreenHeader } from '../../src/components/ui';
import { order } from '../../src/data/mock';
import { ar } from '../../src/i18n/ar';
import { colors, radius, space } from '../../src/theme';

function useCountdown(seconds: number) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, []);
  return `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
}

export default function OrderDetails() {
  const [copied, setCopied] = useState(false);
  const eta = useCountdown(order.etaSeconds);
  const stepState = (i: number) => (i <= 1 ? 'done' : i === 2 ? 'current' : 'todo');

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader title={ar.order.title} />
      <ScrollView contentContainerStyle={{ padding: space(4), paddingTop: 0, gap: space(4) }}>
        <Card glow style={{ alignItems: 'center', gap: space(3), backgroundColor: colors.surfaceRaised }}>
          <Label size={13} color={colors.muted}>{ar.order.number}</Label>
          <Pressable accessibilityRole="button" accessibilityLabel={ar.order.copied} style={styles.numberRow}
            onPress={async () => { await Clipboard.setStringAsync(order.number); setCopied(true); }}>
            <Num size={30}>{order.number}</Num>
            <Ionicons name={copied ? 'checkmark-done' : 'copy-outline'} size={22} color={copied ? colors.success : colors.textSoft} />
          </Pressable>
          <Pill tone="success">
            <Ionicons name="time-outline" size={15} color={colors.success} />
            <Label size={13} weight="bold" color={colors.success}>قيد التنفيذ</Label>
          </Pill>
        </Card>

        <Card style={{ gap: space(1) }}>
          {order.timeline.map((step, i) => {
            const state = stepState(i);
            return (
              <View key={step.key} style={styles.step}>
                <View style={styles.stepRail}>
                  <View style={[styles.dot, state === 'done' && styles.dotDone, state === 'current' && styles.dotCurrent]}>
                    {state === 'done' && <Ionicons name="checkmark" size={14} color="#fff" />}
                  </View>
                  {i < order.timeline.length - 1 && <View style={[styles.rail, state === 'done' && { backgroundColor: colors.success }]} />}
                </View>
                <View style={{ flex: 1, paddingBottom: space(3) }}>
                  <Label weight="bold" color={state === 'todo' ? colors.muted : colors.text}>{ar.order.steps[step.key]}</Label>
                  {step.at && <Num size={12} color={colors.muted} style={{ textAlign: 'right' }}>{step.at}</Num>}
                </View>
              </View>
            );
          })}
        </Card>

        <Card style={styles.eta}>
          <View style={{ flex: 1 }}>
            <Label size={14} color={colors.textSoft} weight="bold">{ar.order.eta}</Label>
            <Num size={34} color={colors.gold} style={{ textAlign: 'right' }}>{eta}</Num>
          </View>
          <Ionicons name="stopwatch-outline" size={44} color={colors.gold} />
        </Card>

        <Card style={styles.keep}>
          <Ionicons name="information-circle" size={20} color={colors.primaryBright} />
          <Label size={13} color={colors.textSoft} style={{ flex: 1, lineHeight: 21 }}>{ar.order.keepNumber}</Label>
        </Card>

        <GradientButton label={ar.order.contact} icon="chatbubble-ellipses" />
        <View style={{ flexDirection: 'row', gap: space(3) }}>
          <GradientButton label={ar.order.confirm} variant="outline" style={{ flex: 1 }} />
          <GradientButton label={ar.order.dispute} variant="outline" style={{ flex: 1 }} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  numberRow: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  step: { flexDirection: 'row', gap: space(3) },
  stepRail: { alignItems: 'center', width: 26 },
  dot: {
    width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.muted,
    alignItems: 'center', justifyContent: 'center',
  },
  dotDone: { backgroundColor: colors.success, borderColor: colors.success },
  dotCurrent: { borderColor: colors.primaryBright, backgroundColor: colors.primarySoft },
  rail: { flex: 1, width: 2, backgroundColor: colors.line, marginVertical: 2 },
  eta: { flexDirection: 'row', alignItems: 'center', borderColor: 'rgba(245,184,46,0.35)', backgroundColor: colors.goldSoft },
  keep: { flexDirection: 'row', gap: space(2), alignItems: 'flex-start', borderRadius: radius.md },
});
