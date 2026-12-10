import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { RareItem } from '../data/api';
import { colors, radius } from '../theme';
import { Label, Num } from './ui';

// Tier colours follow the game's own scale. One frame style for every badge, so a card reads
// as one system: a thin gradient ring, a dark inner plate, the number in the tier colour.

type Tier = { ring: readonly [string, string, ...string[]]; ink: string; glow?: boolean };
const plain: Tier = { ring: ['#3A3360', '#2A2450'], ink: colors.textSoft };
const purple: Tier = { ring: ['#A78BFA', '#6D28D9'], ink: '#C4B5FD' };
const gold: Tier = { ring: ['#FDE68A', '#D4A017'], ink: '#F7C948' };
const ruby: Tier = { ring: ['#FF6B8A', '#B0103F'], ink: '#FF7A97' };
const legendary: Tier = { ring: ['#FDE68A', '#F97316', '#E11D48', '#8B5CF6'], ink: '#FFE08A', glow: true };

/** PUBG collection level tiers: under 50 plain, 50+ purple, 70+ gold, 87+ mythic red, 95+ legendary. */
export function collectionTier(level: number): Tier {
  if (level >= 95) return legendary;
  if (level >= 87) return ruby;
  if (level >= 70) return gold;
  if (level >= 50) return purple;
  return plain;
}
/** Mythic count tiers: 300+ ruby, 500+ royal gold, 1000+ legendary. */
export function mythicTier(count: number): Tier {
  if (count >= 1000) return legendary;
  if (count >= 500) return gold;
  if (count >= 300) return ruby;
  return plain;
}

function Frame({ tier, children, compact }: { tier: Tier; children: ReactNode; compact?: boolean }) {
  return (
    <LinearGradient colors={tier.ring} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={[styles.ring, compact && styles.ringCompact, tier.glow && styles.glow]}>
      <View style={[styles.plate, compact && styles.plateCompact]}>{children}</View>
    </LinearGradient>
  );
}

export function CollectionBadge({ level, compact }: { level: number; compact?: boolean }) {
  const t = collectionTier(level);
  return (
    <Frame tier={t} compact={compact}>
      <Ionicons name="albums" size={compact ? 11 : 14} color={t.ink} />
      <Num size={compact ? 12 : 15} color={t.ink}>{level}</Num>
      {!compact && <Label size={11} color={colors.textSoft}>مجموعات</Label>}
    </Frame>
  );
}

export function MythicBadge({ count, compact }: { count: number; compact?: boolean }) {
  const t = mythicTier(count);
  return (
    <Frame tier={t} compact={compact}>
      <Ionicons name="diamond" size={compact ? 11 : 14} color={t.ink} />
      <Num size={compact ? 12 : 15} color={t.ink}>{count}</Num>
      {!compact && <Label size={11} color={colors.textSoft}>ميثيك</Label>}
    </Frame>
  );
}

/** Upgraded guns get a soft golden glow past 50. */
export function GunsBadge({ upgraded, maxed, compact }: { upgraded: number; maxed: number; compact?: boolean }) {
  const t = upgraded > 50 ? { ...gold, glow: true } : plain;
  return (
    <Frame tier={t} compact={compact}>
      <Ionicons name="flash" size={compact ? 11 : 14} color={t.ink} />
      <Num size={compact ? 12 : 15} color={t.ink}>{upgraded}</Num>
      {!compact && <Label size={11} color={colors.textSoft}>مطوّر</Label>}
      {maxed > 0 && <><View style={styles.sep} /><Num size={compact ? 12 : 15} color={colors.text}>{maxed}</Num><Label size={11} color={colors.textSoft}>ماكس</Label></>}
    </Frame>
  );
}

export function StatChip({ icon, value, label }: { icon: keyof typeof Ionicons.glyphMap; value: number; label: string }) {
  return (
    <Frame tier={plain} compact>
      <Ionicons name={icon} size={11} color={colors.textSoft} />
      <Num size={12} color={colors.text}>{value}</Num>
      <Label size={11} color={colors.textSoft}>{label}</Label>
    </Frame>
  );
}

/** Rare item tag: its picture when an admin has added one, otherwise a star. */
export function RareTag({ item, small }: { item: RareItem; small?: boolean }) {
  return (
    <View style={[styles.rare, small && styles.rareSmall]}>
      {item.image
        ? <Image source={{ uri: item.image }} style={{ width: small ? 14 : 18, height: small ? 14 : 18, borderRadius: 4 }} contentFit="cover" />
        : <Ionicons name="star" size={small ? 10 : 12} color={colors.gold} />}
      <Label size={small ? 11 : 12} weight="bold" color="#FDE68A">{item.name}</Label>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { borderRadius: radius.pill, padding: 1.5, alignSelf: 'flex-start' },
  ringCompact: { padding: 1 },
  glow: { shadowColor: '#F7B731', shadowOpacity: 0.55, shadowRadius: 8, shadowOffset: { width: 0, height: 0 }, elevation: 6 },
  plate: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#120C2A', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  plateCompact: { paddingHorizontal: 7, paddingVertical: 2 },
  sep: { width: 1, height: 12, backgroundColor: colors.lineStrong, marginHorizontal: 2 },
  rare: {
    flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 3,
    borderRadius: radius.pill, backgroundColor: 'rgba(247,183,49,0.12)', borderWidth: 1, borderColor: 'rgba(247,183,49,0.45)',
  },
  rareSmall: { paddingHorizontal: 7, paddingVertical: 2 },
});
