import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCurrency, formatMoney, formatUsd } from '../lib/currency';
import { textAlignFor, type TextSide } from '../lib/rtl';
import { colors, fonts, gradients, radius, shadow, space } from '../theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Label({ children, style, size = 15, weight = 'regular', color = colors.text, numberOfLines, align = 'start' }: {
  children: ReactNode; style?: StyleProp<TextStyle>; size?: number; weight?: 'regular' | 'bold' | 'heavy';
  color?: string; numberOfLines?: number; align?: TextSide;
}) {
  return (
    <Text numberOfLines={numberOfLines}
      style={[{ fontFamily: fonts[weight], fontSize: size, lineHeight: Math.round(size * 1.45), color, textAlign: textAlignFor(align), writingDirection: 'rtl' }, style]}>
      {children}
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

/** Full-screen background with the soft purple glow at the top. */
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
    <LinearGradient colors={gradients.card} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }}
      style={[styles.card, glow && shadow.glow, active && styles.cardActive, style]}>
      {children}
    </LinearGradient>
  );
}

export function Button({ label, icon, onPress, style, variant = 'primary' }: {
  label: string; icon?: IconName; onPress?: () => void; style?: StyleProp<ViewStyle>; variant?: 'primary' | 'outline' | 'gold';
}) {
  const fg = variant === 'gold' ? '#1E1400' : variant === 'outline' ? '#C4B5FD' : colors.text;
  const content = (
    <View style={styles.btnRow}>
      {icon && <Ionicons name={icon} size={20} color={fg} />}
      <Label weight="heavy" size={17} color={fg}>{label}</Label>
    </View>
  );
  return (
    // A button without onPress is disabled: it says so to VoiceOver and looks faded.
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={!onPress}
      accessibilityState={{ disabled: !onPress }}
      style={({ pressed }) => [{ opacity: !onPress ? 0.45 : pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.985 : 1 }] }, style]}>
      {variant === 'outline' ? (
        <View style={[styles.btn, styles.btnOutline]}>{content}</View>
      ) : (
        <LinearGradient colors={variant === 'gold' ? gradients.gold : gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={[styles.btn, variant === 'gold' ? shadow.gold : shadow.glow]}>
          {content}
        </LinearGradient>
      )}
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, size = 24 }: { icon: IconName; onPress?: () => void; label: string; size?: number }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={styles.iconBtn}>
      <Ionicons name={icon} size={size} color={colors.text} />
    </Pressable>
  );
}

/** Title sits on the right next to the back arrow, as in the approved design. */
export function ScreenHeader({ title, back = true }: { title: string; back?: boolean }) {
  return (
    <View style={styles.header}>
      {back && <IconButton icon="arrow-forward" label="رجوع" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}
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
        <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button">
          <Label size={13} weight="bold" color={colors.primaryBright}>{action}</Label>
        </Pressable>
      )}
    </View>
  );
}

export function Pill({ children, tone = 'primary', icon, center }: {
  children: string; tone?: 'primary' | 'success' | 'gold'; icon?: IconName; center?: boolean;
}) {
  const bg = tone === 'success' ? colors.successSoft : tone === 'gold' ? colors.goldSoft : colors.primarySoft;
  const fg = tone === 'success' ? colors.success : tone === 'gold' ? colors.gold : '#C4B5FD';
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
  card: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: space(4) },
  cardActive: { borderColor: colors.primaryBright, borderWidth: 1.5 },
  btn: { minHeight: 54, borderRadius: radius.md, paddingHorizontal: space(5), alignItems: 'center', justifyContent: 'center' },
  btnOutline: { borderWidth: 1.5, borderColor: colors.primaryBright, backgroundColor: 'rgba(124,58,237,0.08)' },
  btnRow: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: space(1), height: 56, marginHorizontal: -space(2) },
  section: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space(6), marginBottom: space(3) },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 4, alignSelf: 'flex-start' },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
