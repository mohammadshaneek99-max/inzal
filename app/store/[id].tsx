import { Ionicons } from '@expo/vector-icons';
import { Avatar, LevelChip, storeLevel } from '../../src/components/Avatar';
import { SellerPlayerCard } from '../../src/components/PlayerCard';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { EmptyState, LoadMore } from '../../src/components/kit';
import { ListingCard } from '../../src/components/ListingCard';
import { usePaged } from '../../src/lib/usePaged';
import { Button, Card, Label, Num, Pill, Screen, ScreenHeader, SectionTitle, VerifiedBadge } from '../../src/components/ui';
import { fetchMyWorkStoreId, fetchStore, storeBadgeNames, fetchStoreListings, lastSeenText, startConversation, type ListingCardData } from '../../src/data/api';
import { useAuth } from '../../src/lib/auth';
import { ReportButton } from '../../src/components/ReportButton';
import { errorText } from '../../src/lib/errors';
import { isLive } from '../../src/lib/supabase';
import { useQuery } from '../../src/lib/useQuery';
import { useState } from 'react';
import { ar } from '../../src/i18n/ar';
import { colors, radius, space } from '../../src/theme';
import { useCurrency } from '../../src/lib/currency';
import { countryName } from '../../src/data/countries';
import { SkeletonDetail, SkeletonGrid } from '../../src/components/Skeleton';
import { STORE_EDITION } from '../../src/lib/edition';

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
  useCurrency();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const uid = session?.user.id;
  const { data, loading: storeLoading } = useQuery(() => fetchStore(id), { store: null } as Awaited<ReturnType<typeof fetchStore>>, [id], { key: `store:${id}` });
  // The owner and the store's assistants see their own page without «راسل البائع» and «الإبلاغ».
  const { data: workStore } = useQuery(() => (uid ? fetchMyWorkStoreId(uid) : Promise.resolve(null)), null as string | null, [uid]);
  const [error, setError] = useState<string | null>(null);
  const store = data.store;
  const { items, loading, hasMore, loadMore } = usePaged<ListingCardData>((offset, limit) => fetchStoreListings(id, offset, limit), [id], (l) => l.id, 20);
  const chat = async () => {
    if (!isLive) { router.push('/chat/c1'); return; }
    try { router.push(`/chat/${await startConversation(id)}`); } catch (e) { setError(errorText(e)); }
  };
  if (!store) {
    return (
      <Screen><ScreenHeader title="" />
        {storeLoading ? <SkeletonDetail /> : <EmptyState text="هذا المتجر غير موجود أو أُغلق." icon="storefront-outline" action="تصفّح المتاجر" onAction={() => router.replace('/stores')} />}
      </Screen>
    );
  }
  const mine = !!uid && (store.ownerId === uid || workStore === store.id);
  const banned = store.status === 'banned';
  return (
    <Screen>
      <ScreenHeader title={store.name} />
      <View style={styles.cover}>
        <Image source={store.cover ? { uri: store.cover } : require('../../assets/p/cover-default.jpg')} style={StyleSheet.absoluteFill} contentFit="cover" />
        <LinearGradient colors={['transparent', colors.bg]} style={StyleSheet.absoluteFill} start={{ x: 0.5, y: 0.2 }} end={{ x: 0.5, y: 1 }} />
      </View>
      <View style={styles.head}>
        <Avatar source={store.image} size={84} level={storeLevel(store.deals, store.rating)} />
        <View style={{ flex: 1, gap: 4 }}>
          <View style={styles.row}>
            <Label size={20} weight="heavy">{store.name}</Label>
            {store.verified && <VerifiedBadge size={18} />}
          </View>
          <View style={[styles.row, { flexWrap: 'wrap' }]}>
            <LevelChip level={storeLevel(store.deals, store.rating)} />
            {lastSeenText(store.lastActive) && <Pill tone={lastSeenText(store.lastActive) === 'نشط الآن' ? 'success' : undefined} icon="time-outline">{lastSeenText(store.lastActive)!}</Pill>}
            {store.badge && <Pill tone="primary" icon="ribbon">{storeBadgeNames[store.badge]}</Pill>}
            {store.idVerified && <Pill tone="success" icon="finger-print">موثق بالهوية</Pill>}
            {store.country && store.country !== 'JO' && <Pill tone="gold" icon="earth">{`تاجر دولي • ${countryName(store.country)}`}</Pill>}
          </View>
        </View>
      </View>

      {banned && (
        <Card style={[styles.notice, { borderColor: colors.danger }]}>
          <Ionicons name="ban" size={22} color={colors.danger} />
          <Label size={13} style={{ flex: 1 }}>هذا المتجر موقوف بقرار من إدارة إنزال، ولا يمكن الشراء منه أو مراسلته.</Label>
        </Card>
      )}
      {store.bio && <Label size={14} color={colors.textSoft} style={{ marginTop: space(3) }}>{store.bio}</Label>}

      <Card style={styles.stats}>
        <Stat icon="star" value={store.rating ? store.rating.toFixed(1) : '—'} label={ar.store.rating} />
        {!STORE_EDITION && <Stat icon="bag-check" value={store.deals.toLocaleString('en-US')} label={ar.store.deals} />}
        <Stat icon="pricetags" value={hasMore ? `${items.length}+` : String(items.length)} label={ar.store.listings} />
      </Card>

      <View style={{ marginTop: space(3) }}><SellerPlayerCard storeId={id} /></View>

      {!mine && !banned && (
        <View style={styles.actions}>
          <Button label={ar.store.chat} icon="chatbubble-ellipses" variant="outline" style={{ flex: 1 }} onPress={chat} />
        </View>
      )}
      {mine && !STORE_EDITION && <Button label="لوحة المتجر" icon="storefront-outline" variant="outline" style={{ marginTop: space(4) }} onPress={() => router.push('/seller')} />}

      {error && <Label size={14} color={colors.danger} align="center" style={{ marginTop: space(3) }}>{error}</Label>}
      <SectionTitle title={ar.store.listings} />
      <View style={styles.grid}>
        {items.map((item) => <View key={item.id} style={styles.cell}><ListingCard item={item} width="100%" /></View>)}
      </View>
      {loading && items.length === 0 && <SkeletonGrid />}
      <LoadMore hasMore={hasMore} loading={loading && items.length > 0} onPress={loadMore} />
      {!loading && items.length === 0 && <EmptyState text="لا توجد منتجات معروضة في هذا المتجر حالياً." icon="cube-outline" />}
      {isLive && !mine && <ReportButton storeId={id} label="الإبلاغ عن هذا المتجر" />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cover: { height: 150, borderRadius: radius.xl, overflow: 'hidden', marginHorizontal: -space(1) },
  head: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginTop: -space(8), paddingHorizontal: space(2) },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stats: { flexDirection: 'row', justifyContent: 'space-around', marginTop: space(4) },
  stat: { alignItems: 'center', gap: 2, flex: 1 },
  actions: { flexDirection: 'row', gap: space(3), marginTop: space(4) },
  notice: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginTop: space(3) },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space(1.5) },
  cell: { width: '50%', padding: space(1.5) },
});
