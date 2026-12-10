import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Card, IconButton, Label, Num, Pill, Rating, Screen, SectionTitle, VerifiedBadge, money } from '../../src/components/ui';
import { fetchTopStores, fetchWallet } from '../../src/data/api';
import { categoryIcons, categoryOrder, offers, wallet as demoWallet, type CategoryKey } from '../../src/data/mock';
import { useAuth } from '../../src/lib/auth';
import { isLive } from '../../src/lib/supabase';
import { useQuery } from '../../src/lib/useQuery';
import { ar } from '../../src/i18n/ar';
import { colors, fonts, radius, space } from '../../src/theme';

function CategoryTile({ k }: { k: CategoryKey }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={ar.categories[k]} style={styles.tileWrap}
      onPress={() => router.push(`/category/${k}`)}>
      {({ pressed }) => (
        <Card style={[styles.tile, pressed && { transform: [{ scale: 0.96 }] }]}>
          <Image source={categoryIcons[k]} style={styles.tileIcon} contentFit="contain" accessibilityIgnoresInvertColors />
          <Label size={14} weight="bold" align="center" numberOfLines={1}>{ar.categories[k]}</Label>
        </Card>
      )}
    </Pressable>
  );
}

export default function Home() {
  const { session } = useAuth();
  const { data: wallet } = useQuery(() => fetchWallet(session?.user.id), { ...demoWallet, pending: 0, withdrawing: 0 }, [session?.user.id]);
  const { data: stores } = useQuery(fetchTopStores, []);
  const store = stores[0];
  const showBalance = !isLive || !!session;
  return (
    <Screen>
      <View style={styles.top}>
        <IconButton icon="menu" label={ar.home.menu} onPress={() => router.push('/more')} />
        <Image source={require('../../assets/x/logo.png')} style={styles.logo} contentFit="contain"
          accessibilityLabel={`${ar.appName} - ${ar.tagline}`} />
        <IconButton icon="notifications-outline" label={ar.home.notifications} />
      </View>

      <View style={styles.search}>
        <Ionicons name="search" size={20} color={colors.muted} />
        <TextInput placeholder={ar.searchPlaceholder} placeholderTextColor={colors.muted}
          style={styles.searchInput} accessibilityLabel={ar.searchPlaceholder} />
      </View>

      {showBalance ? <Pressable accessibilityRole="button" accessibilityLabel={`${ar.home.myBalance} ${money(wallet.available)}`}
        onPress={() => router.push('/wallet')} style={styles.balance}>
        <Image source={require('../../assets/x/wallet.png')} style={{ width: 30, height: 30 }} contentFit="contain" />
        <Num size={18} color={colors.gold}>{money(wallet.available)}</Num>
        <Ionicons name="chevron-back" size={18} color={colors.muted} />
      </Pressable> : (
        <Pressable accessibilityRole="button" onPress={() => router.push('/login')} style={styles.balance}>
          <Ionicons name="log-in-outline" size={22} color={colors.gold} />
          <Label size={15} weight="bold">سجّل دخولك واشحن محفظتك</Label>
        </Pressable>
      )}

      <View style={styles.grid}>
        {categoryOrder.map((k) => <CategoryTile key={k} k={k} />)}
      </View>

      {store && <>
      <SectionTitle title={ar.home.onlineStores} leading={<View style={styles.liveDot} />} />
      <Pressable accessibilityRole="button" accessibilityLabel={store.name} onPress={() => router.push(`/store/${store.id}`)}>
        <Card style={styles.store}>
          <Image source={store.image} style={styles.storeImage} contentFit="contain" />
          <View style={{ flex: 1, gap: 4 }}>
            <View style={styles.row}>
              <Label size={16} weight="heavy">{store.name}</Label>
              {store.verified && <VerifiedBadge />}
            </View>
            {store.rating > 0 ? <Rating value={store.rating} count={store.reviews} /> : <Label size={12} color={colors.muted}>متجر جديد</Label>}
          </View>
          <Pill tone="success">{ar.home.online}</Pill>
          <Ionicons name="chevron-back" size={20} color={colors.muted} />
        </Card>
      </Pressable>
      </>}

      <SectionTitle title={ar.home.offers} leading={<Ionicons name="time-outline" size={18} color={colors.text} />} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space(4) }}
        contentContainerStyle={{ paddingHorizontal: space(4), gap: space(3) }}>
        {offers.map((o) => (
          <Pressable key={o.id} accessibilityRole="button" accessibilityLabel={`${o.title} ${money(o.price)}`}
            onPress={() => router.push(o.href as never)}>
            {({ pressed }) => (
              <Card style={[styles.offer, pressed && { transform: [{ scale: 0.97 }] }]}>
                <Image source={o.image} style={styles.offerImage} contentFit="cover" accessibilityIgnoresInvertColors />
                <View style={styles.offerBody}>
                  <Label size={14} weight="heavy" numberOfLines={1}>{o.title}</Label>
                  <View style={styles.offerPrice}>
                    <Num size={15} color={colors.gold}>{money(o.price)}</Num>
                    {o.was && <Num size={11} color={colors.muted} style={{ textDecorationLine: 'line-through' }}>{money(o.was)}</Num>}
                  </View>
                </View>
              </Card>
            )}
          </Pressable>
        ))}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 72, marginHorizontal: -space(2) },
  logo: { width: 170, height: 62 },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: space(2), height: 50, borderRadius: radius.pill, marginTop: space(2),
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, paddingHorizontal: space(4),
  },
  searchInput: { flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 15, textAlign: 'right', outlineStyle: 'none' } as never,
  balance: {
    flexDirection: 'row', alignItems: 'center', gap: space(3), alignSelf: 'center', marginTop: space(4),
    paddingHorizontal: space(5), height: 50, borderRadius: radius.md, backgroundColor: colors.surfaceRaised,
    borderWidth: 1, borderColor: colors.line,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: space(4), marginHorizontal: -space(1) },
  tileWrap: { width: '25%', padding: space(1) },
  tile: { alignItems: 'center', gap: space(1), paddingVertical: space(3), paddingHorizontal: 2, borderRadius: radius.md },
  tileIcon: { width: 64, height: 64 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.success },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  store: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
  storeImage: { width: 52, height: 52 },
  offer: { width: 160, padding: 0, overflow: 'hidden' },
  offerImage: { width: '100%', height: 140 },
  offerBody: { padding: space(3), gap: space(2) },
  offerPrice: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
});
