import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { colors, fonts, gradients, radius, shadow, space } from '../theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

export function Label({ children, style, size = 15, weight = 'regular', color = colors.text, numberOfLines }: {
  children: ReactNode; style?: StyleProp<TextStyle>; size?: number; weight?: 'regular' | 'bold' | 'heavy';
  color?: string; numberOfLines?: number;
}) {
  return (
    <Text numberOfLines={numberOfLines}
      style={[{ fontFamily: fonts[weight], fontSize: size, color, textAlign: 'right', writingDirection: 'rtl' }, style]}>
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

export function Price({ value, size = 18, color = colors.gold }: { value: number; size?: number; color?: string }) {
  return <Num size={size} color={color}>{`$ ${value.toFixed(2)}`}</Num>;
}

export function Card({ children, style, glow }: { children: ReactNode; style?: StyleProp<ViewStyle>; glow?: boolean }) {
  return <View style={[styles.card, glow && styles.cardGlow, style]}>{children}</View>;
}

export function GradientButton({ label, icon, onPress, style, variant = 'primary' }: {
  label: string; icon?: IconName; onPress?: () => void; style?: StyleProp<ViewStyle>; variant?: 'primary' | 'outline' | 'gold';
}) {
  const content = (
    <View style={styles.btnRow}>
      <Label weight="bold" size={16} color={variant === 'gold' ? '#2B1D00' : colors.text}>{label}</Label>
      {icon && <Ionicons name={icon} size={20} color={variant === 'gold' ? '#2B1D00' : colors.text} />}
    </View>
  );
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }, style]}>
      {variant === 'outline' ? (
        <View style={[styles.btn, styles.btnOutline]}>{content}</View>
      ) : (
        <LinearGradient colors={variant === 'gold' ? gradients.gold : gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={[styles.btn, variant === 'primary' && shadow.glow]}>
          {content}
        </LinearGradient>
      )}
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label }: { icon: IconName; onPress?: () => void; label: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={styles.iconBtn}>
      <Ionicons name={icon} size={22} color={colors.text} />
    </Pressable>
  );
}

export function ScreenHeader({ title, back = true, right }: { title: string; back?: boolean; right?: ReactNode }) {
  return (
    <View style={styles.header}>
      <View style={styles.headerSide}>{back ? <IconButton icon="chevron-forward" label="رجوع" onPress={() => router.back()} /> : null}</View>
      <Label size={19} weight="heavy" style={{ textAlign: 'center' }}>{title}</Label>
      <View style={[styles.headerSide, { alignItems: 'flex-end' }]}>{right}</View>
    </View>
  );
}

export function Pill({ children, tone = 'primary' }: { children: ReactNode; tone?: 'primary' | 'success' | 'gold' }) {
  const bg = tone === 'success' ? colors.successSoft : tone === 'gold' ? colors.goldSoft : colors.primarySoft;
  const fg = tone === 'success' ? colors.success : tone === 'gold' ? colors.gold : '#C4B5FD';
  const border = tone === 'success' ? 'rgba(34,197,94,0.45)' : tone === 'gold' ? 'rgba(245,184,46,0.45)' : colors.lineStrong;
  return (
    <View style={[styles.pill, { backgroundColor: bg, borderColor: border }]}>
      {typeof children === 'string' ? <Label size={13} weight="bold" color={fg}>{children}</Label> : children}
    </View>
  );
}

export const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: space(4),
  },
  cardGlow: { borderColor: colors.lineStrong, ...shadow.glow },
  btn: { minHeight: 52, borderRadius: radius.md, paddingHorizontal: space(5), alignItems: 'center', justifyContent: 'center' },
  btnOutline: { borderWidth: 1.5, borderColor: colors.primaryBright, backgroundColor: 'transparent' },
  btnRow: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space(2), height: 56 },
  headerSide: { width: 56 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 5, alignSelf: 'flex-start' },
});
