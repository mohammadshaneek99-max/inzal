import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View, type DimensionValue } from 'react-native';
import { colors, radius, space } from '../theme';

/**
 * Grey placeholders shaped like the content that is on its way, instead of an empty screen.
 * They wait 300 ms before showing (a fast load never flashes them) and breathe slowly; with
 * "Reduce Motion" on they stay still.
 */
function usePulse() {
  const v = useRef(new Animated.Value(0.55)).current;
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setVisible(true), 300);
    let loop: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled().then((still) => {
      if (still) return;
      const step = (to: number) => Animated.timing(v, { toValue: to, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' });
      loop = Animated.loop(Animated.sequence([step(1), step(0.55)]));
      loop.start();
    }).catch(() => {});
    return () => { clearTimeout(t); loop?.stop(); };
  }, [v]);
  return { opacity: v, visible };
}

function Bone({ w, h, r = radius.sm }: { w: DimensionValue; h: number; r?: number }) {
  return <View style={{ width: w, height: h, borderRadius: r, backgroundColor: colors.surfaceHigh }} />;
}

/** Two-column placeholder for product grids. */
export function SkeletonGrid({ count = 4 }: { count?: number }) {
  const { opacity, visible } = usePulse();
  if (!visible) return null;
  return (
    <Animated.View style={[styles.grid, { opacity }]} accessibilityLabel="جاري التحميل" accessible>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={styles.cell}>
          <View style={styles.card}>
            <Bone w="100%" h={120} r={0} />
            <View style={{ padding: space(3), gap: space(2), alignItems: 'flex-start' }}>
              <Bone w="80%" h={14} />
              <Bone w="50%" h={12} />
              <Bone w="40%" h={18} />
            </View>
          </View>
        </View>
      ))}
    </Animated.View>
  );
}

/** Placeholder rows for lists (orders, chats, transactions). */
export function SkeletonRows({ count = 5 }: { count?: number }) {
  const { opacity, visible } = usePulse();
  if (!visible) return null;
  return (
    <Animated.View style={{ gap: space(3), opacity }} accessibilityLabel="جاري التحميل" accessible>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.card, styles.row]}>
          <Bone w={48} h={48} r={radius.md} />
          <View style={{ flex: 1, gap: space(2), alignItems: 'flex-start' }}>
            <Bone w="70%" h={14} />
            <Bone w="45%" h={12} />
          </View>
        </View>
      ))}
    </Animated.View>
  );
}

/** Placeholder for a detail page (product, order). */
export function SkeletonDetail() {
  const { opacity, visible } = usePulse();
  if (!visible) return null;
  return (
    <Animated.View style={{ gap: space(3), opacity }} accessibilityLabel="جاري التحميل" accessible>
      <Bone w="100%" h={260} r={radius.lg} />
      <Bone w="60%" h={22} />
      <Bone w="30%" h={26} />
      <Bone w="100%" h={90} r={radius.lg} />
      <Bone w="100%" h={90} r={radius.lg} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space(1.5) },
  cell: { width: '50%', padding: space(1.5) },
  card: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3) },
});
