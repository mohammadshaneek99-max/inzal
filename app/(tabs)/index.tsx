import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Card, IconButton, Label, Num, Pill, Rating, Screen, SectionTitle, VerifiedBadge, money } from '../../src/components/ui';
import { emptyWallet, fetchOffers, fetchTopStores, lastSeenText, fetchWallet, type ListingCardData } from '../../src/data/api';
import { Countdown, ListingCard } from '../../src/components/ListingCard';
import { categoryIcons, categoryOrder, type CategoryKey } from '../../src/data/mock';
import { useAuth } from '../../src/lib/auth';
import { isLive } from '../../src/lib/supabase';
import { useQuery } from '../../src/lib/useQuery';
import { ar } from '../../src/i18n/ar';
import { colors, fonts, radius, space } from '../../src/theme';
import { textStart } from '../../src/lib/rtl';
import { useCurrency } from '../../src/lib/currency';
import { useNotifications } from '../../src/lib/notifications';
import { useCart } from '../../src/lib/cart';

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
  useCurrency();
  const { session } = useAuth();
  const { unread } = useNotifications();
  const cart = useCart();
  const { data: wallet, reload: reloadWallet } = useQuery(() => fetchWallet(session?.user.id), emptyWallet, [session?.user.id]);
  const { data: stores, reload: reloadStores } = useQuery(fetchTopStores, []);
  const { data: offers, reload: reloadOffers } = useQuery(fetchOffers, [] as ListingCardData[]);
  useFocusEffect(useCallback(() => { if (session) reloadWallet(); }, [session, reloadWallet]));
  const [search, setSearch] = useState('');
  const showBalance = !isLive || !!session;
  return (
    <Screen onRefresh={() => Promise.all([reloadWallet(), reloadStores(), reloadOffers()])}>
      <View style={styles.top}>
        {/* Cart on one side, notifications on the other, logo in the middle. */}
        <View>
          <IconButton icon="cart-outline" label={cart.count ? `السلة، ${cart.count} منتج` : 'السلة'} onPress={() => router.push('/cart')} />
          {cart.count > 0 && <View style={[styles.bellBadge, { backgroundColor: colors.gold }]}><Num size={10} color="#1E1400">{cart.count}</Num></View>}
        </View>
        <Image source={require('../../assets/x/logo.png')} style={styles.logo} contentFit="contain"
          accessibilityLabel={`${ar.appName} - ${ar.tagline}`} />
        <View>
          <IconButton icon="notifications-outline" label={unread ? `${ar.home.notifications}، ${unread} جديدة` : ar.home.notifications}
            onPress={() => router.push(session ? '/notifications' : '/login')} />
          {unread > 0 && <View style={styles.bellBadge}><Num size={10}>{unread > 9 ? '9+' : unread}</Num></View>}
        </View>
      </View>

      <View style={styles.search}>
        <Ionicons name="search" size={20} color={colors.muted} />
        <TextInput placeholder={ar.searchPlaceholder} placeholderTextColor={colors.muted} returnKeyType="search"
          value={search} onChangeText={setSearch}
          onSubmitEditing={() => { if (search.trim()) router.push({ pathname: '/search', params: { q: search.trim() } }); }}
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

      {stores.length > 0 && <>
      <SectionTitle title="أبرز المتاجر" />
      <View style={{ gap: space(2) }}>
        {stores.slice(0, 4).map((store) => {
          const seen = lastSeenText(store.lastActive);
          return (
            <Pressable key={store.id} accessibilityRole="button" accessibilityLabel={store.name} onPress={() => router.push(`/store/${store.id}`)}>
              <Card style={styles.store}>
                <Image source={store.image} style={styles.storeImage} contentFit="contain" />
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={styles.row}>
                    <Label size={16} weight="heavy">{store.name}</Label>
                    {store.verified && <VerifiedBadge />}
                  </View>
                  {store.rating > 0 ? <Rating value={store.rating} count={store.reviews} /> : <Label size={12} color={colors.muted}>متجر جديد</Label>}
                </View>
                {seen && <Pill tone={seen === 'نشط الآن' ? 'success' : undefined}>{seen}</Pill>}
                <Ionicons name="chevron-back" size={20} color={colors.muted} />
              </Card>
            </Pressable>
          );
        })}
      </View>
      </>}

      {offers.length > 0 && <>
      <SectionTitle title={ar.home.offers} leading={<Countdown endsAt={offers[0].endsAt} />}
        action={ar.wallet.seeAll} onAction={() => router.push('/offers')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space(4) }}
        contentContainerStyle={{ paddingHorizontal: space(4), gap: space(3) }}>
        {offers.map((o) => <ListingCard key={o.id} item={o} />)}
      </ScrollView>
      </>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 72, marginHorizontal: -space(2) },
  logo: { width: 170, height: 62 },
  topSpacer: { width: 44 },
  bellBadge: { position: 'absolute', top: 4, end: 2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: space(2), height: 50, borderRadius: radius.pill, marginTop: space(2),
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, paddingHorizontal: space(4),
  },
  searchInput: { flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 15, textAlign: textStart, outlineStyle: 'none' } as never,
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
});
