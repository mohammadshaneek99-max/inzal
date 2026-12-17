import { Ionicons } from '@expo/vector-icons';
import { SellerPlayerCard } from '../../src/components/PlayerCard';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { AppOnlyNotice, EmptyState, Field } from '../../src/components/kit';
import { DeliveryTag, IdVerifiedTag } from '../../src/components/ListingCard';
import { countryName } from '../../src/data/countries';
import { TgVideo, VideoEmbed } from '../../src/components/VideoEmbed';
import { Button, Card, Label, Num, Pill, Screen, ScreenHeader, usd, VerifiedBadge, money, type IconName } from '../../src/components/ui';
import { ReportButton } from '../../src/components/ReportButton';
import { askPushOnce } from '../../src/lib/push';
import {
  emptyWallet, fetchAdminListingHistory, firstLinkNames, isFavorite, lastSeenText, startConversation, toggleFavorite, type FirstLink, fetchListing, fetchListingHistory, fetchMyPlayerIdentity, fetchRareItems, recordListingView, type PlayerIdentity, fetchBalance, placeOrder, fetchSectionStatus,
  type AdminListingHistory, type ListingDetail, type RareItem, fetchMyWorkStoreId,
} from '../../src/data/api';
import { categoryKeyFor, gunLabel, linkLabels, type LinkKind } from '../../src/data/filters';
import { CollectionBadge, GunsBadge, RareTag } from '../../src/components/Badges';
import { rankNames } from '../../src/data/mock';
import { ar } from '../../src/i18n/ar';
import { useAuth } from '../../src/lib/auth';
import { errorText } from '../../src/lib/errors';
import { isLive } from '../../src/lib/supabase';
import { useQuery } from '../../src/lib/useQuery';
import { useIdempotencyKey } from '../../src/lib/useIdempotencyKey';
import { colors, radius, space } from '../../src/theme';
import { useCurrency } from '../../src/lib/currency';
import { useCart } from '../../src/lib/cart';
import { popularityTypeLabel, subOptionLabel } from '../../src/data/filters';
import { subLabel } from '../../src/data/sections';
import { SkeletonDetail } from '../../src/components/Skeleton';
import { STORE_EDITION, sectionOnIos } from '../../src/lib/edition';
import { TraitChips, TraitStars, VariantTag } from '../../src/components/metro/MetroBits';
import { rarityInfo, stashFields, type MetroStash } from '../../src/data/metro';
import { daysAr, shortDuration } from '../../src/lib/arabic';
import { dirIcon } from '../../src/lib/rtl';

/** Metro gear: skin, rarity and the game's special traits; a full stash: what it holds. */
function MetroSpecs({ m }: { m: NonNullable<ListingDetail['metro']> }) {
  if (m.stash) {
    const stash = m.stash as MetroStash;
    return (
      <Card style={{ gap: space(3), marginTop: space(4) }}>
        <Label size={16} weight="heavy">محتوى المخزون</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {stashFields.filter((f) => (stash[f.key] ?? 0) > 0).map((f) => (
            <View key={f.key} style={styles.stashBox}>
              <Num size={20} color={colors.gold}>{String(stash[f.key])}</Num>
              <Label size={12} color={colors.textSoft}>{f.label}</Label>
            </View>
          ))}
        </View>
      </Card>
    );
  }
  const r = rarityInfo[m.rarity];
  return (
    <Card style={{ gap: space(3), marginTop: space(4) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), flexWrap: 'wrap' }}>
        <Label size={16} weight="heavy" style={{ flex: 1 }}>مواصفات الغرض</Label>
        <View style={[styles.rarity, { borderColor: r.color }]}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: r.color }} />
          <Label size={12} weight="bold" color={r.color}>{r.label}</Label>
        </View>
        {m.variant && <VariantTag variant={m.variant} size="md" />}
      </View>
      <TraitStars count={m.traits.length} size={16} />
      <TraitChips traits={m.traits} />
    </Card>
  );
}

/**
 * What buyers may know about this game account's past on Inzal (the Player ID itself stays
 * private): how many times it sold before and whether any of those sales had a dispute.
 * Admins can open the full record.
 */
function AccountHistory({ listingId, isAdmin }: { listingId: string; isAdmin: boolean }) {
  const { data: h } = useQuery(() => fetchListingHistory(listingId), null as Awaited<ReturnType<typeof fetchListingHistory>>, [listingId]);
  const [full, setFull] = useState<AdminListingHistory | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const openFull = async () => {
    try { setFull(await fetchAdminListingHistory(listingId)); } catch (e) { setErr(errorText(e)); }
  };
  if (!h) return null;
  return (
    <Card style={{ gap: space(2), marginTop: space(3) }}>
      <Label size={14} weight="heavy">سجل الحساب على إنزال</Label>
      {h.known ? (
        <>
          <View style={styles.linkRow}>
            <Label size={14} style={{ flex: 1 }}>بيع سابقاً على إنزال</Label>
            <Label size={13} weight="bold" color={h.soldCount > 0 ? colors.warn : colors.success}>{h.soldCount > 0 ? `${h.soldCount} مرة` : 'ولا مرة'}</Label>
          </View>
          <View style={styles.linkRow}>
            <Label size={14} style={{ flex: 1 }}>عليه نزاع سابق</Label>
            <Label size={13} weight="bold" color={h.hadDispute ? colors.danger : colors.success}>{h.hadDispute ? 'نعم' : 'لا'}</Label>
          </View>
        </>
      ) : <Label size={13} color={colors.muted}>لم يسجّل البائع معرّف اللاعب (ID) لهذا الحساب، فلا يوجد سجل لعرضه.</Label>}
      {isAdmin && !full && (
        <Pressable accessibilityRole="button" onPress={openFull}>
          <Label size={13} weight="bold" color={colors.primaryBright}>السجل الكامل (للإدارة)</Label>
        </Pressable>
      )}
      {err && <Label size={12} color={colors.danger}>{err}</Label>}
      {full && (
        <View style={{ gap: space(2) }}>
          <Label size={13} color={colors.textSoft}>{`معرّف اللاعب: ${full.playerId ?? 'غير مسجّل'}${full.ownership ? ` • رمز الملكية ${full.ownership.code} (${full.ownership.status})` : ''}`}</Label>
          {full.listings.map((x) => <Label key={x.id} size={12} color={colors.muted}>{`إعلان: ${x.title} • ${x.store} • ${({ active: 'معروض', draft: 'مسودة', paused: 'موقوف', sold: 'مباع', removed: 'محذوف' } as Record<string, string>)[x.status] ?? x.status}`}</Label>)}
          {full.orders.length === 0 && <Label size={12} color={colors.muted}>لا توجد طلبات على هذا الحساب.</Label>}
          {full.orders.map((o) => (
            <Pressable key={o.number} onPress={() => router.push(`/order/${o.number}`)}>
              <Label size={12} color={o.disputed ? colors.danger : colors.textSoft}>
                {`${o.number} • ${o.store} • ${((ar.status as Record<string, string>)[o.status] ?? o.status)} • \u2066$${o.total}\u2069 • ${o.when}${o.disputed ? ` • نزاع: ${o.disputeReason ?? ''}${o.resolution ? ` ← ${o.resolution}` : ''}` : ''}`}
              </Label>
            </Pressable>
          ))}
        </View>
      )}
    </Card>
  );
}

const needsPlayerId = ['by_player_id', 'gift_friendship', 'in_match', 'clan_transfer'];
const deliveryText: Record<string, string> = {
  by_player_id: 'على معرّفك (ID)', gift_friendship: 'هدية بعد الصداقة', in_match: 'داخل المباراة',
  account_handover: 'تسليم بيانات الحساب', redeem_code: 'رمز استرداد', clan_transfer: 'نقل الكلان',
  service_session: 'جلسة خدمة', file: 'ملف',
};
const linkText: Record<string, { label: string; tone: string }> = {
  changeable: { label: 'يمكنك تغييره', tone: colors.success },
  delayed: { label: 'يتغيّر بعد فترة', tone: colors.warn },
  locked: { label: 'مقفول', tone: colors.danger },
  none: { label: 'غير مربوط', tone: colors.muted },
};
const short = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n.toLocaleString('en-US'));

function Spec({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  return (
    <Card style={styles.spec}>
      <View style={styles.specTop}>
        <Label size={12} color={colors.textSoft} numberOfLines={1} style={{ flex: 1 }}>{label}</Label>
        <Ionicons name={icon} size={18} color={colors.icon} />
      </View>
      <Label size={18} weight="heavy">{value}</Label>
    </Card>
  );
}

/** Product photos, one per page, with dots underneath. */
function Gallery({ media }: { media: ListingDetail['media'] }) {
  const { width: screen } = useWindowDimensions();
  const width = Math.min(screen, 640) - space(8);
  const [page, setPage] = useState(0);
  // Each photo keeps its own shape (iPad landscape, square, tall...): the frame takes the current
  // photo's real aspect ratio once it loads, starting from iPad 4:3. Very tall shots are capped
  // so the page stays usable; they are still shown whole (contain), never cropped.
  const [ratios, setRatios] = useState<Record<number, number>>({});
  const ratio = Math.min(Math.max(ratios[page] ?? 4 / 3, 0.75), 2.4);
  const height = Math.round(width / ratio);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    setPage(Math.round(e.nativeEvent.contentOffset.x / width));
  // The carousel runs left-to-right on purpose: horizontal scroll offsets are reported
  // differently per platform in RTL, and a fixed direction keeps the page dots correct.
  return (
    <View style={{ direction: 'ltr' }}>
      <View style={styles.gallery}>
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onScroll}>
          {media.map((m, i) => (
            // Whole photo, never cropped: contain, over a dimmed blur of the same photo.
            <View key={`i${i}`} style={{ width, height, backgroundColor: colors.surface }}>
              <Image source={m.source as never} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={22} />
              <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} />
              <Image source={m.source as never} style={StyleSheet.absoluteFill} contentFit="contain"
                onLoad={(e) => {
                  const { width: w, height: h } = e.source;
                  if (w > 0 && h > 0) setRatios((r) => (r[i] ? r : { ...r, [i]: w / h }));
                }}
                accessibilityLabel={`صورة ${i + 1} من ${media.length}`} />
            </View>
          ))}
        </ScrollView>
        {media.length > 1 && (
          <View style={styles.videoTag}><Ionicons name="images" size={13} color={colors.text} /><Label size={11} weight="bold">{`${media.length} صور`}</Label></View>
        )}
      </View>
      {media.length > 1 && (
        <View style={styles.dots}>
          {media.map((m, i) => <View key={i} style={[styles.dot, i === page && styles.dotOn]} />)}
        </View>
      )}
    </View>
  );
}

function ListingScreen() {
  const { code } = useCurrency();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, profile } = useAuth();
  const uid = session?.user.id;
  const { data: l, loading, reload: reloadListing } = useQuery<ListingDetail | null>(() => fetchListing(id), null, [id], { key: `listing:${id}` });
  const { data: wallet, reload: reloadWallet } = useQuery(() => fetchBalance(uid), emptyWallet, [uid], { key: uid ? `balance:${uid}` : null });
  const [playerUid, setPlayerUid] = useState('');
  // The buyer's own locked PUBG ID fills in by itself; they can still type another (a gift).
  // A store assistant sees their store's products like the owner does (no buying).
  const { data: workStore } = useQuery(() => (uid ? fetchMyWorkStoreId(uid) : Promise.resolve(null)), null as string | null, [uid]);
  const { data: myPlayer } = useQuery(() => (uid ? fetchMyPlayerIdentity() : Promise.resolve(null)), null as PlayerIdentity | null, [uid]);
  useEffect(() => { if (myPlayer && !playerUid) setPlayerUid(myPlayer.playerId); }, [myPlayer]); // eslint-disable-line react-hooks/exhaustive-deps
  const [qty, setQty] = useState(1);
  const [asking, setAsking] = useState(false);
  const { data: favInit } = useQuery(() => isFavorite(uid, id), false, [uid, id]);
  // One view per signed-in user per day; the server ignores the owner and repeats.
  useEffect(() => { if (uid && id) recordListingView(id); }, [uid, id]);
  const [fav, setFav] = useState<boolean | null>(null);
  const faved = fav ?? favInit;
  const flipFav = async () => {
    if (!session) { router.push({ pathname: '/login', params: { returnTo: `/listing/${id}` } }); return; }
    try { setFav(await toggleFavorite(id)); } catch (e) { setError(errorText(e)); }
  };
  const [popOpen, setPopOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shortBy, setShortBy] = useState<number | null>(null);
  const [needKyc, setNeedKyc] = useState(false);
  // The admin can close a whole section; its products stay visible but can't be bought.
  const { data: sections, reload: reloadSections } = useQuery(fetchSectionStatus, {}, [], { key: 'home:sections', disk: true });
  const [buyKey, renewBuyKey] = useIdempotencyKey();
  const { data: rares } = useQuery(fetchRareItems, [] as RareItem[], [], { key: 'rares' });
  const cart = useCart();
  const [cartNote, setCartNote] = useState<string | null>(null);

  const addToCart = () => {
    if (!l) return;
    const cover = l.media[0]?.source as { uri?: string } | number | undefined;
    const result = cart.add({
      listingId: l.id, title: l.title, price: l.price, storeId: l.storeId, storeName: l.storeName,
      categorySlug: l.categorySlug, coverUri: typeof cover === 'object' && cover?.uri ? cover.uri : null,
      deliveryMethod: l.deliveryMethod,
    });
    setCartNote(result === 'full' ? 'السلة ممتلئة (20 منتجاً بحد أعلى).' : null);
  };
  const inCart = l ? cart.has(l.id) : false;

  // Coming back from the top-up screen: refresh the balance so the buyer can carry on.
  useFocusEffect(useCallback(() => { if (uid) { reloadWallet(); setShortBy(null); } }, [uid, reloadWallet]));

  // Questions before buying go to a conversation tied to this listing.
  const askSeller = async () => {
    if (!l) return;
    if (!session) { router.push({ pathname: '/login', params: { returnTo: `/listing/${id}` } }); return; }
    setAsking(true); setError(null);
    try { router.push(`/chat/${await startConversation(l.storeId, l.id)}`); } catch (e) { setError(errorText(e)); } finally { setAsking(false); }
  };

  const goTopup = () => router.push({ pathname: '/topup', params: { returnTo: `/listing/${id}`, need: shortBy?.toFixed(2) ?? '' } });

  const buy = async () => {
    if (!l) return;
    if (!isLive) { router.push('/order/INZ-482915'); return; }
    if (!session) { router.push({ pathname: '/login', params: { returnTo: `/listing/${id}` } }); return; }
    setError(null); setNeedKyc(false);
    // Friendly early check only; the server checks the balance again inside the same
    // transaction that holds the money, and nothing is reserved if it falls short.
    if (needsPlayerId.includes(l.deliveryMethod) && !/^\d{5,15}$/.test(playerUid.trim())) { setError('أدخل معرّفك (ID) في ببجي (أرقام فقط) ليعرف البائع أين يسلّم.'); return; }
    if (l.categorySlug === 'popularity' && !popOpen) { setError('أكّد أن الشعبية مفتوحة لديك قبل الدفع.'); return; }
    const total = Math.round(l.price * qty * 100) / 100;
    if (wallet.available < total) { setShortBy(Math.round((total - wallet.available) * 100) / 100); return; }
    setBusy(true);
    try {
      const res = await placeOrder(l.id, { playerUid: playerUid.trim() || undefined, popularityOpen: l.categorySlug === 'popularity' && popOpen, quantity: qty, expectedPrice: l.price, key: buyKey });
      renewBuyKey();
      askPushOnce();
      router.replace(`/order/${res.order_number}`);
    } catch (e) {
      const hint = (e as { hint?: string })?.hint;
      if (hint === 'insufficient_balance') {
        // Fresh balance, not the one captured when this screen rendered.
        reloadWallet();
        const fresh = await fetchBalance(uid).catch(() => wallet);
        setShortBy(Math.max(0.01, Math.round((l.price * qty - fresh.available) * 100) / 100));
      } else {
        setError(errorText(e));
        setNeedKyc(hint === 'kyc_required_buy');
        if (hint === 'category_closed') reloadSections();
        if (hint === 'price_changed') await reloadListing();
      }
    } finally {
      setBusy(false);
    }
  };

  if (!l || !sectionOnIos(l.categorySlug)) {
    return (
      <Screen><ScreenHeader title="" />
        {loading && !l ? <SkeletonDetail /> : <EmptyState text="هذا المنتج غير متوفر: ربما بِيع أو حذفه البائع." icon="cube-outline" action="تصفّح الأقسام" onAction={() => router.replace('/')} />}
      </Screen>
    );
  }
  const sectionKey = categoryKeyFor(l.categorySlug) ?? l.categorySlug;
  const sectionClosed = !!sectionKey && sections[sectionKey]?.open === false;
  const available = (l.status ?? 'active') === 'active' && l.storeActive !== false && !sectionClosed;
  const isOwn = !!uid && (l.storeOwnerId === uid || workStore === l.storeId);
  const isPackage = l.listingType === 'package';
  const maxQty = isPackage ? Math.max(1, Math.min(l.stock ?? 99, 99)) : 1;
  const s = l.specs;
  const rareItems = (s?.rares ?? []).map((k) => rares.find((r) => r.key === k)).filter(Boolean) as RareItem[];
  const successRate = l.storeDeals + l.storeDisputed > 0 ? Math.round((l.storeDeals / (l.storeDeals + l.storeDisputed)) * 100) : null;

  return (
    <Screen
      footer={STORE_EDITION ? (
        // App Store edition: no buying here; the listing is for browsing and talking to the store.
        <View style={styles.footer}>
          {error && <Label size={13} color={colors.danger} align="center">{error}</Label>}
          {!isOwn && available && <Button label={asking ? '...' : 'تواصل مع المتجر'} icon="chatbubble-ellipses-outline" variant="gold" onPress={asking ? undefined : askSeller} />}
        </View>
      ) : (
        <View style={styles.footer}>
          {shortBy != null && (
            <Card style={styles.short}>
              <Ionicons name="wallet-outline" size={22} color={colors.warn} />
              <View style={{ flex: 1, gap: 2 }}>
                <Label size={14} weight="bold">رصيدك لا يكفي لهذا الطلب</Label>
                <Label size={12} color={colors.textSoft}>
                  {`رصيدك ${money(wallet.available)}، وناقصك ${money(shortBy)}. المنتج غير محجوز؛ اشحن رصيدك ثم عُد لإتمام الشراء.`}
                </Label>
              </View>
              <Pressable accessibilityRole="button" onPress={goTopup} style={styles.topupBtn}>
                <Label size={13} weight="heavy" color={colors.onPrimary}>اشحن</Label>
              </Pressable>
            </Card>
          )}
          {error && <Label size={13} color={colors.danger} align="center">{error}</Label>}
          {needKyc && <Button label="وثّق هويتك الآن" icon="id-card-outline" variant="outline" onPress={() => router.push('/verify')} />}
          {!available ? (
            <Card style={styles.short}>
              <Ionicons name="close-circle-outline" size={22} color={colors.muted} />
              <Label size={14} weight="bold" style={{ flex: 1 }}>{sectionClosed ? 'هذا القسم متوقف حالياً، ولا يمكن الشراء منه الآن.' : l.status === 'sold' ? 'هذا المنتج مُباع أو نفدت كميته' : 'هذا المنتج غير متوفر حالياً'}</Label>
            </Card>
          ) : isOwn ? (
            <>
              <Label size={13} color={colors.muted} align="center">هذا منتجك، ولا يمكنك شراؤه.</Label>
              <Button label="تعديل المنتج" icon="create-outline" variant="outline" onPress={() => router.push({ pathname: '/seller/new', params: { id: l.id } })} />
            </>
          ) : (
            <>
              {l.categorySlug === 'metro' && <AppOnlyNotice text="شراء أغراض المترو متاح من تطبيق إنزال على الهاتف فقط، حمايةً للبائعين والمشترين من المحتالين." />}
              <Button label={busy ? '...' : `اشترِ عبر الوسيط المضمون • ${money(l.price * qty)}`} icon="shield-checkmark" variant="gold" onPress={busy ? undefined : buy} />
              {cartNote && <Label size={13} color={colors.warn} align="center">{cartNote}</Label>}
              <Button label={inCart ? 'في السلة • عرض السلة' : 'أضف إلى السلة'} icon={inCart ? 'cart' : 'cart-outline'} variant="outline"
                onPress={inCart ? () => router.push('/cart') : addToCart} />
            </>
          )}
          <View style={styles.safe}>
            <Ionicons name="lock-closed" size={13} color={colors.gold} />
            <Label size={12} color={colors.textSoft}>{code === 'USD' ? ar.listing.safeNote : `${ar.listing.safeNote} • الدفع بالدولار ${usd(l.price)}`}</Label>
          </View>
        </View>
      )}>
      <ScreenHeader title="تفاصيل المنتج" />

      <Gallery media={l.media} />
      {l.video && (
        <View style={{ marginTop: space(4), gap: space(2) }}>
          <View style={styles.row}>
            <Ionicons name={l.video.provider === 'youtube' ? 'logo-youtube' : 'logo-tiktok'} size={18} color={colors.textSoft} />
            <Label size={15} weight="heavy">فيديو المخزون</Label>
          </View>
          <VideoEmbed video={l.video} />
        </View>
      )}
      {!l.video && l.tgVideo && (
        <View style={{ marginTop: space(4), gap: space(2) }}>
          <View style={styles.row}>
            <Ionicons name="videocam" size={18} color={colors.textSoft} />
            <Label size={15} weight="heavy">فيديو المخزون</Label>
          </View>
          <TgVideo url={l.tgVideo.url} />
        </View>
      )}

      <View style={{ gap: space(2), marginTop: space(4) }}>
        <View style={styles.row}>
          <Label size={20} weight="heavy" style={{ flex: 1 }}>{l.title}</Label>
          <Pressable accessibilityRole="button" accessibilityLabel={faved ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'} onPress={flipFav} hitSlop={8}>
            <Ionicons name={faved ? 'heart' : 'heart-outline'} size={26} color={faved ? colors.danger : colors.textSoft} />
          </Pressable>
        </View>
        {!STORE_EDITION && <Num size={26} color={colors.gold}>{money(l.price)}</Num>}
        <View style={styles.tags}>
          {l.pick && <Pill tone="primary" icon="thumbs-up">موصى به من إنزال</Pill>}
          {l.ownershipVerified && <Pill tone="gold" icon="shield-checkmark">ملكية موثّقة</Pill>}
          {l.subcategory === 'planes' && <Pill tone="gold" icon="flash">دعم فوري</Pill>}
          {l.subcategory && <Pill icon="pricetag">{subLabel(l.subcategory) ?? popularityTypeLabel(l.subcategory) ?? ''}</Pill>}
          {subOptionLabel(l.subcategory, l.subOption) && <Pill tone="gold" icon="trophy">{subOptionLabel(l.subcategory, l.subOption)!}</Pill>}
          <DeliveryTag instant={l.instant} />
          {!STORE_EDITION && <>
            {l.warrantyDays > 0 && <Pill tone="success" icon="shield-checkmark">{`ضمان ${daysAr(l.warrantyDays)}`}</Pill>}
            <Pill icon="cube-outline">{deliveryText[l.deliveryMethod] ?? l.deliveryMethod}</Pill>
            {l.etaMinutes != null && <Pill icon="time-outline">{`خلال ${l.etaMinutes} دقيقة`}</Pill>}
          </>}
        </View>
      </View>

      {l.metro && <MetroSpecs m={l.metro} />}
      {s && <>
        <Label size={17} weight="heavy" style={styles.h}>المواصفات</Label>
        <View style={styles.tags}>
          <CollectionBadge level={s.collection} />
          {(s.upgradedGuns > 0 || s.maxedGuns > 0) && <GunsBadge upgraded={s.upgradedGuns} maxed={s.maxedGuns} />}
        </View>
        {rareItems.length > 0 && (
          <Card style={{ gap: space(2), marginTop: space(3), borderColor: colors.gold + '55' }}>
            <Label size={14} weight="heavy">النوادر</Label>
            <View style={styles.tags}>{rareItems.map((r) => <RareTag key={r.key} item={r} />)}</View>
          </Card>
        )}
        <View style={[styles.specs, { marginTop: space(3) }]}>
          <Spec icon="diamond" label="ميثيك" value={String(s.mythic)} />
          <Spec icon="sparkles" label="بدلات X" value={String(s.xSuits)} />
          <Spec icon="star" label="أسلحة ماكس" value={String(s.maxedGuns)} />
          <Spec icon="flash" label="أسلحة مطوّرة" value={String(s.upgradedGuns)} />
          <Spec icon="car-sport" label="سيارات مطوّرة" value={String(s.vehicles)} />
          <Spec icon="bar-chart" label="مستوى الحساب" value={String(s.level)} />
          {s.popularity > 0 && <Spec icon="flame" label="الشعبية" value={short(s.popularity)} />}
          {s.killMessages > 0 && <Spec icon="chatbox-ellipses" label="رسائل قتل" value={String(s.killMessages)} />}
          {s.rank && <Spec icon="trophy" label="أعلى رتبة" value={rankNames[s.rank] ?? s.rank} />}
        </View>

        {s.guns.length > 0 && (
          <Card style={{ gap: space(2), marginTop: space(3) }}>
            <Label size={14} weight="heavy">الأسلحة المطوّرة</Label>
            <View style={styles.tags}>{s.guns.map((g) => <Pill key={g} tone="gold" icon="flash">{gunLabel(g)}</Pill>)}</View>
          </Card>
        )}

        <Card style={{ gap: space(2), marginTop: space(3) }}>
          <Label size={14} weight="heavy">طرق الربط</Label>
          {(Object.keys(linkLabels) as LinkKind[]).map((k) => {
            const t = linkText[s.links[k]] ?? { label: s.links[k] ?? '-', tone: colors.muted };
            return (
              <View key={k} style={styles.linkRow}>
                <Label size={14} style={{ flex: 1 }}>{linkLabels[k]}</Label>
                <Label size={13} weight="bold" color={t.tone}>{t.label}</Label>
              </View>
            );
          })}
          {s.thirdLinkFree && <Label size={12} color={colors.success}>توجد خانة ربط ثالثة فارغة تربط بها حسابك.</Label>}
          {s.firstLink && (
            <View style={styles.linkRow}>
              <Label size={14} style={{ flex: 1 }}>طريقة التأسيس (أول ربط)</Label>
              <Label size={13} weight="bold" color={colors.gold}>{firstLinkNames[s.firstLink as FirstLink] ?? s.firstLink}</Label>
            </View>
          )}
        </Card>
        {l.categorySlug === 'accounts' && <AccountHistory listingId={l.id} isAdmin={profile?.role === 'admin'} />}
      </>}

      {l.description && <>
        <Label size={17} weight="heavy" style={styles.h}>الوصف</Label>
        <Card><Label size={14} color={colors.textSoft}>{l.description}</Label></Card>
      </>}

      {!STORE_EDITION && available && !isOwn && isPackage && (
        <Card style={[styles.row, { marginTop: space(4), justifyContent: 'space-between' }]}>
          <Label size={15} weight="heavy">الكمية</Label>
          <View style={styles.row}>
            <Pressable accessibilityRole="button" accessibilityLabel="قلّل" onPress={() => setQty((q) => Math.max(1, q - 1))} style={styles.qtyBtn}>
              <Ionicons name="remove" size={20} color={colors.text} />
            </Pressable>
            <Num size={18} style={{ minWidth: 36, textAlign: 'center' }}>{String(qty)}</Num>
            <Pressable accessibilityRole="button" accessibilityLabel="زيد" onPress={() => setQty((q) => Math.min(maxQty, q + 1))} style={styles.qtyBtn}>
              <Ionicons name="add" size={20} color={colors.text} />
            </Pressable>
          </View>
          {l.stock != null && <Label size={12} color={colors.muted}>{`متوفر ${l.stock}`}</Label>}
        </Card>
      )}

      {available && !isOwn && l.categorySlug === 'popularity' && (
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: popOpen }} onPress={() => setPopOpen((v) => !v)}>
          <Card style={[styles.row, { marginTop: space(4), borderColor: popOpen ? colors.success : colors.warn + '88' }]}>
            <Ionicons name={popOpen ? 'checkbox' : 'square-outline'} size={24} color={popOpen ? colors.success : colors.warn} />
            <View style={{ flex: 1, gap: 2 }}>
              <Label size={14} weight="bold">الشعبية مفتوحة لديّ</Label>
              <Label size={12} color={colors.muted}>من الإعدادات ← الخصوصية ← اجعل استقبال الشعبية مفتوحاً. إن كان مغلقاً فلن يتمكن البائع من الإرسال.</Label>
            </View>
          </Card>
        </Pressable>
      )}

      {!STORE_EDITION && needsPlayerId.includes(l.deliveryMethod) && (
        <View style={{ marginTop: space(4) }}>
          <Field label="معرّفك (ID) في ببجي" icon="game-controller-outline" keyboardType="number-pad" value={playerUid} onChangeText={setPlayerUid} placeholder="5123456789" />
        </View>
      )}

      <Label size={17} weight="heavy" style={styles.h}>البائع</Label>
      <Pressable accessibilityRole="button" accessibilityLabel={`متجر ${l.storeName}`} onPress={() => router.push(`/store/${l.storeId}`)}>
        <Card style={{ gap: space(3) }}>
          <View style={styles.row}>
            <Image source={require('../../assets/x/shop.png')} style={{ width: 48, height: 48 }} contentFit="contain" />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={styles.row}>
                <Label size={16} weight="heavy">{l.storeName}</Label>
                {l.storeVerified && <VerifiedBadge />}
              </View>
              {lastSeenText(l.storeLastActive) && <Label size={12} color={lastSeenText(l.storeLastActive) === 'نشط الآن' ? colors.success : colors.muted}>{lastSeenText(l.storeLastActive)}</Label>}
              {(l.storeIdVerified || l.storeCountry !== 'JO') && (
                <View style={styles.row}>
                  {l.storeIdVerified && <IdVerifiedTag />}
                  {l.storeCountry !== 'JO' && (
                    <View style={styles.row} accessibilityLabel={`تاجر دولي من ${countryName(l.storeCountry)}`}>
                      <Ionicons name="earth" size={13} color={colors.warn} />
                      <Label size={11} weight="bold" color={colors.warn}>{`تاجر دولي • ${countryName(l.storeCountry)}`}</Label>
                    </View>
                  )}
                </View>
              )}
              {l.storeRating > 0 ? (
                <View style={styles.row}>
                  <Ionicons name="star" size={13} color={colors.gold} />
                  <Num size={13} color={colors.textSoft}>{l.storeRating.toFixed(1)}</Num>
                  <Label size={12} color={colors.muted}>{`(${l.storeReviews} تقييم)`}</Label>
                </View>
              ) : <Label size={12} color={colors.muted}>لا تقييمات بعد</Label>}
            </View>
            <Ionicons name={dirIcon('chevron-back')} size={20} color={colors.muted} />
          </View>
          <View style={styles.stats}>
            {!STORE_EDITION && <>
              <View style={styles.stat}><Num size={17}>{l.storeDeals}</Num><Label size={11} color={colors.muted} align="center">صفقة ناجحة</Label></View>
              <View style={styles.stat}><Num size={17}>{successRate != null ? `${successRate}%` : '—'}</Num><Label size={11} color={colors.muted} align="center">بدون نزاع</Label></View>
            </>}
            <View style={styles.stat}><Num size={17}>{l.storeResponseMinutes != null ? shortDuration(l.storeResponseMinutes) : '—'}</Num><Label size={11} color={colors.muted} align="center">سرعة الرد</Label></View>
          </View>
        </Card>
      </Pressable>
      <View style={{ marginTop: space(3) }}><SellerPlayerCard storeId={l.storeId} /></View>
      {!isOwn && !STORE_EDITION && (
        <Button label={asking ? '...' : 'اسأل البائع قبل الشراء'} icon="chatbubble-ellipses-outline" variant="outline" style={{ marginTop: space(3) }}
          onPress={asking ? undefined : askSeller} />
      )}
      {!isOwn && <ReportButton storeId={l.storeId} listingId={l.id} label="الإبلاغ عن هذا الإعلان" />}

      {l.reviews.length > 0 && (
        <View style={{ gap: space(2), marginTop: space(3) }}>
          {l.reviews.map((r) => (
            <Card key={r.id} style={{ gap: 4 }}>
              <View style={styles.row}>
                {Array.from({ length: 5 }, (_, i) => <Ionicons key={i} name={i < r.rating ? 'star' : 'star-outline'} size={13} color={colors.gold} />)}
                <Label size={11} color={colors.muted} style={{ flex: 1 }} align="end">{r.when}</Label>
              </View>
              {r.comment && <Label size={13} color={colors.textSoft}>{r.comment}</Label>}
            </Card>
          ))}
        </View>
      )}

      <Card style={[styles.escrow]}>
        <Ionicons name="shield-checkmark" size={26} color={colors.success} />
        <View style={{ flex: 1, gap: 2 }}>
          <Label size={14} weight="heavy">كيف يحميك الوسيط المضمون؟</Label>
          <Label size={12} color={colors.textSoft}>
            يُحجز المبلغ لدى إنزال ولا يصل إلى البائع إلا بعد أن تستلم وتفحص. وإذا حدثت مشكلة تفتح نزاعاً فيتدخل دعم إنزال.
          </Label>
        </View>
      </Card>
    </Screen>
  );
}

export default ListingScreen;

const styles = StyleSheet.create({
  gallery: { borderRadius: radius.xl, overflow: 'hidden', borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface },
  videoTag: {
    position: 'absolute', top: space(3), start: space(3), flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.pill,
  },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: space(2) },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.surfaceHigh },
  dotOn: { width: 18, backgroundColor: colors.primaryBright },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  h: { marginTop: space(5), marginBottom: space(2) },
  specs: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  spec: { width: '48.5%', gap: space(1), paddingVertical: space(3) },
  specTop: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  stashBox: { minWidth: '30%', flexGrow: 1, alignItems: 'center', gap: 2, padding: space(3), borderRadius: radius.md, backgroundColor: colors.surfaceRaised },
  rarity: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: 4, borderTopWidth: 1, borderColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stats: { flexDirection: 'row', gap: space(2) },
  stat: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: space(2), borderRadius: radius.md, backgroundColor: colors.surface },
  escrow: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginTop: space(4) },
  short: { flexDirection: 'row', alignItems: 'center', gap: space(3), borderColor: colors.warn + '66' },
  topupBtn: { backgroundColor: colors.gold, paddingHorizontal: space(4), height: 38, borderRadius: radius.md, justifyContent: 'center' },
  qtyBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  footer: { paddingHorizontal: space(4), paddingTop: space(3), paddingBottom: space(4), gap: space(2), backgroundColor: colors.bg },
  safe: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
});
