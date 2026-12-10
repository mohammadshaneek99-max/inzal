import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Label, Num, Rating, Screen, ScreenHeader, VerifiedBadge, money, type IconName } from '../../src/components/ui';
import { accountListings, listing, order, rankNames } from '../../src/data/mock';
import { ar } from '../../src/i18n/ar';
import { colors, radius, space } from '../../src/theme';

function Spec({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  return (
    <Card style={styles.spec}>
      <View style={styles.specTop}>
        <Label size={12} color={colors.textSoft} numberOfLines={1} style={{ flex: 1 }}>{label}</Label>
        <Ionicons name={icon} size={20} color="#A78BFA" />
      </View>
      <Label size={20} weight="heavy">{value}</Label>
    </Card>
  );
}

export default function ListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const a = accountListings.find((x) => x.id === id) ?? accountListings[0];
  const store = listing.store;
  const short = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n.toLocaleString('en-US'));
  return (
    <Screen
      footer={
        <View style={styles.footer}>
          <Button label={ar.listing.buy} icon="shield-checkmark" variant="gold" onPress={() => router.push(`/order/${order.number}`)} />
          <View style={styles.safe}>
            <Ionicons name="shield-checkmark" size={14} color={colors.gold} />
            <Label size={13} color={colors.textSoft}>{ar.listing.safeNote}</Label>
          </View>
        </View>
      }>
      <ScreenHeader title={a.title} />

      <View style={styles.hero}>
        <Image source={a.image} style={StyleSheet.absoluteFill} contentFit="cover" />
        <LinearGradient colors={['transparent', 'rgba(13,9,32,0.9)']} style={styles.heroShade} />
        <Num size={30} color={colors.gold} style={styles.heroPrice}>{money(a.price)}</Num>
      </View>

      <View style={styles.specs}>
        <Spec icon="trophy" label="أعلى رتبة" value={rankNames[a.rank]} />
        <Spec icon="bar-chart" label={ar.listing.level} value={String(a.level)} />
        <Spec icon="albums" label="مستوى الكولكشن" value={String(a.collection)} />
        <Spec icon="sparkles" label="بدلات X" value={String(a.xSuits)} />
        <Spec icon="flash" label={ar.listing.upgradedGuns} value={String(a.upgradedGuns)} />
        <Spec icon="flame" label="الشعبية" value={short(a.popularity)} />
        <Spec icon="link" label={ar.listing.binding} value={listing.binding} />
        <Spec icon="shirt" label={ar.listing.outfits} value={String(listing.outfits)} />
      </View>

      <Pressable accessibilityRole="button" accessibilityLabel={store.name} onPress={() => router.push(`/store/${store.id}`)}>
        <Card style={styles.store}>
          <Image source={store.image} style={{ width: 50, height: 50 }} contentFit="contain" />
          <View style={{ flex: 1, gap: 4 }}>
            <View style={styles.row}>
              <Label size={16} weight="heavy">{store.name}</Label>
              <VerifiedBadge />
            </View>
            <Rating value={store.rating} count={store.reviews} />
          </View>
          <Ionicons name="chevron-back" size={20} color={colors.muted} />
        </Card>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    height: 230, borderRadius: radius.xl, overflow: 'hidden', borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface,
  },
  heroShade: { position: 'absolute', start: 0, end: 0, bottom: 0, height: 90 },
  heroPrice: { position: 'absolute', bottom: space(3), end: space(4) },
  specs: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: space(3) },
  spec: { width: '48.5%', gap: space(1), paddingVertical: space(3) },
  specTop: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  store: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginTop: space(3), paddingVertical: space(3) },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  footer: { paddingHorizontal: space(4), paddingTop: space(3), paddingBottom: space(4), gap: space(2), backgroundColor: colors.bg },
  safe: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
});
