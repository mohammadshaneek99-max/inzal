import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, IconButton, Label, Num } from '../../src/components/ui';
import { categoryIcons, categoryOrder, type CategoryKey } from '../../src/data/mock';
import { ar } from '../../src/i18n/ar';
import { colors, fonts, gradients, radius, space } from '../../src/theme';

function CategoryTile({ k }: { k: CategoryKey }) {
  const isPhoto = k === 'accounts';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={ar.categories[k]}
      onPress={() => router.push(k === 'popularity' ? '/category/popularity' : `/category/${k}`)}
      style={({ pressed }) => [styles.tile, pressed && { transform: [{ scale: 0.97 }] }]}>
      <View style={[styles.tileIcon, isPhoto && styles.tilePhoto]}>
        <Image source={categoryIcons[k]} style={isPhoto ? StyleSheet.absoluteFill : { width: 42, height: 42 }}
          contentFit={isPhoto ? 'cover' : 'contain'} accessibilityIgnoresInvertColors />
      </View>
      <Label size={13} weight="bold" style={{ textAlign: 'center' }}>{ar.categories[k]}</Label>
    </Pressable>
  );
}

export default function Home() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: space(4), paddingBottom: space(8) }} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.hero} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={styles.hero}>
          <View style={styles.heroTop}>
            <View style={{ alignItems: 'flex-start' }}>
              <Label size={34} weight="heavy" color={colors.primaryBright} style={styles.brand}>{ar.appName}</Label>
              <Label size={13} weight="bold" color={colors.gold}>{ar.tagline}</Label>
            </View>
            <IconButton icon="notifications-outline" label="الإشعارات" onPress={() => router.push('/more')} />
          </View>
          <View style={styles.heroBody}>
            <Label size={19} weight="heavy" style={{ flex: 1, lineHeight: 30 }}>{ar.heroTitle}</Label>
            <Image source={require('../../assets/brand-mark.png')} style={styles.heroMark} contentFit="contain" />
          </View>
        </LinearGradient>

        <Pressable accessibilityRole="search" style={styles.search} onPress={() => {}}>
          <TextInput placeholder={ar.searchPlaceholder} placeholderTextColor={colors.muted}
            style={styles.searchInput} accessibilityLabel={ar.searchPlaceholder} />
          <Ionicons name="search" size={20} color={colors.muted} />
        </Pressable>

        <View style={styles.grid}>
          {categoryOrder.map((k) => <CategoryTile key={k} k={k} />)}
        </View>

        <View style={styles.statsRow}>
          <Card style={[styles.stat, { borderColor: 'rgba(34,197,94,0.35)' }]}>
            <View style={{ flex: 1 }}>
              <Label size={13} weight="bold" color={colors.textSoft}>{ar.onlineStores}</Label>
              <Num size={20} color={colors.success}>1,247</Num>
            </View>
            <Image source={require('../../assets/ic/bag.webp')} style={styles.statIcon} contentFit="contain" />
          </Card>
          <Card style={[styles.stat, { backgroundColor: colors.surfaceRaised, borderColor: colors.lineStrong }]}>
            <View style={{ flex: 1 }}>
              <Label size={13} weight="bold" color={colors.textSoft}>{ar.readyToDeliver}</Label>
              <Label size={20} weight="heavy">{ar.readyFast}</Label>
            </View>
            <Image source={require('../../assets/ic/bolt.webp')} style={styles.statIcon} contentFit="contain" />
          </Card>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: space(4), borderWidth: 1, borderColor: colors.lineStrong, overflow: 'hidden' },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  brand: { lineHeight: 40, textShadowColor: 'rgba(139,92,246,0.6)', textShadowRadius: 14 },
  heroBody: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginTop: space(3) },
  heroMark: { width: 120, height: 96 },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: space(2), marginTop: space(4), height: 50, borderRadius: radius.pill,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, paddingHorizontal: space(4),
  },
  searchInput: { flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 15, textAlign: 'right', outlineStyle: 'none' } as never,
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: space(4), rowGap: space(3) },
  tile: { width: '25%', alignItems: 'center', gap: space(2) },
  tileIcon: {
    width: 66, height: 66, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.line,
  },
  tilePhoto: { overflow: 'hidden', borderColor: colors.primaryBright, borderWidth: 1.5 },
  statsRow: { flexDirection: 'row', gap: space(3), marginTop: space(5) },
  stat: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space(2), paddingVertical: space(3) },
  statIcon: { width: 40, height: 40 },
});
