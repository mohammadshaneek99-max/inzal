import { STORE_EDITION } from '../../lib/edition';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View, type DimensionValue } from 'react-native';
import type { CatalogItem } from '../../data/api';
import {
  MAX_TRAITS, metroImage, rarityInfo, sectionArt, stashSummary, traitLabel, variantInfo,
  type MetroRarity, type MetroVariant,
} from '../../data/metro';
import { useCurrency } from '../../lib/currency';
import { colors, radius, space } from '../../theme';
import { Label, Num, VerifiedBadge, money } from '../ui';

/**
 * The skin as a small label. Iron Front and Cobra in their own colour; «مرقّعة» (plain) gets a
 * dark plate with a gold edge so it reads as a premium skin too, not as «no skin».
 */
export function VariantTag({ variant, size = 'sm' }: { variant: MetroVariant; size?: 'sm' | 'md' }) {
  const v = variantInfo[variant];
  const plain = variant === 'plain';
  return (
    <View style={[styles.variant, size === 'md' && styles.variantMd,
      plain ? styles.variantPlain : { borderColor: `${v.color}66`, backgroundColor: `${v.color}1A` }]}>
      {plain && <Ionicons name="shield" size={size === 'md' ? 12 : 10} color={colors.primary} />}
      <Label size={size === 'md' ? 13 : 11} weight="bold" color={plain ? v.color : v.color}>{v.label}</Label>
    </View>
  );
}

/** One star per special trait, out of the game's four. */
export function TraitStars({ count, size = 13 }: { count: number; size?: number }) {
  return (
    <View style={styles.stars} accessibilityLabel={count ? `${count} ميزات` : 'بدون ميزات'}>
      {Array.from({ length: MAX_TRAITS }, (_, i) => (
        <Ionicons key={i} name="star" size={size} color={i < count ? colors.primary : colors.lineStrong} />
      ))}
      <Label size={11} color={colors.muted} style={{ marginStart: 4 }}>{count ? `${count} ميزات` : 'بدون ميزات'}</Label>
    </View>
  );
}

/** The game's trait names as chips, for the product page. */
export function TraitChips({ traits }: { traits: string[] }) {
  if (!traits.length) return null;
  return (
    <View style={styles.traitWrap}>
      {traits.map((t) => (
        <View key={t} style={styles.trait}>
          <Ionicons name="star" size={11} color={colors.primary} />
          <Label size={12} weight="bold">{traitLabel(t)}</Label>
        </View>
      ))}
    </View>
  );
}

/** Three items fanned over each other: the picture for a «full stash». */
export function StashArt({ size = 120 }: { size?: number }) {
  const pics = [sectionArt.armor, sectionArt.weapons, sectionArt.helmets].filter(Boolean);
  return (
    <View style={{ width: size * 1.3, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {pics.map((p, i) => (
        <Image key={i} source={p!} contentFit="contain" accessible={false}
          style={{
            position: 'absolute', width: size * (i === 1 ? 1 : 0.78), height: size * (i === 1 ? 1 : 0.78),
            transform: [{ translateX: (i - 1) * size * 0.32 }, { rotate: `${(i - 1) * 10}deg` }],
            zIndex: i === 1 ? 2 : 1, opacity: i === 1 ? 1 : 0.9,
          }} />
      ))}
    </View>
  );
}

/** A Metro listing on the grid: picture on a dark tile with a rarity line, then name, skin, stars, price. */
export function MetroCard({ item, width = '100%' }: { item: CatalogItem; width?: DimensionValue }) {
  useCurrency();
  const m = item.metro;
  const rarity: MetroRarity = m?.rarity ?? 'gold';
  // The catalogue picture keeps the grid uniform; the seller's own photos are on the product page.
  const pic = metroImage(m?.key, m?.variant) ?? item.image;
  const stash = m?.stash ?? null;
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={STORE_EDITION ? item.title : `${item.title}، ${money(item.price)}`}
      onPress={() => router.push(item.href as never)} style={({ pressed }) => [{ width }, pressed && { opacity: 0.85 }]}>
      <View style={styles.card}>
        <View style={[styles.tile, { borderBottomColor: rarityInfo[rarity].color }]}>
          {stash ? <StashArt size={96} /> : <Image source={pic} style={styles.pic} contentFit="contain" transition={150} />}
        </View>
        <View style={styles.body}>
          <Label size={15} weight="heavy" numberOfLines={1}>{item.title}</Label>
          {stash
            ? <Label size={12} color={colors.textSoft} numberOfLines={2}>{stashSummary(stash)}</Label>
            : <>
              {m?.variant && <VariantTag variant={m.variant} />}
              <TraitStars count={m?.traits.length ?? 0} />
            </>}
          <View style={styles.storeRow}>
            <Label size={11} color={colors.muted} numberOfLines={1} style={{ flexShrink: 1 }}>{item.storeName}</Label>
            {item.storeVerified && <VerifiedBadge size={12} />}
          </View>
          {!STORE_EDITION && <Num size={17} color={colors.gold}>{money(item.price)}</Num>}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  variant: {
    flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start',
    borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2,
  },
  variantMd: { paddingHorizontal: 12, paddingVertical: 4 },
  variantPlain: { backgroundColor: '#14110A', borderColor: colors.primary },
  stars: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  traitWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  trait: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: radius.pill, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.lineStrong,
  },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  tile: { height: 128, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3 },
  pic: { width: '88%', height: '92%' },
  body: { padding: space(3), gap: 6, alignItems: 'flex-start' },
  storeRow: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' },
});
