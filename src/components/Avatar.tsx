import { Image, type ImageSource } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { colors, levelColors, radius, space } from '../theme';
import { Label } from './ui';

export type StoreLevel = keyof typeof levelColors;

/**
 * A store's level from its completed sales and weighted rating. Both have to be earned: many
 * sales with a poor rating stay at the lower level.
 */
export function storeLevel(deals: number, rating: number): StoreLevel {
  if (deals >= 300 && rating >= 4.8) return 'legend';
  if (deals >= 100 && rating >= 4.6) return 'gold';
  if (deals >= 30 && rating >= 4.3) return 'silver';
  if (deals >= 5 && rating >= 3.8) return 'bronze';
  return 'new';
}

export const levelNames: Record<StoreLevel, string> = {
  new: 'جديد', bronze: 'برونزي', silver: 'فضي', gold: 'ذهبي', legend: 'أسطوري',
};

/**
 * A round picture with the store's level as a flat frame around it. A photo (a URI) fills the
 * circle; a bundled emblem sits inside it with a little room. The legend level gets a second
 * thin ring so it reads apart from gold.
 */
export function Avatar({ source, size = 52, level }: { source: ImageSource | number | null | undefined; size?: number; level?: StoreLevel }) {
  const ring = level ? levelColors[level] : colors.line;
  const width = level && level !== 'new' ? (size >= 64 ? 3 : 2) : 1;
  const photo = !!source && typeof source === 'object' && 'uri' in (source as object);
  const inner = size - width * 2 - (level === 'legend' ? 4 : 0);
  return (
    <View style={[styles.outer, { width: size, height: size, borderRadius: size / 2, borderColor: ring, borderWidth: width }]}
      accessibilityLabel={level && level !== 'new' ? `مستوى ${levelNames[level]}` : undefined}>
      <View style={[styles.inner, { width: inner, height: inner, borderRadius: inner / 2 },
        level === 'legend' && { borderWidth: 1, borderColor: levelColors.gold }]}>
        {source ? (
          <Image source={source} style={photo ? StyleSheet.absoluteFill : { width: inner * 0.78, height: inner * 0.78 }}
            contentFit={photo ? 'cover' : 'contain'} transition={photo ? 200 : 0} accessibilityIgnoresInvertColors />
        ) : null}
      </View>
    </View>
  );
}

/** The level as a small chip, for store pages and seller cards. Nothing for new stores. */
export function LevelChip({ level }: { level: StoreLevel }) {
  if (level === 'new') return null;
  const c = levelColors[level];
  return (
    <View style={[styles.chip, { borderColor: c }]}>
      <View style={[styles.chipDot, { backgroundColor: c }]} />
      <Label size={12} weight="bold" color={c}>{`متجر ${levelNames[level]}`}</Label>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { alignItems: 'center', justifyContent: 'center' },
  inner: { overflow: 'hidden', backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderWidth: 1,
    borderRadius: radius.pill, paddingHorizontal: space(3), paddingVertical: 3,
  },
  chipDot: { width: 7, height: 7, borderRadius: 4 },
});
