import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fetchRareItems, type AccountSummary, type RareItem } from '../data/api';
import { useQuery } from '../lib/useQuery';
import { colors, fonts, radius } from '../theme';
import { Label, Num } from './ui';

// Tier colours follow the game's own scale. One frame style for every badge, so a card reads
// as one system: a thin gradient ring, a dark inner plate, the number in the tier colour.

type Tier = { ring: readonly [string, string, ...string[]]; ink: string; glow?: boolean; glowColor?: string; name?: string };
const plain: Tier = { ring: ['#3A3360', '#2A2450'], ink: colors.textSoft };
const purple: Tier = { ring: ['#A78BFA', '#6D28D9'], ink: '#C4B5FD' };
const gold: Tier = { ring: ['#FDE68A', '#D4A017'], ink: '#F7C948' };
const ruby: Tier = { ring: ['#FF6B8A', '#B0103F'], ink: '#FF7A97' };
const legendary: Tier = { ring: ['#FDE68A', '#F97316', '#E11D48', '#8B5CF6'], ink: '#FFE08A', glow: true, glowColor: '#F7B731' };
/** Mythic 1000+: purple into gold, as asked for the legendary mythic frame. */
const mythicLegendary: Tier = { ring: ['#C4B5FD', '#8B5CF6', '#F7B731', '#FDE68A'], ink: '#FDE68A', glow: true, glowColor: '#A78BFA' };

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
  if (count >= 1000) return mythicLegendary;
  if (count >= 500) return gold;
  if (count >= 300) return ruby;
  return plain;
}

function Frame({ tier, children, compact }: { tier: Tier; children: ReactNode; compact?: boolean }) {
  return (
    <LinearGradient colors={tier.ring} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={[styles.ring, compact && styles.ringCompact, tier.glow && [styles.glow, { shadowColor: tier.glowColor ?? '#F7B731' }]]}>
      <View style={[styles.plate, compact && styles.plateCompact]}>{children}</View>
    </LinearGradient>
  );
}

const emblem = require('../../assets/x/collection_emblem.png');

/**
 * The collection-level emblem: the crystal artwork with the seller's real level in its centre,
 * inside a ring whose colour follows the level tier (plain, purple 50+, gold 70+, mythic red 87+,
 * legendary 95+ with a soft glow). Works for any level, 101 and beyond.
 */
export function CollectionEmblem({ level, size = 40 }: { level: number; size?: number }) {
  const t = collectionTier(level);
  const ring = Math.max(2, Math.round(size * 0.065));
  const digits = String(level).length;
  // Heavy rounded game digits sized to fill the gem's centre, three digits included.
  const fontSize = Math.round(size * (digits >= 3 ? 0.4 : 0.5));
  return (
    <LinearGradient colors={t.ring} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={[{ width: size + ring * 2, height: size + ring * 2, borderRadius: size, padding: ring },
        t.glow && [styles.glow, { shadowColor: t.glowColor ?? '#F7B731' }]]}>
      <View style={[styles.emblemPlate, { borderRadius: size }]}>
        <Image source={emblem} style={{ width: size * 1.02, height: size * 1.02 }} contentFit="contain" accessibilityIgnoresInvertColors />
        <View style={[StyleSheet.absoluteFill, styles.emblemCentre]} pointerEvents="none">
          <EmblemNumber value={String(level)} fontSize={fontSize} />
        </View>
      </View>
    </LinearGradient>
  );
}

/**
 * React Native has no text stroke or gradient text, so the number is layered: the dark outline is
 * the number stacked at eight small offsets, the gold body sits on top, and a paler copy clipped to
 * the upper half gives the polished two-tone shine of in-game level badges.
 */
function EmblemNumber({ value, fontSize }: { value: string; fontSize: number }) {
  const w = Math.max(1, Math.round(fontSize * 0.09));
  const offsets = [[-w, 0], [w, 0], [0, -w], [0, w], [-w, -w], [w, -w], [-w, w], [w, w]];
  const lineHeight = Math.round(fontSize * 1.15);
  const base = [styles.emblemNum, { fontSize, lineHeight }];
  return (
    <View>
      {offsets.map(([x, y], i) => (
        <Text key={i} allowFontScaling={false} style={[base, styles.emblemStroke, { transform: [{ translateX: x }, { translateY: y + 1 }] }]}>{value}</Text>
      ))}
      <Text allowFontScaling={false} style={[base, styles.emblemGold]}>{value}</Text>
      <View style={[styles.emblemShine, { height: Math.round(lineHeight * 0.52) }]} pointerEvents="none">
        <Text allowFontScaling={false} style={[base, styles.emblemPale]}>{value}</Text>
      </View>
    </View>
  );
}

export function CollectionBadge({ level, compact }: { level: number; compact?: boolean }) {
  const t = collectionTier(level);
  return (
    <View style={styles.collection} accessible accessibilityLabel={`مستوى المجموعات ${level}`}>
      <CollectionEmblem level={level} size={compact ? 54 : 66} />
      <View style={{ gap: 0, flexShrink: 1 }}>
        <Label size={compact ? 12 : 13} weight="bold" color={t.ink} numberOfLines={1}>{compact ? 'مجموعات' : 'مستوى المجموعات'}</Label>
        <Label size={11} color={colors.muted}>{collectionTierName(level)}</Label>
      </View>
    </View>
  );
}

export const collectionTierName = (level: number) =>
  level >= 95 ? 'أسطوري' : level >= 87 ? 'ميثيك' : level >= 70 ? 'ذهبي' : level >= 50 ? 'بنفسجي' : 'عادي';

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

/** Upgraded guns get a quiet golden glow from 50 up. */
export function GunsBadge({ upgraded, maxed, compact }: { upgraded: number; maxed: number; compact?: boolean }) {
  const t: Tier = upgraded >= 50 ? { ...gold, glow: true, glowColor: '#F7B731' } : plain;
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
  glow: { shadowColor: '#F7B731', shadowOpacity: 0.5, shadowRadius: 7, shadowOffset: { width: 0, height: 0 }, elevation: 5 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignItems: 'center' },
  collection: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  emblemPlate: { flex: 1, backgroundColor: '#120C2A', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  emblemCentre: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emblemNum: { fontFamily: fonts.emblem, includeFontPadding: false, textAlign: 'center', writingDirection: 'ltr', letterSpacing: 0.5 },
  emblemStroke: { position: 'absolute', left: 0, right: 0, color: '#2B1704' },
  emblemGold: { color: '#F4B93E' },
  emblemShine: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  emblemPale: { color: '#FFF0BE' },
  plate: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#120C2A', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  plateCompact: { paddingHorizontal: 7, paddingVertical: 2 },
  sep: { width: 1, height: 12, backgroundColor: colors.lineStrong, marginHorizontal: 2 },
  rare: {
    flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 3,
    borderRadius: radius.pill, backgroundColor: 'rgba(247,183,49,0.12)', borderWidth: 1, borderColor: 'rgba(247,183,49,0.45)',
  },
  rareSmall: { paddingHorizontal: 7, paddingVertical: 2 },
});

/**
 * The account facts buyers compare first, shown on every listing card: the collection emblem,
 * mythic count, upgraded/maxed guns, X-suits and the first rare item.
 */
export function AccountBadges({ a }: { a: AccountSummary }) {
  const { data: rares } = useQuery(fetchRareItems, [] as RareItem[]);
  const named = a.rares.map((k) => rares.find((r) => r.key === k)).filter(Boolean) as RareItem[];
  return (
    <View style={{ gap: 5 }}>
      {a.collection > 0 && <CollectionBadge level={a.collection} compact />}
      <View style={styles.badgeRow}>
        {a.mythic > 0 && <MythicBadge count={a.mythic} compact />}
        {(a.upgraded > 0 || a.maxed > 0) && <GunsBadge upgraded={a.upgraded} maxed={a.maxed} compact />}
        {a.xSuits > 0 && <StatChip icon="sparkles" value={a.xSuits} label="X" />}
      </View>
      {named.length > 0 && (
        <View style={styles.badgeRow}>
          <RareTag item={named[0]} small />
          {named.length > 1 && <Label size={11} color={colors.gold}>{`+${named.length - 1} نوادر`}</Label>}
        </View>
      )}
    </View>
  );
}
