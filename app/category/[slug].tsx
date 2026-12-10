import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, GradientButton, Label, Num, Price, ScreenHeader } from '../../src/components/ui';
import { popularityPacks } from '../../src/data/mock';
import { ar } from '../../src/i18n/ar';
import { colors, radius, space } from '../../src/theme';

export default function CategoryScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const title = slug === 'popularity' ? ar.popularity.title : ar.categories[slug as keyof typeof ar.categories] ?? '';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader title={title} />
      <ScrollView contentContainerStyle={{ padding: space(4), paddingTop: 0, gap: space(3) }}>
        <Card style={styles.battle}>
          <Label size={14} weight="bold" color={colors.textSoft} style={{ flex: 1 }}>{ar.popularity.battleEnds}</Label>
          <Num size={20} color={colors.gold}>02:14:37</Num>
        </Card>
        {popularityPacks.map((p) => (
          <Card key={p.id} style={styles.pack}>
            <Image source={p.image} style={styles.packImage} contentFit="cover" accessibilityIgnoresInvertColors />
            <View style={styles.packFooter}>
              <View style={{ flex: 1 }}>
                <Label size={17} weight="heavy">{p.title}</Label>
                <Price value={p.price} />
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`${ar.popularity.buy} ${p.title}`}
                onPress={() => router.push('/order/INZ-482915')} style={styles.buy}>
                <Label weight="bold">{ar.popularity.buy}</Label>
              </Pressable>
            </View>
          </Card>
        ))}
        <GradientButton label={ar.popularity.lastMinute} icon="flash" variant="gold" />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  battle: { flexDirection: 'row', alignItems: 'center', borderColor: 'rgba(245,184,46,0.35)', backgroundColor: colors.goldSoft },
  pack: { padding: 0, overflow: 'hidden' },
  packImage: { width: '100%', height: 150 },
  packFooter: { flexDirection: 'row', alignItems: 'center', padding: space(3), gap: space(3) },
  buy: { backgroundColor: colors.primary, borderRadius: radius.md, paddingHorizontal: space(5), paddingVertical: space(2) },
});
