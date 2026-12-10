import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { AccountCard } from '../../src/components/kit';
import { Button, Card, Label, Num, Pill, Screen, ScreenHeader, SectionTitle, VerifiedBadge } from '../../src/components/ui';
import { accountListings, featuredStores } from '../../src/data/mock';
import { ar } from '../../src/i18n/ar';
import { colors, radius, space } from '../../src/theme';

function Stat({ value, label, icon }: { value: string; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }) {
  return (
    <View style={styles.stat}>
      <Ionicons name={icon} size={18} color={colors.gold} />
      <Num size={17}>{value}</Num>
      <Label size={11} color={colors.muted} align="center">{label}</Label>
    </View>
  );
}

export default function StoreScreen() {
  const store = featuredStores[0];
  const items = accountListings.filter((a) => a.store === store.name);
  return (
    <Screen>
      <ScreenHeader title={store.name} />
      <View style={styles.cover}>
        <Image source={require('../../assets/p/xsuits.webp')} style={StyleSheet.absoluteFill} contentFit="cover" />
        <LinearGradient colors={['transparent', colors.bg]} style={StyleSheet.absoluteFill} start={{ x: 0.5, y: 0.2 }} end={{ x: 0.5, y: 1 }} />
      </View>
      <View style={styles.head}>
        <Image source={store.image} style={styles.logo} contentFit="contain" />
        <View style={{ flex: 1, gap: 4 }}>
          <View style={styles.row}>
            <Label size={20} weight="heavy">{store.name}</Label>
            <VerifiedBadge size={18} />
          </View>
          <Pill tone="success">{ar.seller.online}</Pill>
        </View>
      </View>

      <Card style={styles.stats}>
        <Stat icon="star" value={store.rating.toFixed(1)} label={ar.store.rating} />
        <Stat icon="bag-check" value="1,284" label={ar.store.deals} />
        <Stat icon="flash" value="3" label={`${ar.store.response} (${ar.store.minutes})`} />
      </Card>

      <View style={styles.actions}>
        <Button label={ar.store.chat} icon="chatbubble-ellipses" variant="outline" style={{ flex: 1 }} onPress={() => router.push('/chat/c1')} />
        <Button label={ar.store.follow} icon="add" style={{ flex: 1 }} />
      </View>

      <SectionTitle title={ar.store.listings} />
      <View style={styles.grid}>{items.map((a) => <AccountCard key={a.id} a={a} />)}</View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  cover: { height: 150, borderRadius: radius.xl, overflow: 'hidden', marginHorizontal: -space(1) },
  head: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginTop: -space(8), paddingHorizontal: space(2) },
  logo: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.surfaceRaised, borderWidth: 2, borderColor: colors.gold },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stats: { flexDirection: 'row', justifyContent: 'space-around', marginTop: space(4) },
  stat: { alignItems: 'center', gap: 2, flex: 1 },
  actions: { flexDirection: 'row', gap: space(3), marginTop: space(4) },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space(3) },
});
