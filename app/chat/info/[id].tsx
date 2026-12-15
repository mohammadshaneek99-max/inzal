// The profile behind a chat's header, like a social profile: for the buyer it is the store (cover,
// badges, numbers, products, reviews, about); for the store's side it is the buyer as a person.
// Both get the chat's settings: mute, pin, photos, orders between the two, block and report.
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar, LevelChip, storeLevel } from '../../../src/components/Avatar';
import { ConfirmDialog, EmptyState, Segmented, requireAuth } from '../../../src/components/kit';
import { ListingCard } from '../../../src/components/ListingCard';
import { ReportButton } from '../../../src/components/ReportButton';
import { SkeletonDetail } from '../../../src/components/Skeleton';
import { Card, Label, Num, Pill, Screen, ScreenHeader, SectionTitle, Tap, Toggle, VerifiedBadge } from '../../../src/components/ui';
import { orderStage } from '../../../src/components/chat/chatBits';
import {
  fetchChatMedia, fetchPeerProfile, fetchStore, fetchStoreAbout, fetchStoreListings, lastSeenText, setBlocked, setConversationPref,
  storeBadgeNames, type ListingCardData, type PeerProfile, type StoreAbout,
} from '../../../src/data/api';
import { countryName } from '../../../src/data/countries';
import { errorText } from '../../../src/lib/errors';
import { useQuery } from '../../../src/lib/useQuery';
import { signedUrls } from '../../../src/lib/upload';
import { colors, radius, space } from '../../../src/theme';
import { dirIcon } from '../../../src/lib/rtl';
import { dateLocale } from '../../../src/lib/lang';

const monthYear = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString(dateLocale, { month: 'long', year: 'numeric' }) : '—');

function Stat({ value, label, tone }: { value: string; label: string; tone?: string }) {
  return (
    <View style={styles.stat}>
      <Num size={18} color={tone ?? colors.text}>{value}</Num>
      <Label size={11} color={colors.muted} align="center">{label}</Label>
    </View>
  );
}

function Row({ icon, label, value, onPress, danger, right }: {
  icon: React.ComponentProps<typeof Ionicons>['name']; label: string; value?: string; onPress?: () => void; danger?: boolean; right?: React.ReactNode;
}) {
  const body = (
    <View style={styles.settingRow}>
      <Ionicons name={icon} size={20} color={danger ? colors.danger : colors.icon} />
      <Label size={15} color={danger ? colors.danger : colors.text} style={{ flex: 1 }}>{label}</Label>
      {value ? <Label size={13} color={colors.muted}>{value}</Label> : null}
      {right}
      {onPress && !right ? <Ionicons name={dirIcon('chevron-back')} size={16} color={colors.muted} /> : null}
    </View>
  );
  return onPress ? <Tap label={label} onPress={onPress} scaleTo={0.98}>{body}</Tap> : body;
}

function StoreSide({ storeId }: { storeId: string }) {
  const { data: st, loading } = useQuery(() => fetchStore(storeId), { store: null } as Awaited<ReturnType<typeof fetchStore>>, [storeId], { key: `store:${storeId}` });
  const { data: items } = useQuery(() => fetchStoreListings(storeId, 0, 12), [] as ListingCardData[], [storeId]);
  const { data: about } = useQuery(() => fetchStoreAbout(storeId), null as StoreAbout | null, [storeId]);
  const [tab, setTab] = useState<'products' | 'reviews' | 'about'>('products');
  const s = st.store;
  if (!s) return loading ? <SkeletonDetail /> : <EmptyState text="هذا المتجر غير موجود أو أُغلق." icon="storefront-outline" />;
  const level = storeLevel(s.deals, s.rating);
  const seen = lastSeenText(s.lastActive);
  const disputeRate = s.deals > 0 && about ? Math.round((about.disputed / (s.deals + about.disputed)) * 100) : 0;
  return (
    <>
      <View style={styles.cover}>
        <Image source={s.cover ? { uri: s.cover } : require('../../../assets/p/cover-default.jpg')} style={StyleSheet.absoluteFill} contentFit="cover" />
        <LinearGradient colors={['transparent', colors.bg]} style={StyleSheet.absoluteFill} start={{ x: 0.5, y: 0.2 }} end={{ x: 0.5, y: 1 }} />
      </View>
      <View style={styles.head}>
        <Avatar source={s.image} size={84} level={level} />
        <View style={{ alignItems: 'center', gap: 6 }}>
          <View style={styles.inline}>
            <Label size={21} weight="heavy">{s.name}</Label>
            {s.verified && <VerifiedBadge size={18} />}
          </View>
          <View style={[styles.inline, { flexWrap: 'wrap', justifyContent: 'center' }]}>
            <Pill tone="gold" icon="storefront">صاحب متجر</Pill>
            <LevelChip level={level} />
            {s.badge && <Pill tone="primary" icon="ribbon">{storeBadgeNames[s.badge]}</Pill>}
            {s.idVerified && <Pill tone="success" icon="finger-print">موثق بالهوية</Pill>}
            {seen && <Pill tone={seen === 'نشط الآن' ? 'success' : undefined} icon="time-outline">{seen}</Pill>}
          </View>
          {s.bio && <Label size={13} color={colors.textSoft} align="center">{s.bio}</Label>}
        </View>
      </View>
      <Card style={styles.stats}>
        <Stat value={s.rating ? s.rating.toFixed(1) : '—'} label="التقييم" tone={colors.gold} />
        <Stat value={s.deals.toLocaleString('en-US')} label="صفقة مكتملة" />
        <Stat value={String(items.length)} label="منتج" />
        <Stat value={s.reviews} label="رأي" />
      </Card>
      <Tap label="فتح صفحة المتجر الكاملة" onPress={() => router.push(`/store/${storeId}`)} style={styles.storeLink}>
        <Ionicons name="storefront-outline" size={16} color={colors.primaryBright} />
        <Label size={13} weight="bold" color={colors.primaryBright}>صفحة المتجر الكاملة</Label>
      </Tap>
      <View style={{ marginTop: space(4) }}>
        <Segmented value={tab} onChange={setTab} options={[
          { key: 'products', label: 'المنتجات' }, { key: 'reviews', label: 'الآراء' }, { key: 'about', label: 'عن المتجر' },
        ]} />
      </View>
      {tab === 'products' && (items.length ? (
        <View style={styles.grid}>
          {items.map((it) => <View key={it.id} style={styles.cell}><ListingCard item={it} width="100%" /></View>)}
        </View>
      ) : <EmptyState text="لا توجد منتجات معروضة حالياً." icon="cube-outline" />)}
      {tab === 'reviews' && (about?.reviews.length ? (
        <View style={{ gap: space(2), marginTop: space(3) }}>
          {about.reviews.map((r) => (
            <Card key={r.id} style={{ gap: space(1) }}>
              <View style={styles.inline}>
                {[1, 2, 3, 4, 5].map((n) => <Ionicons key={n} name={n <= r.rating ? 'star' : 'star-outline'} size={14} color={colors.gold} />)}
                <View style={{ flex: 1 }} />
                <Label size={11} color={colors.muted}>{r.when}</Label>
              </View>
              {r.comment ? <Label size={14}>{r.comment}</Label> : <Label size={12} color={colors.muted}>بدون تعليق</Label>}
            </Card>
          ))}
        </View>
      ) : <EmptyState text="لا توجد آراء بعد." icon="star-outline" />)}
      {tab === 'about' && (
        <Card style={{ gap: space(1), marginTop: space(3) }}>
          <Row icon="flash-outline" label="سرعة الرد" value={about?.responseMinutes != null ? `خلال ${about.responseMinutes} دقيقة تقريباً` : '—'} />
          <Row icon="alert-circle-outline" label="نسبة النزاعات" value={`${disputeRate}%`} />
          <Row icon="earth-outline" label="البلد" value={countryName(s.country ?? 'JO')} />
          <Row icon="calendar-outline" label="على إنزال منذ" value={monthYear(about?.since)} />
        </Card>
      )}
    </>
  );
}

function PersonSide({ p }: { p: NonNullable<PeerProfile['person']> }) {
  return (
    <>
      <View style={[styles.head, { marginTop: space(2) }]}>
        <Avatar source={p.image} size={84} />
        <View style={{ alignItems: 'center', gap: 6 }}>
          <Label size={21} weight="heavy">{p.name}</Label>
          <View style={[styles.inline, { flexWrap: 'wrap', justifyContent: 'center' }]}>
            {p.store ? <Pill tone="gold" icon="storefront">{`صاحب متجر: ${p.store.name}`}</Pill> : <Pill icon="person">مشترٍ</Pill>}
            {p.verified ? <Pill tone="success" icon="finger-print">موثق بالهوية</Pill> : <Pill icon="shield-outline">غير موثق</Pill>}
          </View>
        </View>
      </View>
      <Card style={styles.stats}>
        <Stat value={String(p.purchases)} label="شراء مكتمل" />
        <Stat value={String(p.disputes)} label="نزاع" tone={p.disputes > 0 ? colors.danger : undefined} />
        <Stat value={monthYear(p.since)} label="مسجّل منذ" />
      </Card>
      {p.gameName || p.level ? (
        <Card style={{ gap: space(2), marginTop: space(3) }}>
          <View style={styles.inline}>
            <Ionicons name="game-controller" size={18} color={colors.primary} />
            <Label size={15} weight="heavy">حسابه في ببجي</Label>
          </View>
          {p.gameName ? <Row icon="person-outline" label="الاسم في اللعبة" value={p.gameName} /> : null}
          {p.level != null && <Row icon="trending-up-outline" label="المستوى" value={String(p.level)} />}
          <Label size={12} color={colors.muted}>معرّف اللاعب لا يظهر هنا، ويظهر لك داخل الطلب المدفوع فقط.</Label>
        </Card>
      ) : null}
      {p.store && (
        <Tap label="فتح متجره" onPress={() => router.push(`/store/${p.store!.id}`)} style={styles.storeLink}>
          <Ionicons name="storefront-outline" size={16} color={colors.primaryBright} />
          <Label size={13} weight="bold" color={colors.primaryBright}>فتح متجره</Label>
        </Tap>
      )}
    </>
  );
}

function Photos({ conversationId }: { conversationId: string }) {
  const { data: urls, loading } = useQuery(async () => (await signedUrls('chat-media', await fetchChatMedia(conversationId))).filter(Boolean) as string[], [] as string[], [conversationId]);
  if (loading && !urls.length) return <Label size={12} color={colors.muted} align="center">...</Label>;
  if (!urls.length) return <Label size={13} color={colors.muted} align="center">لا توجد صور في هذه المحادثة.</Label>;
  return (
    <View style={styles.photos}>
      {urls.map((u) => <Image key={u} source={{ uri: u }} style={styles.photo} contentFit="cover" />)}
    </View>
  );
}

function ChatInfoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: peer, loading, reload } = useQuery(() => fetchPeerProfile(id), null as PeerProfile | null, [id]);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'block' | 'hide' | null>(null);
  const [showPhotos, setShowPhotos] = useState(false);
  const [showOrders, setShowOrders] = useState(false);

  const act = async (fn: () => Promise<unknown>) => {
    try { setError(null); await fn(); reload(); } catch (e) { setError(errorText(e)); }
  };
  if (!peer) {
    return (
      <Screen><ScreenHeader title="" />
        {loading ? <SkeletonDetail /> : <EmptyState text="تعذّر فتح هذا الملف." icon="person-circle-outline" />}
      </Screen>
    );
  }
  return (
    <Screen>
      <ScreenHeader title={peer.kind === 'store' ? 'ملف المتجر' : 'ملف المشتري'} />
      {peer.kind === 'store' ? <StoreSide storeId={peer.storeId} /> : peer.person ? <PersonSide p={peer.person} /> : null}

      <SectionTitle title="إعدادات المحادثة" />
      <Card style={{ gap: space(1) }}>
        <Row icon="notifications-off-outline" label="كتم الإشعارات"
          right={<Toggle value={peer.muted} label="كتم الإشعارات" onValueChange={(v) => act(() => setConversationPref(id, v ? 'mute' : 'unmute'))} />} />
        <Row icon="pin-outline" label="تثبيت في أعلى القائمة"
          right={<Toggle value={peer.pinned} label="تثبيت" onValueChange={(v) => act(() => setConversationPref(id, v ? 'pin' : 'unpin'))} />} />
        <Row icon="images-outline" label="الصور في المحادثة" value={String(peer.media)} onPress={() => setShowPhotos((v) => !v)} />
        {showPhotos && <Photos conversationId={id} />}
        <Row icon="receipt-outline" label={peer.kind === 'store' ? 'طلباتي من هذا المتجر' : 'طلباته منك'} value={String(peer.orders.length)}
          onPress={peer.orders.length ? () => setShowOrders((v) => !v) : undefined} />
        {showOrders && peer.orders.map((o) => {
          const st = orderStage(o.status, peer.kind === 'store' ? 'buyer' : 'seller');
          return (
            <Tap key={o.number} label={`الطلب ${o.number}`} onPress={() => router.push(`/order/${o.number}`)} scaleTo={0.98}>
              <View style={styles.orderRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Label size={13} weight="bold" numberOfLines={1}>{o.title}</Label>
                  <Label size={11} color={colors.muted}>{`${o.number} • ${o.when}`}</Label>
                </View>
                <View style={[styles.stage, { backgroundColor: st.soft }]}><Label size={11} color={st.tone}>{st.text}</Label></View>
              </View>
            </Tap>
          );
        })}
      </Card>

      <Card style={{ gap: space(1), marginTop: space(3) }}>
        <Row icon="eye-off-outline" label="إخفاء المحادثة من قائمتي" onPress={() => setConfirm('hide')} />
        <Row icon={peer.iBlocked ? 'lock-open-outline' : 'ban-outline'} label={peer.iBlocked ? 'فك الحظر' : 'حظر'} danger
          onPress={() => (peer.iBlocked ? act(() => setBlocked(id, false)) : setConfirm('block'))} />
      </Card>
      {peer.kind === 'store' && <ReportButton storeId={peer.storeId} label="الإبلاغ عن هذا المتجر" />}
      {error && <Label size={13} color={colors.danger} align="center" style={{ marginTop: space(3) }}>{error}</Label>}

      <ConfirmDialog visible={confirm === 'block'} danger title="حظر هذا الشخص؟" message="لن يتمكن من مراسلتك ولن تتمكن من مراسلته إلى أن ترفع الحظر."
        confirmLabel="احظر" onCancel={() => setConfirm(null)} onConfirm={() => { setConfirm(null); act(() => setBlocked(id, true)); }} />
      <ConfirmDialog visible={confirm === 'hide'} title="إخفاء المحادثة؟" message="تختفي من قائمتك فقط، وتبقى الرسائل محفوظة. تعود تلقائياً عند وصول رسالة جديدة."
        confirmLabel="أخفِها" onCancel={() => setConfirm(null)}
        onConfirm={() => { setConfirm(null); act(async () => { await setConversationPref(id, 'hide'); router.replace('/chats'); }); }} />
    </Screen>
  );
}

export default requireAuth(ChatInfoScreen, 'الملف');

const styles = StyleSheet.create({
  cover: { height: 140, borderRadius: radius.xl, overflow: 'hidden', marginHorizontal: -space(1) },
  head: { alignItems: 'center', gap: space(2), marginTop: -space(10) },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stats: { flexDirection: 'row', justifyContent: 'space-around', marginTop: space(4) },
  stat: { alignItems: 'center', gap: 2, flex: 1 },
  storeLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: space(3), paddingVertical: space(2) },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space(1.5), marginTop: space(2) },
  cell: { width: '50%', padding: space(1.5) },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
  orderRow: { flexDirection: 'row', alignItems: 'center', gap: space(2), padding: space(2), borderRadius: radius.md, backgroundColor: colors.surfaceRaised },
  stage: { paddingHorizontal: space(2), paddingVertical: 2, borderRadius: radius.pill },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  photo: { width: '32%', aspectRatio: 1, borderRadius: radius.sm, backgroundColor: colors.surfaceRaised },
});
