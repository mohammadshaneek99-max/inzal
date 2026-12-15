import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ConfirmDialog, Field, OrderCard, requireAuth } from '../../src/components/kit';
import { Button, Card, Label, Num, Screen, ScreenHeader, SectionTitle, money } from '../../src/components/ui';
import { fetchMyStoreRole, removeStoreMember, type StoreRole, acceptOrder, appealBan, declineOrder, emptySellerStats, fetchMyBan, fetchMyOrders, fetchMySellerStats, fetchSellerStats, type MyBan, type MySellerStats } from '../../src/data/api';
import { StoreCloseCard, StoreClosedCard } from '../../src/components/StoreCloseCard';
import { SellerStatsCard } from '../../src/components/SellerStatsCard';
import { useAuth } from '../../src/lib/auth';
import { errorText } from '../../src/lib/errors';
import { isLive } from '../../src/lib/supabase';
import { useQuery } from '../../src/lib/useQuery';
import { ar } from '../../src/i18n/ar';
import { colors, radius, space } from '../../src/theme';
import { useCurrency } from '../../src/lib/currency';
import { dirIcon } from '../../src/lib/rtl';
import { dateLocale } from '../../src/lib/lang';

/** A banned store sees why, and may appeal once before the appeal window closes. */
function BanCard({ ban, onDone }: { ban: MyBan; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const canAppeal = !ban.final && !ban.appealedAt && !!ban.appealUntil && new Date(ban.appealUntil) > new Date();
  const send = async () => {
    setBusy(true); setErr(null);
    try { await appealBan(note.trim()); onDone(); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Card style={{ gap: space(2), borderColor: colors.danger, backgroundColor: colors.dangerSoft, marginBottom: space(3) }}>
      <Label size={16} weight="heavy" color={colors.danger}>متجرك محظور</Label>
      <Label size={13} color={colors.textSoft}>{`السبب: ${ban.reason}`}</Label>
      {ban.final && <Label size={13} color={colors.textSoft}>القرار نهائي.</Label>}
      {ban.appealedAt && !ban.final && <Label size={13} color={colors.gold}>وصل اعتراضك، والإدارة تراجعه.</Label>}
      {canAppeal && (
        <>
          <Label size={12} color={colors.muted}>{`يمكنك الاعتراض حتى ${new Date(ban.appealUntil!).toLocaleString(dateLocale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`}</Label>
          <Field multiline placeholder="اشرح موقفك وأرفق ما لديك من أدلة" value={note} onChangeText={setNote} />
          {err && <Label size={12} color={colors.danger}>{err}</Label>}
          <Button label={busy ? '...' : 'إرسال الاعتراض'} icon="send" variant="outline" onPress={busy || note.trim().length < 10 ? undefined : send} />
        </>
      )}
    </Card>
  );
}

function SellerDashboard() {
  useCurrency();
  const { session, profile, refreshProfile } = useAuth();
  const uid = session?.user.id;
  const storeId = profile?.store_id;
  const { data: role } = useQuery(fetchMyStoreRole, 'owner' as StoreRole, [profile?.store_id]);
  const isOwner = role !== 'assistant';
  const [leaving, setLeaving] = useState(false);
  const { data: sellerStats, reload: reloadStats } = useQuery(() => fetchSellerStats(uid, storeId), emptySellerStats, [uid, storeId]);
  const { data: myOrders, reload } = useQuery(() => fetchMyOrders(uid, storeId), [] as Awaited<ReturnType<typeof fetchMyOrders>>, [uid, storeId]);
  const { data: ban, reload: reloadBan } = useQuery(() => fetchMyBan(storeId), null as MyBan | null, [storeId]);
  const { data: perf, reload: reloadPerf } = useQuery(fetchMySellerStats, null as MySellerStats | null, [storeId]);
  const [error, setError] = useState<string | null>(null);
  const [declining, setDeclining] = useState<{ id: string; number: string } | null>(null);
  const toAccept = myOrders.filter((o) => o.side === 'sell' && o.status === 'paid');
  const active = myOrders.filter((o) => o.side === 'sell' && o.status !== 'paid');
  const act = async (fn: () => Promise<void>) => {
    if (!isLive) return;
    setError(null);
    try { await fn(); await Promise.all([reload(), reloadStats()]); } catch (e) { setError(errorText(e)); }
  };

  useFocusEffect(useCallback(() => { reload(); reloadStats(); reloadPerf(); }, [reload, reloadStats, reloadPerf]));
  return (
    <Screen onRefresh={() => Promise.all([reload(), reloadStats(), reloadBan(), reloadPerf()])}>
      <ConfirmDialog visible={!!declining} danger title={`رفض الطلب ${declining?.number ?? ''}؟`} confirmLabel="ارفض"
        message="يعود المبلغ كاملاً إلى المشتري، والرفض المتكرر يؤثر في تقييم متجرك."
        onCancel={() => setDeclining(null)} onConfirm={() => { const d = declining!; setDeclining(null); act(() => declineOrder(d.id)); }} />
      <ScreenHeader title={ar.seller.title} />
      {ban && <BanCard ban={ban} onDone={reloadBan} />}
      {profile?.store_status === 'closed' && <StoreClosedCard />}

      {!isOwner && (
        <Card style={{ gap: space(2), borderColor: colors.gold }}>
          <Label size={15} weight="heavy">أنت مساعد في هذا المتجر</Label>
          <Label size={13} color={colors.textSoft}>ترد على الزبائن، وتقبل الطلبات وتسلّمها، وتعدّل وصف المنتجات وصورها. الأسعار والأرباح والسحب لصاحب المتجر</Label>
          <Pressable accessibilityRole="button" onPress={() => setLeaving(true)} hitSlop={8}>
            <Label size={13} weight="bold" color={colors.danger}>مغادرة المتجر</Label>
          </Pressable>
        </Card>
      )}
      <ConfirmDialog visible={leaving} danger title="مغادرة المتجر؟" message="تفقد الوصول إلى طلباته ومحادثاته ومنتجاته" confirmLabel="غادر"
        onCancel={() => setLeaving(false)}
        onConfirm={() => { setLeaving(false); act(async () => { await removeStoreMember(); await refreshProfile(); router.replace('/more'); }); }} />

      {isOwner && <View style={styles.cards}>
        <Card glow style={styles.money}>
          <Label size={12} color={colors.muted}>{ar.seller.available}</Label>
          <Num size={22} color={colors.gold}>{money(sellerStats.available)}</Num>
          <Pressable accessibilityRole="button" onPress={() => router.push('/withdraw')} style={styles.link}>
            <Label size={13} weight="bold" color={colors.primaryBright}>{ar.wallet.withdraw}</Label>
            <Ionicons name={dirIcon('chevron-back')} size={14} color={colors.primaryBright} />
          </Pressable>
        </Card>
        <Card style={styles.money}>
          <Label size={12} color={colors.muted}>{ar.seller.pending}</Label>
          <Num size={22}>{money(sellerStats.pending)}</Num>
          <Label size={11} color={colors.muted}>تُصرف بعد فترة الضمان</Label>
        </Card>
      </View>}

      <View style={styles.kpis}>
        <Card style={styles.kpi}><Num size={20}>{sellerStats.ordersToday}</Num><Label size={12} color={colors.muted} align="center">{ar.seller.today}</Label></Card>
        <Card style={styles.kpi}><Num size={20} color={colors.gold}>{sellerStats.rating ? sellerStats.rating.toFixed(1) : '—'}</Num><Label size={12} color={colors.muted} align="center">{ar.store.rating}</Label></Card>
        <Card style={styles.kpi}><Num size={20} color={colors.warn}>{toAccept.length}</Num><Label size={12} color={colors.muted} align="center">{ar.seller.toAccept}</Label></Card>
      </View>

      {perf && <SellerStatsCard s={perf} />}

      {isOwner && <Button label={ar.seller.add} icon="add-circle" variant="gold" style={{ marginTop: space(4) }} onPress={() => router.push('/seller/new')} />}
      <View style={{ flexDirection: 'row', gap: space(3), marginTop: space(3) }}>
        <Button label="منتجاتي" icon="cube-outline" variant="outline" style={{ flex: 1 }} onPress={() => router.push('/seller/listings')} />
        {isOwner && <Button label="توثيق المتجر" icon="shield-checkmark-outline" variant="outline" style={{ flex: 1 }} onPress={() => router.push('/seller/verify')} />}
      </View>
      {isOwner && <>
      <View style={{ flexDirection: 'row', gap: space(3), marginTop: space(3) }}>
        <Button label="إعلان في الرئيسية" icon="megaphone-outline" variant="outline" style={{ flex: 1 }} onPress={() => router.push('/seller/banner')} />
        <Button label="تيليجرام" icon="paper-plane-outline" variant="outline" style={{ flex: 1 }} onPress={() => router.push('/seller/telegram')} />
      </View>
      <Button label="مساعدو المتجر" icon="people-outline" variant="outline" style={{ marginTop: space(3) }} onPress={() => router.push('/seller/team')} />
      </>}

      {error && <Label size={14} color={colors.danger} align="center" style={{ marginTop: space(3) }}>{error}</Label>}
      <SectionTitle title={ar.seller.toAccept} />
      {toAccept.length === 0 && <Label size={13} color={colors.muted}>لا توجد طلبات جديدة حالياً.</Label>}
      <View style={{ gap: space(3) }}>
        {toAccept.map((o) => (
          <Card key={o.number} style={styles.accept}>
            <Image source={o.image} style={styles.img} contentFit="cover" />
            <View style={{ flex: 1, gap: 2 }}>
              <Label size={15} weight="heavy">{o.title}</Label>
              <Num size={12} color={colors.muted}>{o.number}</Num>
              <Num size={16} color={colors.gold}>{money(o.total)}</Num>
            </View>
            <View style={{ gap: space(2) }}>
              <Button size="sm" variant="success" label={ar.seller.accept} onPress={() => act(() => acceptOrder(o.id))} />
              <Button size="sm" variant="danger" label={ar.seller.decline} onPress={() => setDeclining({ id: o.id, number: o.number })} />
            </View>
          </Card>
        ))}
      </View>

      <SectionTitle title={ar.seller.orders} />
      <View style={{ gap: space(3) }}>{active.map((o) => <OrderCard key={o.number} o={o} />)}</View>
      {isOwner && (!isLive || profile?.store_status === 'active') && <StoreCloseCard storeId={storeId} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  online: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
  dot: { width: 10, height: 10, borderRadius: 5 },
  cards: { flexDirection: 'row', gap: space(3), marginTop: space(3) },
  money: { flex: 1, gap: space(1) },
  link: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: space(1) },
  kpis: { flexDirection: 'row', gap: space(2), marginTop: space(3) },
  kpi: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: space(3), paddingHorizontal: space(1) },
  accept: { flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3), borderColor: 'rgba(245,165,36,0.4)' },
  img: { width: 64, height: 64, borderRadius: radius.md },
  small: { height: 34, paddingHorizontal: space(4), borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
});

export default requireAuth(SellerDashboard, 'لوحة متجري');
