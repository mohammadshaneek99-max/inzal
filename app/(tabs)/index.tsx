import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { Fragment, useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Card, IconButton, Label, Num, Pill, Rating, Screen, SectionTitle, Tap, VerifiedBadge, money, CountingMoney } from '../../src/components/ui';
import { Avatar, storeLevel } from '../../src/components/Avatar';
import { SearchBox } from '../../src/components/SearchBox';
import { BannerStrip } from '../../src/components/BannerStrip';
import { emptyWallet, fetchOffers, fetchTopStores, lastSeenText, fetchBalance, type ListingCardData } from '../../src/data/api';
import { ListingCard, StoreBadgeTag } from '../../src/components/ListingCard';
import { sectionIcon, type Section } from '../../src/data/sections';
import { useSections } from '../../src/lib/useSections';
import { defaultHomeLayout, fetchHomeLayout } from '../../src/lib/siteConfig';
import { useAuth } from '../../src/lib/auth';
import { isLive } from '../../src/lib/supabase';
import { useQuery } from '../../src/lib/useQuery';
import { FadeIn, SkeletonRows, SkeletonStrip } from '../../src/components/Skeleton';
import { ar } from '../../src/i18n/ar';
import { colors, radius, space } from '../../src/theme';
import { useCurrency } from '../../src/lib/currency';
import { useNotifications } from '../../src/lib/notifications';
import { useCart } from '../../src/lib/cart';
import { STORE_EDITION, sectionOnIos } from '../../src/lib/edition';
import { dirIcon } from '../../src/lib/rtl';

function CategoryTile({ s, columns }: { s: Section; columns: 3 | 4 }) {
  return (
    <View style={[styles.tileWrap, columns === 3 && { width: '33.333%' }]}>
      <Tap label={s.name} onPress={() => router.push(`/category/${s.key}`)} scaleTo={0.93}>
        <Card style={styles.tile}>
          <Image source={sectionIcon(s)} style={styles.tileIcon} contentFit="contain" accessibilityIgnoresInvertColors />
          <Label size={14} weight="bold" align="center" numberOfLines={1}>{s.name}</Label>
        </Card>
      </Tap>
    </View>
  );
}

export default function Home() {
  useCurrency();
  const { session } = useAuth();
  const { unread } = useNotifications();
  const cart = useCart();
  const { data: wallet, reload: reloadWallet } = useQuery(() => fetchBalance(session?.user.id), emptyWallet, [session?.user.id],
    { key: session ? `balance:${session.user.id}` : null });
  // Money of the person that is not free to spend yet: an open purchase, earnings on hold, a withdrawal on its way.
  const held = wallet.escrow + wallet.pending + wallet.withdrawing;
  const { data: stores, reload: reloadStores, loading: storesLoading } = useQuery(fetchTopStores, [], [], { key: 'home:stores', disk: true });
  const { data: offers, reload: reloadOffers, loading: offersLoading } = useQuery(fetchOffers, [] as ListingCardData[], [], { key: 'home:offers', disk: true });
  useFocusEffect(useCallback(() => { if (session) reloadWallet(); }, [session, reloadWallet]));
  // Sections the admin closed or took off the home screen don't show (unknown = shown).
  const { data: sectionList, reload: reloadSections } = useSections();
  const tiles = sectionList.filter((s) => s.onHome && sectionOnIos(s.key));
  const [search, setSearch] = useState('');
  const { data: layout, reload: reloadLayout } = useQuery(fetchHomeLayout, defaultHomeLayout, [], { key: 'home:layout', disk: true });
  const showBalance = !isLive || !!session;
  return (
    <Screen onRefresh={() => Promise.all([reloadWallet(), reloadStores(), reloadOffers(), reloadSections(), reloadLayout()])}>
      <View style={styles.top}>
        {/* Cart on one side, notifications on the other, logo in the middle. */}
        <View style={STORE_EDITION ? { width: 44 } : undefined}>
          {!STORE_EDITION && <IconButton filled size={22} icon="cart-outline" label={cart.count ? `السلة، ${cart.count} منتج` : 'السلة'} onPress={() => router.push('/cart')} />}
          {!STORE_EDITION && cart.count > 0 && <View style={[styles.bellBadge, { backgroundColor: colors.gold }]}><Num size={10} color={colors.onPrimary}>{cart.count}</Num></View>}
        </View>
        <Image source={require('../../assets/x/logo.png')} style={styles.logo} contentFit="contain"
          accessibilityLabel={`${ar.appName} - ${ar.tagline}`} />
        <View>
          <IconButton filled size={22} icon={unread ? 'notifications' : 'notifications-outline'} color={unread ? colors.primary : colors.text} label={unread ? `${ar.home.notifications}، ${unread} جديدة` : ar.home.notifications}
            onPress={() => router.push(session ? '/notifications' : '/login')} />
          {unread > 0 && <View style={styles.bellBadge}><Num size={10}>{unread > 9 ? '9+' : unread}</Num></View>}
        </View>
      </View>

      <View style={{ marginTop: space(2) }}>
        <SearchBox value={search} onChangeText={setSearch}
          onSubmit={(t) => router.push({ pathname: '/search', params: { q: t } })} />
      </View>

      {layout.filter((b) => b.on).map((block) => {
        switch (block.id) {
          case 'balance': return STORE_EDITION ? null : <Fragment key="balance">
      {showBalance ? <Tap label={`${ar.home.myBalance} ${money(wallet.available)}`}
        onPress={() => router.push('/wallet')} style={styles.balance}>
        <Image source={require('../../assets/x/wallet.png')} style={{ width: 30, height: 30 }} contentFit="contain" />
        <View style={{ alignItems: 'center' }}>
          <CountingMoney value={wallet.available} size={18} />
          {held > 0 && <Label size={11} color={colors.muted}>{`+ ${money(held)} معلّق`}</Label>}
        </View>
        <Ionicons name={dirIcon('chevron-back')} size={18} color={colors.muted} />
      </Tap> : (
        <Tap label="سجّل الدخول" onPress={() => router.push('/login')} style={styles.balance}>
          <Ionicons name="log-in-outline" size={22} color={colors.gold} />
          <Label size={15} weight="bold">سجّل الدخول واشحن محفظتك</Label>
        </Tap>
      )}

          </Fragment>;
          // Banners are written by the admin and may talk about buying; the App Store edition skips them.
          case 'banners': return STORE_EDITION ? null : <Fragment key="banners">
      <BannerStrip />

          </Fragment>;
          case 'sections': return <Fragment key="sections">
      <View style={styles.grid}>
        {tiles.map((s) => <CategoryTile key={s.key} s={s} columns={block.columns ?? 4} />)}
      </View>

          </Fragment>;
          case 'stores': return <Fragment key="stores">
      {stores.length === 0 && storesLoading && <View style={{ marginTop: space(6) }}><SkeletonRows count={3} /></View>}
      {stores.length > 0 && <FadeIn>
      <SectionTitle title="أبرز المتاجر" action="كل المتاجر" onAction={() => router.push('/stores')} />
      <View style={{ gap: space(2) }}>
        {stores.slice(0, block.count ?? 4).map((store) => {
          const seen = lastSeenText(store.lastActive);
          return (
            <Tap key={store.id} label={store.name} onPress={() => router.push(`/store/${store.id}`)} scaleTo={0.98}>
              <Card style={styles.store}>
                <Avatar source={store.image} size={54} level={storeLevel(store.deals, store.rating)} />
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={styles.row}>
                    <Label size={16} weight="heavy" numberOfLines={1} style={{ flexShrink: 1 }}>{store.name}</Label>
                    {store.verified && <VerifiedBadge />}
                    <StoreBadgeTag badge={store.badge} />
                  </View>
                  <View style={[styles.row, { flexWrap: 'wrap' }]}>
                    {store.rating > 0 ? <Rating value={store.rating} count={store.reviews} /> : <Label size={12} color={colors.muted}>لا تقييمات بعد</Label>}
                    {seen && (seen === 'نشط الآن'
                      ? <Pill tone="success">{seen}</Pill>
                      : <Label size={12} color={colors.muted}>{`• ${seen}`}</Label>)}
                  </View>
                </View>
                <Ionicons name={dirIcon('chevron-back')} size={20} color={colors.muted} />
              </Card>
            </Tap>
          );
        })}
      </View>
      </FadeIn>}

          </Fragment>;
          case 'offers': return STORE_EDITION ? null : <Fragment key="offers">
      {offers.length === 0 && offersLoading && !(stores.length === 0 && storesLoading) && <View style={{ marginTop: space(6) }}><SkeletonStrip /></View>}
      {offers.length > 0 && <FadeIn>
      <SectionTitle title={ar.home.offers}
        action={ar.wallet.seeAll} onAction={() => router.push('/offers')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space(4) }}
        contentContainerStyle={{ paddingHorizontal: space(4), gap: space(3) }}>
        {offers.map((o) => <ListingCard key={o.id} item={o} />)}
      </ScrollView>
      </FadeIn>}

          </Fragment>;
          case 'how': return STORE_EDITION ? null : <Fragment key="how">
      {(block.on && (!session || (!storesLoading && !offersLoading && stores.length === 0 && offers.length === 0)) ) && <HowItProtects />}
          </Fragment>;
          default: return null;
        }
      })}
    </Screen>
  );
}

/** For first visitors: how the guarantee works, in three steps. */
function HowItProtects() {
  const steps: { icon: keyof typeof Ionicons.glyphMap; title: string; text: string }[] = [
    { icon: 'wallet-outline', title: 'تدفع من محفظتك', text: 'يُحجز المبلغ لدى إنزال، ولا يصل إلى البائع بعد.' },
    { icon: 'cube-outline', title: 'يسلّمك البائع', text: 'تستلم الطلب وتفحصه على مهل خلال مدة الفحص.' },
    { icon: 'shield-checkmark-outline', title: 'تؤكد فيُحوَّل المبلغ', text: 'وإن ظهرت مشكلة تفتح نزاعاً، فيبقى المبلغ محجوزاً حتى يقرر الدعم.' },
  ];
  return (
    <Card style={{ marginTop: space(6), gap: space(3) }}>
      <Label size={16} weight="heavy">كيف يحميك إنزال</Label>
      {steps.map((s, i) => (
        <View key={s.title} style={[styles.row, { alignItems: 'flex-start', gap: space(3) }]}>
          <View style={styles.stepIcon}><Ionicons name={s.icon} size={18} color={colors.gold} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Label size={14} weight="bold">{`${i + 1}. ${s.title}`}</Label>
            <Label size={12} color={colors.textSoft}>{s.text}</Label>
          </View>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 72 },
  logo: { width: 170, height: 62 },
  bellBadge: {
    position: 'absolute', top: -2, end: -4, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 4, backgroundColor: colors.danger,
    alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.bg,
  },
  balance: {
    flexDirection: 'row', alignItems: 'center', gap: space(3), alignSelf: 'center', marginTop: space(4),
    paddingHorizontal: space(5), height: 50, borderRadius: radius.pill, backgroundColor: colors.surfaceRaised,
    borderWidth: 1, borderColor: colors.line,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: space(4), marginHorizontal: -space(1) },
  tileWrap: { width: '25%', padding: space(1) },
  tile: { alignItems: 'center', gap: space(1), paddingVertical: space(3), paddingHorizontal: 2, borderRadius: radius.lg },
  tileIcon: { width: 64, height: 64 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.success },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  store: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3), borderRadius: radius.xl },
});
