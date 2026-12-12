import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  adminFetchPicks, adminListReviews, adminSetListingPick, adminSetReviewHidden, adminSetStoreBadge, fetchStores,
  storeBadgeNames, type AdminReview, type ListingCardData, type StoreBadge, type StoreCard,
} from '../../data/api';
import { usePaged } from '../../lib/usePaged';
import { useQuery } from '../../lib/useQuery';
import { colors, radius, space } from '../../theme';
import { Chip, EmptyState, Field, LoadMore, Segmented } from '../kit';
import { Card, Label, money } from '../ui';
import { Act, type AdminAct } from './parts';

type View3 = 'reviews' | 'badges' | 'picks';
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/**
 * Buyers' reviews (hide one that breaks the rules), store badges and «موصى به» products.
 * Stars always stay what buyers gave; the admin hides, never writes a rating.
 */
export function RatingsAdmin({ act }: { act: AdminAct }) {
  const [view, setView] = useState<View3>('reviews');
  return (
    <View style={{ gap: space(3) }}>
      <Segmented<View3> value={view} onChange={setView}
        options={[{ key: 'reviews', label: 'تقييمات الناس' }, { key: 'badges', label: 'شارات المتاجر' }, { key: 'picks', label: 'موصى به' }]} />
      {view === 'reviews' && <Reviews act={act} />}
      {view === 'badges' && <Badges act={act} />}
      {view === 'picks' && <Picks act={act} />}
    </View>
  );
}

function Reviews({ act }: { act: AdminAct }) {
  const [hidden, setHidden] = useState(false);
  const { items, loading, hasMore, loadMore, reload } = usePaged((o, l) => adminListReviews(hidden, o, l), [hidden], (r) => r.id, 20);
  return (
    <View style={{ gap: space(3) }}>
      <View style={styles.row}>
        <Chip label="الظاهرة" active={!hidden} onPress={() => setHidden(false)} />
        <Chip label="المخفية" active={hidden} onPress={() => setHidden(true)} />
      </View>
      <Label size={12} color={colors.muted}>إخفاء التقييم يحذفه من صفحة المتجر ويُعاد حساب تقييم المتجر بدونه. لا تستعمله لإخفاء رأي سلبي صادق.</Label>
      {!loading && items.length === 0 && <EmptyState text={hidden ? 'لا توجد تقييمات مخفية' : 'لا توجد تقييمات بعد'} icon="star-outline" />}
      {items.map((r) => <ReviewRow key={r.id} r={r} act={act} onDone={reload} />)}
      <LoadMore hasMore={hasMore} loading={loading && items.length > 0} onPress={loadMore} />
    </View>
  );
}

function ReviewRow({ r, act, onDone }: { r: AdminReview; act: AdminAct; onDone: () => void }) {
  const [hiding, setHiding] = useState(false);
  const [reason, setReason] = useState('');
  return (
    <Card style={{ gap: space(2) }}>
      <View style={styles.row}>
        <View style={styles.stars}>
          {[1, 2, 3, 4, 5].map((i) => <Ionicons key={i} name={i <= r.rating ? 'star' : 'star-outline'} size={14} color={colors.gold} />)}
        </View>
        <Label size={12} color={colors.muted}>{r.when}</Label>
      </View>
      {r.comment ? <Label raw size={14}>{r.comment}</Label> : <Label size={12} color={colors.muted}>بدون تعليق</Label>}
      <Pressable accessibilityRole="link" onPress={() => router.push(`/store/${r.storeId}`)}>
        <Label size={12} color={colors.primaryBright}>{`${r.store}${r.buyer ? ` • من ${r.buyer}` : ''}${r.order ? ` • ${r.order}` : ''}`}</Label>
      </Pressable>
      {r.hidden && r.reason && <Label size={12} color={colors.warn}>{`سبب الإخفاء: ${r.reason}`}</Label>}
      {r.hidden ? (
        <Act label="إظهاره من جديد" tone="ok" onPress={() => act(async () => { await adminSetReviewHidden(r.id, false, null); onDone(); })} />
      ) : hiding ? (
        <View style={{ gap: space(2) }}>
          <Field placeholder="سبب الإخفاء (مثلاً: كلام مسيء)" value={reason} onChangeText={setReason} maxLength={200} />
          <View style={styles.row}>
            <Act label="أخفِه" tone="no" onPress={reason.trim().length >= 3 ? () => act(async () => { await adminSetReviewHidden(r.id, true, reason.trim()); onDone(); }) : undefined} />
            <Act label="تراجع" tone="plain" onPress={() => setHiding(false)} />
          </View>
        </View>
      ) : <Act label="إخفاء التقييم" tone="plain" onPress={() => setHiding(true)} />}
    </Card>
  );
}

function Badges({ act }: { act: AdminAct }) {
  const [q, setQ] = useState('');
  const { items, loading, hasMore, loadMore, reload } = usePaged<StoreCard>((o, l) => fetchStores(q, 'all', o, l), [q], (s) => s.id, 20);
  const set = (s: StoreCard, badge: StoreBadge | null) => act(async () => { await adminSetStoreBadge(s.id, badge); reload(); });
  return (
    <View style={{ gap: space(3) }}>
      <Field icon="search-outline" value={q} onChangeText={setQ} placeholder="ابحث عن متجر" />
      <Label size={12} color={colors.muted}>الشارة تظهر بجانب اسم المتجر في الرئيسية وقائمة المتاجر وصفحته.</Label>
      {!loading && items.length === 0 && <EmptyState text="لا توجد متاجر" icon="storefront-outline" />}
      {items.map((s) => (
        <Card key={s.id} style={{ gap: space(2) }}>
          <View style={styles.row}>
            <Image source={s.image} style={styles.avatar} contentFit="cover" />
            <Label size={15} weight="bold" style={{ flex: 1 }}>{s.name}</Label>
          </View>
          <View style={styles.row}>
            <Chip label="بدون شارة" active={!s.badge} onPress={() => set(s, null)} />
            {(Object.keys(storeBadgeNames) as StoreBadge[]).map((b) => (
              <Chip key={b} label={storeBadgeNames[b]} active={s.badge === b} onPress={() => set(s, b)} />
            ))}
          </View>
        </Card>
      ))}
      <LoadMore hasMore={hasMore} loading={loading && items.length > 0} onPress={loadMore} />
    </View>
  );
}

function Picks({ act }: { act: AdminAct }) {
  const { data: rows, reload } = useQuery(adminFetchPicks, [] as ListingCardData[]);
  const [link, setLink] = useState('');
  const id = link.match(UUID)?.[0]?.toLowerCase();
  return (
    <View style={{ gap: space(3) }}>
      <Label size={12} color={colors.muted}>المنتج الموصى به يظهر عليه «موصى به» في البطاقة وصفحة المنتج.</Label>
      <Field label="رابط المنتج" value={link} onChangeText={setLink} autoCapitalize="none" placeholder="الصق الرابط من زر المشاركة في التطبيق" />
      <Act label="إضافة إلى «موصى به»" tone="ok" onPress={id ? () => act(async () => { await adminSetListingPick(id, true); setLink(''); await reload(); }) : undefined} />
      {link.length > 0 && !id && <Label size={12} color={colors.danger}>لم أجد رقم المنتج في هذا الرابط.</Label>}
      {rows.length === 0 && <EmptyState text="لا توجد منتجات موصى بها" icon="thumbs-up-outline" />}
      {rows.map((l) => (
        <Card key={l.id} style={styles.row}>
          <Image source={l.image} style={styles.thumb} contentFit="cover" />
          <Pressable style={{ flex: 1, gap: 2 }} onPress={() => router.push(l.href as never)}>
            <Label size={14} weight="bold" numberOfLines={2}>{l.title}</Label>
            <Label size={12} color={colors.muted}>{`${l.storeName} • ${money(l.price)}`}</Label>
          </Pressable>
          <Act label="إزالة" tone="no" onPress={() => act(async () => { await adminSetListingPick(l.id, false); await reload(); })} />
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space(2) },
  stars: { flexDirection: 'row', gap: 2 },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  thumb: { width: 56, height: 56, borderRadius: radius.md },
});
