import { t, useTextsVersion } from '../lib/texts';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Animated, Easing, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useCurrency, formatMoney, formatUsd } from '../lib/currency';
import { textAlignFor, type TextSide } from '../lib/rtl';
import { isEn } from '../lib/lang';

/** Writing direction of the app's own texts. */
export const writing = isEn ? 'ltr' as const : 'rtl' as const;
import { colors, fonts, gradients, motion, radius, space } from '../theme';
import { dirIcon } from '../lib/rtl';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Label({ children, style, size = 15, weight = 'regular', color = colors.text, numberOfLines, align = 'start', raw }: {
  /** Shows the text exactly as given, without the admin's replacements (the texts editor). */
  raw?: boolean;
  children: ReactNode; style?: StyleProp<TextStyle>; size?: number; weight?: 'regular' | 'bold' | 'heavy';
  color?: string; numberOfLines?: number; align?: TextSide;
}) {
  // Arabic reads small: nothing below 11, and the old 12 becomes 13. The heaviest weight is kept for
  // titles (18 and up); smaller text gets its emphasis from size and color, so a screen has one loud thing.
  const fontSize = size <= 12 ? size + 1 : size;
  const face = weight === 'heavy' && size < 18 ? fonts.bold : fonts[weight];
  // The admin can reword any text from the panel; Label is where every text passes.
  useTextsVersion();
  // Children made only of text and numbers (`عدد {n} منتج`) are looked up as one sentence, so the
  // English can put the number where English puts it.
  const flat = Array.isArray(children) && children.every((c) => typeof c === 'string' || typeof c === 'number')
    ? children.join('') : null;
  const shown = raw ? children : typeof children === 'string' ? t(children) : flat !== null ? t(flat)
    : Array.isArray(children) ? children.map((c) => (typeof c === 'string' ? t(c) : c)) : children;
  return (
    <Text numberOfLines={numberOfLines}
      style={[{ fontFamily: face, fontSize, lineHeight: Math.round(fontSize * 1.55), color, textAlign: textAlignFor(align), writingDirection: writing }, style]}>
      {shown}
    </Text>
  );
}

/** Numbers and prices stay left-to-right and use Inter. */
export function Num({ children, size = 16, color = colors.text, style }: {
  children: ReactNode; size?: number; color?: string; style?: StyleProp<TextStyle>;
}) {
  return <Text style={[{ fontFamily: fonts.number, fontSize: size, color, writingDirection: 'ltr' }, style]}>{children}</Text>;
}

/** Amount in the user's display currency (stored and charged in USD). */
export const money = (v: number, signed = false) => formatMoney(v, signed);
/** Always in USD: for amounts that are typed in or charged exactly as entered. */
export const usd = (v: number, signed = false) => formatUsd(v, signed);

export function Price({ value, size = 18, color = colors.gold }: { value: number; size?: number; color?: string }) {
  useCurrency();
  return <Num size={size} color={color}>{money(value)}</Num>;
}

/** Full-screen flat background shared by every screen. */
export function Screen({ children, scroll = true, footer, onRefresh }: {
  children: ReactNode; scroll?: boolean; footer?: ReactNode;
  /** Pull to refresh; the spinner stays until the promise settles. */
  onRefresh?: () => Promise<unknown> | void;
}) {
  const [refreshing, setRefreshing] = useState(false);
  const pull = onRefresh ? async () => {
    setRefreshing(true);
    try { await onRefresh(); } finally { setRefreshing(false); }
  } : undefined;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <LinearGradient colors={gradients.screen} style={StyleSheet.absoluteFill} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 0.45 }} />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* iOS does not move content out from under the keyboard by itself; Android resizes the window. */}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {scroll ? (
            <ScrollView contentContainerStyle={{ paddingHorizontal: space(4), paddingBottom: space(8) }} showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
              refreshControl={pull ? <RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={colors.textSoft} /> : undefined}>
              {children}
            </ScrollView>
          ) : children}
          {footer}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

export function Card({ children, style, glow, active }: {
  children: ReactNode; style?: StyleProp<ViewStyle>; glow?: boolean; active?: boolean;
}) {
  return (
    // Flat surface; `glow` is kept for callers but no longer draws anything.
    <View style={[styles.card, active && styles.cardActive, style]}>
      {children}
    </View>
  );
}

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'outline' | 'gold';
export type ButtonSize = 'lg' | 'md' | 'sm';

/**
 * The one button of the app. One primary (yellow) per screen for the main action; everything else is
 * secondary (quiet surface), ghost (text only), danger (destructive) or success (approve).
 * Sizes: lg for the screen's main action, md for the rest, sm inside rows and cards.
 * A button without onPress is disabled: it looks faded and says so to VoiceOver.
 */
export function Button({ label, icon, onPress, style, variant = 'primary', size }: {
  label: string; icon?: IconName; onPress?: () => void; style?: StyleProp<ViewStyle>; variant?: ButtonVariant; size?: ButtonSize;
}) {
  useTextsVersion();
  const kind = variant === 'gold' ? 'primary' : variant === 'outline' ? 'secondary' : variant;
  const sz = size ?? (kind === 'primary' ? 'lg' : 'md');
  const look = buttonLooks[kind];
  const dim = buttonSizes[sz];
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number, ms: number) =>
    Animated.timing(scale, { toValue: v, duration: ms, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  const press = onPress ? () => {
    // A light tap on the main action, like the system buttons; nothing on the web.
    if (kind === 'primary' && Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onPress();
  } : undefined;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t(label)} onPress={press} disabled={!onPress}
      accessibilityState={{ disabled: !onPress }} hitSlop={sz === 'sm' ? 6 : 0}
      onPressIn={() => to(0.97, motion.pressIn)} onPressOut={() => to(1, motion.pressOut)} style={style}>
      {({ pressed }) => (
        <Animated.View style={[styles.btn, { minHeight: dim.height, borderRadius: dim.radius, paddingHorizontal: dim.pad,
          backgroundColor: pressed ? look.pressed : look.bg, borderColor: look.border, borderWidth: look.border === 'transparent' ? 0 : 1,
          opacity: onPress ? 1 : 0.4, transform: [{ scale }] }]}>
          <View style={styles.btnRow}>
            {icon && <Ionicons name={icon} size={dim.icon} color={look.fg} />}
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
              style={{ fontFamily: fonts.bold, fontSize: dim.font, lineHeight: Math.round(dim.font * 1.5), color: look.fg, writingDirection: writing, flexShrink: 1 }}>
              {t(label)}
            </Text>
          </View>
        </Animated.View>
      )}
    </Pressable>
  );
}

const buttonLooks = {
  primary: { bg: colors.primary, pressed: colors.primaryPressed, fg: colors.onPrimary, border: 'transparent' },
  secondary: { bg: colors.surfaceRaised, pressed: colors.surfaceHigh, fg: colors.text, border: colors.line },
  ghost: { bg: 'transparent', pressed: colors.surfaceRaised, fg: colors.primary, border: 'transparent' },
  danger: { bg: colors.dangerSoft, pressed: 'rgba(255, 90, 82, 0.24)', fg: colors.danger, border: 'transparent' },
  success: { bg: colors.success, pressed: '#2BAE6A', fg: '#07170E', border: 'transparent' },
} as const;
const buttonSizes = {
  lg: { height: 52, radius: radius.md, pad: space(5), font: 16, icon: 20 },
  md: { height: 46, radius: radius.md, pad: space(4), font: 15, icon: 18 },
  sm: { height: 38, radius: radius.sm, pad: space(3), font: 13, icon: 16 },
} as const;

/** A light selection tick on press, like the system controls. Nothing on the web. */
export const tick = () => { if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {}); };

/**
 * The one pressable for anything tappable that isn't a Button: it shrinks a little and brightens
 * while held, springs back on release, and ticks. Big enough to hit: hitSlop pads small targets.
 */
export function Tap({ children, onPress, onLongPress, style, label, scaleTo = motion.pressScale, haptic = true, disabled, hitSlop = 6, role = 'button', selected }: {
  children: ReactNode; onPress?: () => void; onLongPress?: () => void; style?: StyleProp<ViewStyle>; label?: string; scaleTo?: number;
  haptic?: boolean; disabled?: boolean; hitSlop?: number; role?: 'button' | 'tab' | 'link'; selected?: boolean;
}) {
  const v = useRef(new Animated.Value(0)).current;
  const native = Platform.OS !== 'web';
  const go = (to: number) => Animated.spring(v, { toValue: to, useNativeDriver: native, speed: to ? 40 : 18, bounciness: to ? 0 : 6 }).start();
  return (
    <Pressable accessibilityRole={role} accessibilityLabel={label} accessibilityState={{ disabled: !!disabled || !onPress, selected }}
      disabled={disabled || !onPress} hitSlop={hitSlop}
      onPress={onPress ? () => { if (haptic) tick(); onPress(); } : undefined}
      onLongPress={onLongPress ? () => { tick(); onLongPress(); } : undefined} delayLongPress={320}
      accessibilityActions={onLongPress ? [{ name: 'longpress', label: 'خيارات' }] : undefined}
      onAccessibilityAction={onLongPress ? (e) => { if (e.nativeEvent.actionName === 'longpress') onLongPress(); } : undefined}
      onPressIn={() => go(1)} onPressOut={() => go(0)}>
      <Animated.View style={[style, {
        transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, scaleTo] }) }],
        opacity: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.82] }),
      }]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

/**
 * An on/off switch drawn the same on iOS, Android and the web, so it never overlaps its label in
 * right-to-left layouts. Laid out left to right on purpose, like the iPhone switch: off on the
 * left, on slides right and lights green.
 */
export function Toggle({ value, onValueChange, label, disabled }: {
  value: boolean; onValueChange: (v: boolean) => void; label?: string; disabled?: boolean;
}) {
  const v = useRef(new Animated.Value(value ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: value ? 1 : 0, useNativeDriver: false, speed: 20, bounciness: 6 }).start();
  }, [value, v]);
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value, disabled }}
      disabled={disabled} hitSlop={8} onPress={() => { tick(); onValueChange(!value); }}>
      <Animated.View style={[styles.toggle, {
        opacity: disabled ? 0.5 : 1,
        backgroundColor: v.interpolate({ inputRange: [0, 1], outputRange: [colors.surfaceHigh, colors.success] }),
      }]}>
        <Animated.View style={[styles.knob, { transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [2, 22] }) }] }]} />
      </Animated.View>
    </Pressable>
  );
}

/** A round icon button. `filled` gives it a soft surface, for header actions like the bell and the cart. */
export function IconButton({ icon, onPress, label, size = 24, filled, color = colors.text }: {
  icon: IconName; onPress?: () => void; label: string; size?: number; filled?: boolean; color?: string;
}) {
  return (
    <Tap label={label} onPress={onPress} scaleTo={0.88} hitSlop={8} style={[styles.iconBtn, filled && styles.iconBtnFilled]}>
      <Ionicons name={icon} size={size} color={color} />
    </Tap>
  );
}

/** Title sits on the right next to the back arrow, as in the approved design. */
export function ScreenHeader({ title, back = true }: { title: string; back?: boolean }) {
  return (
    <View style={styles.header}>
      {back && <IconButton icon={dirIcon('arrow-forward')} label="رجوع" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}
      <Label size={20} weight="heavy">{title}</Label>
    </View>
  );
}

export function SectionTitle({ title, leading, action, onAction }: {
  title: string; leading?: ReactNode; action?: string; onAction?: () => void;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionTitle}>
        <Label size={18} weight="heavy">{title}</Label>
        {leading}
      </View>
      {action && (
        <Tap onPress={onAction} hitSlop={10} label={action}>
          <Label size={13} weight="bold" color={colors.primaryBright}>{action}</Label>
        </Tap>
      )}
    </View>
  );
}

export function Pill({ children, tone = 'primary', icon, center }: {
  children: string; tone?: 'primary' | 'success' | 'gold'; icon?: IconName; center?: boolean;
}) {
  const bg = tone === 'success' ? colors.successSoft : tone === 'gold' ? colors.goldSoft : colors.primarySoft;
  const fg = tone === 'success' ? colors.success : tone === 'gold' ? colors.gold : colors.icon;
  const border = tone === 'success' ? 'rgba(34,197,94,0.5)' : tone === 'gold' ? 'rgba(247,183,49,0.5)' : colors.lineStrong;
  return (
    <View style={[styles.pill, { backgroundColor: bg, borderColor: border }, center && { alignSelf: 'center' }]}>
      <Label size={13} weight="bold" color={fg}>{children}</Label>
      {icon && <Ionicons name={icon} size={14} color={fg} />}
    </View>
  );
}

export function VerifiedBadge({ size = 16 }: { size?: number }) {
  return <Ionicons name="checkmark-circle" size={size} color="#3B82F6" accessibilityLabel="متجر موثّق" />;
}

export function Rating({ value, count }: { value: number; count: string }) {
  return (
    <View style={styles.rating}>
      <Num size={13} color={colors.textSoft}>{value.toFixed(1)}</Num>
      <Ionicons name="star" size={13} color={colors.gold} />
      <Num size={12} color={colors.muted}>{`(${count})`}</Num>
    </View>
  );
}

export const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, padding: space(4) },
  cardActive: { borderColor: colors.primaryBright, borderWidth: 1.5 },
  btn: { alignItems: 'center', justifyContent: 'center' },
  btnRow: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  toggle: { width: 50, height: 30, borderRadius: 15, justifyContent: 'center', direction: 'ltr' },
  knob: { position: 'absolute', left: 0, width: 26, height: 26, borderRadius: 13, backgroundColor: '#fff' },
  iconBtnFilled: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  header: { flexDirection: 'row', alignItems: 'center', gap: space(1), height: 56, marginHorizontal: -space(2) },
  section: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space(6), marginBottom: space(3) },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 4, alignSelf: 'flex-start' },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});

/**
 * An amount that counts to its new value (about half a second, easing out) instead of jumping,
 * like the wallet in Apple's apps. Screen readers get the final value straight away.
 */
export function CountingMoney({ value, size = 40, color = colors.gold }: { value: number; size?: number; color?: string }) {
  useCurrency();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    let frame = 0;
    const t0 = Date.now();
    const tick = () => {
      const p = Math.min(1, (Date.now() - t0) / 550);
      const v = start + (value - start) * (1 - Math.pow(1 - p, 3));
      setShown(p < 1 ? v : value);
      from.current = p < 1 ? v : value;
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return (
    <View accessible accessibilityLabel={money(value)}>
      <Num size={size} color={color}>{money(shown)}</Num>
    </View>
  );
}
