import { LinearGradient } from 'expo-linear-gradient';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View, useWindowDimensions, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, space } from '../theme';

/**
 * Grey placeholders shaped like the content that is on its way, instead of an empty screen.
 * A soft light sweeps across them while loading; with "Reduce Motion" on they stay still.
 */
const Sweep = createContext<Animated.Value | null>(null);
const SWEEP_WIDTH = 220;

/** Shows after a short wait (a fast load never flashes it) and drives one light sweep shared by every bone. */
function useShimmer() {
  const v = useRef(new Animated.Value(0)).current;
  const [visible, setVisible] = useState(false);
  const [still, setStill] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setVisible(true), 120);
    let loop: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) return;
      setStill(false);
      loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' }));
      loop.start();
    }).catch(() => {});
    return () => { clearTimeout(t); loop?.stop(); };
  }, [v]);
  return { sweep: still ? null : v, visible };
}

function Bone({ w, h, r = radius.sm }: { w: DimensionValue; h: number; r?: number }) {
  const sweep = useContext(Sweep);
  const { width } = useWindowDimensions();
  return (
    <View style={{ width: w, height: h, borderRadius: r, backgroundColor: colors.surfaceHigh, overflow: 'hidden' }}>
      {sweep && (
        <Animated.View style={[styles.sweep, { transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-SWEEP_WIDTH, width] }) }] }]}>
          <LinearGradient colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.09)', 'rgba(255,255,255,0)']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
        </Animated.View>
      )}
    </View>
  );
}

function Frame({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { sweep, visible } = useShimmer();
  if (!visible) return null;
  return (
    <Sweep.Provider value={sweep}>
      <View style={style} accessibilityLabel="جارٍ التحميل" accessible>{children}</View>
    </Sweep.Provider>
  );
}

/** Content that has just arrived fades in instead of popping onto the screen. */
export function FadeIn({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [v]);
  return <Animated.View style={[style, { opacity: v }]}>{children}</Animated.View>;
}

/** Placeholder for a horizontal strip of product cards (home offers). */
export function SkeletonStrip({ count = 3 }: { count?: number }) {
  return (
    <Frame style={{ flexDirection: 'row', gap: space(3), overflow: 'hidden' }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.card, { width: 170 }]}>
          <Bone w="100%" h={120} r={0} />
          <View style={{ padding: space(3), gap: space(2), alignItems: 'flex-start' }}>
            <Bone w="80%" h={14} />
            <Bone w="45%" h={18} />
          </View>
        </View>
      ))}
    </Frame>
  );
}

/** Two-column placeholder for product grids. */
export function SkeletonGrid({ count = 4 }: { count?: number }) {
  return (
    <Frame style={styles.grid}>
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
    </Frame>
  );
}

/** Placeholder rows for lists (orders, chats, transactions). */
export function SkeletonRows({ count = 5 }: { count?: number }) {
  return (
    <Frame style={{ gap: space(3) }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.card, styles.row]}>
          <Bone w={48} h={48} r={radius.md} />
          <View style={{ flex: 1, gap: space(2), alignItems: 'flex-start' }}>
            <Bone w="70%" h={14} />
            <Bone w="45%" h={12} />
          </View>
        </View>
      ))}
    </Frame>
  );
}

/** Placeholder for a detail page (product, order). */
export function SkeletonDetail() {
  return (
    <Frame style={{ gap: space(3) }}>
      <Bone w="100%" h={260} r={radius.lg} />
      <Bone w="60%" h={22} />
      <Bone w="30%" h={26} />
      <Bone w="100%" h={90} r={radius.lg} />
      <Bone w="100%" h={90} r={radius.lg} />
    </Frame>
  );
}

const styles = StyleSheet.create({
  sweep: { position: 'absolute', top: 0, bottom: 0, left: 0, width: SWEEP_WIDTH },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space(1.5) },
  cell: { width: '50%', padding: space(1.5) },
  card: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3) },
});
