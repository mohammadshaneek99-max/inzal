import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Label, Num, Screen, ScreenHeader, money } from '../../src/components/ui';
import { order, popularityPacks } from '../../src/data/mock';
import { ar } from '../../src/i18n/ar';
import { colors, radius, space } from '../../src/theme';

const points = (n: number) => n.toLocaleString('en-US');

export default function CategoryScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const title = slug === 'popularity' ? ar.popularity.title : ar.categories[slug as keyof typeof ar.categories] ?? '';

  return (
    <Screen>
      <ScreenHeader title={title} />

      <Card style={styles.battle}>
        <Ionicons name="flame" size={26} color="#FF5A3C" />
        <Label size={14} weight="bold" color={colors.textSoft} style={{ flex: 1 }}>{ar.popularity.battleEnds}</Label>
        <Num size={20} color={colors.gold}>02:14:37</Num>
      </Card>

      <View style={{ gap: space(3), marginTop: space(3) }}>
        {popularityPacks.map((p) => (
          <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`${ar.popularity.buy} ${p.title} ${money(p.price)}`}
            onPress={() => router.push(`/order/${order.number}`)}>
            {({ pressed }) => (
              <Card style={[styles.pack, pressed && { transform: [{ scale: 0.98 }] }]}>
                <View style={styles.packBody}>
                  <Label size={17} weight="heavy">{p.title}</Label>
                  <View style={styles.points}>
                    <Ionicons name="flame" size={16} color="#FF5A3C" />
                    <Num size={20}>{points(p.points)}</Num>
                  </View>
                  <View style={styles.pricePill}>
                    <Num size={15} color={colors.gold}>{money(p.price)}</Num>
                  </View>
                </View>
                <View style={styles.packImageWrap}>
                  <Image source={p.image} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
                  <LinearGradient colors={['transparent', 'rgba(0,0,0,0.55)']} style={styles.imageShade} />
                </View>
              </Card>
            )}
          </Pressable>
        ))}
      </View>

      <Button label={ar.popularity.lastMinute} icon="flash" variant="gold" style={{ marginTop: space(5) }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  battle: { flexDirection: 'row', alignItems: 'center', gap: space(3), borderColor: 'rgba(255,90,60,0.4)' },
  pack: { flexDirection: 'row', alignItems: 'stretch', padding: 0, overflow: 'hidden', minHeight: 132 },
  packBody: { flex: 1, padding: space(4), gap: space(2), justifyContent: 'center' },
  points: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pricePill: {
    alignSelf: 'flex-start', paddingHorizontal: space(3), paddingVertical: 5, borderRadius: radius.sm,
    backgroundColor: colors.goldSoft, borderWidth: 1, borderColor: 'rgba(247,183,49,0.4)',
  },
  packImageWrap: { width: 132, borderStartWidth: 1, borderColor: colors.lineStrong },
  imageShade: { position: 'absolute', start: 0, end: 0, bottom: 0, height: 40 },
});
