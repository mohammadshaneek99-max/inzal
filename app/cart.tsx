import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { EmptyState, Field } from '../src/components/kit';
import { Button, Card, Label, Num, Screen, ScreenHeader, money, usd } from '../src/components/ui';
import { askPushOnce } from '../src/lib/push';
import { checkoutCart, emptyWallet, fetchCartListings, fetchSectionStatus, fetchBalance, mediaUrl, type CartListingState } from '../src/data/api';
import { useAuth } from '../src/lib/auth';
import { needsPlayerId, useCart, type CartLine } from '../src/lib/cart';
import { useCurrency } from '../src/lib/currency';
import { errorText } from '../src/lib/errors';
import { useIdempotencyKey } from '../src/lib/useIdempotencyKey';
import { useQuery } from '../src/lib/useQuery';
import { colors, radius, space } from '../src/theme';
import { isLive } from '../src/lib/supabase';
import { categoryKeyFor } from '../src/data/filters';

/** Lines grouped by store: each store gets its own escrow order per item. */
function groupByStore(lines: CartLine[]) {
  const groups = new Map<string, { storeName: string; lines: CartLine[] }>();
  for (const l of lines) {
    const g = groups.get(l.storeId) ?? { storeName: l.storeName, lines: [] };
    g.lines.push(l);
    groups.set(l.storeId, g);
  }
  return [...groups.entries()].map(([storeId, g]) => ({ storeId, ...g }));
}

export default function CartScreen() {
  const { code } = useCurrency();
  const { session } = useAuth();
  const uid = session?.user.id;
  const cart = useCart();
  const ids = cart.lines.map((l) => l.listingId);
  const { data: state, reload: reloadState, loading: stateLoading, error: stateError } = useQuery<Record<string, CartListingState>>(
    () => fetchCartListings(ids, uid), {}, [ids.join(','), uid]);
  const { data: wallet, reload: reloadWallet } = useQuery(() => fetchBalance(uid), emptyWallet, [uid]);
  const { data: sections, reload: reloadSections } = useQuery(fetchSectionStatus, {}, [], { key: 'home:sections', disk: true });
  const [needKyc, setNeedKyc] = useState(false);
  const [playerUid, setPlayerUid] = useState('');
  // A different ID per item when buying for someone else; empty means «same as above».
  const [lineIds, setLineIds] = useState<Record<string, string>>({});
  const [popOpen, setPopOpen] = useState(false);
  const idFor = (listingId: string) => (lineIds[listingId]?.trim() || playerUid.trim());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key, renewKey] = useIdempotencyKey();

  useFocusEffect(useCallback(() => { reloadState(); reloadSections(); if (uid) reloadWallet(); }, [uid, reloadState, reloadSections, reloadWallet]));

  // Server prices win over what was saved when the item was added.
  // Until the server answers, nothing can be paid: the price shown must be the price checked.
  // After it answers, a product it no longer returns was deleted, so it counts as unavailable.
  const checked = !isLive || (!stateLoading && !stateError);
  const priced = cart.lines.map((l) => {
    const s = state[l.listingId];
    const sk = categoryKeyFor(l.categorySlug) ?? l.categorySlug;
    const closed = !!sk && sections[sk]?.open === false;
    const gone = isLive && checked && !s;
    return {
      line: l, price: s?.price ?? l.price, own: !!s?.ownStore, known: !!s || gone, closed,
      available: (s ? s.available && !s.ownStore : !gone) && !closed,
    };
  });
  const payable = priced.filter((p) => p.available);
  const unavailable = priced.filter((p) => p.known && !p.available);
  const total = Math.round(payable.reduce((sum, p) => sum + p.price, 0) * 100) / 100;
  const shortBy = Math.max(0, Math.round((total - wallet.available) * 100) / 100);
  const needsId = payable.some((p) => needsPlayerId(p.line.deliveryMethod));
  const idLines = payable.filter((p) => needsPlayerId(p.line.deliveryMethod));
  const idOk = idLines.every((p) => /^[0-9]{5,15}$/.test(idFor(p.line.listingId)));
  const hasPopularity = payable.some((p) => p.line.categorySlug === 'popularity');
  const groups = useMemo(() => groupByStore(cart.lines), [cart.lines]);

  const pay = async () => {
    if (!session) { router.push({ pathname: '/login', params: { returnTo: '/cart' } }); return; }
    if (!payable.length) return;
    if (!idOk) { setError('أدخل معرّفك (ID) في ببجي (أرقام فقط، من 5 إلى 15 رقماً).'); return; }
    if (hasPopularity && !popOpen) { setError('أكّد أن الشعبية مفتوحة لديك قبل الدفع.'); return; }
    if (shortBy > 0 || !checked) return;
    setBusy(true); setError(null); setNeedKyc(false);
    try {
      const orders = await checkoutCart(payable.map((p) => ({
        listingId: p.line.listingId,
        playerUid: needsPlayerId(p.line.deliveryMethod) ? idFor(p.line.listingId) : undefined,
        popularityOpen: p.line.categorySlug === 'popularity' && popOpen,
        expectedPrice: p.known ? p.price : undefined,
      })), key);
      renewKey();
      askPushOnce();
      cart.removeMany(payable.map((p) => p.line.listingId));
      router.replace(orders.length === 1 ? `/order/${orders[0].number}` : '/(tabs)/orders');
    } catch (e) {
      setError(errorText(e));
      setNeedKyc((e as { hint?: string })?.hint === 'kyc_required_buy');
      reloadState(); reloadWallet(); reloadSections();
    } finally {
      setBusy(false);
    }
  };

  if (!cart.lines.length) {
    return (
      <Screen>
        <ScreenHeader title="السلة" />
        <EmptyState text="سلتك فارغة. أضف منتجات من أي متجر وادفعها مرة واحدة." icon="cart-outline" action="تصفّح الأقسام" onAction={() => router.replace('/')} />
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <View style={styles.footer}>
          <View style={styles.totalRow}>
            <Label size={15} weight="bold">{payable.length === 1 ? 'الإجمالي (منتج واحد)' : payable.length === 2 ? 'الإجمالي (منتجان)' : `الإجمالي (${payable.length} ${payable.length <= 10 ? 'منتجات' : 'منتجاً'})`}</Label>
            <Num size={22} color={colors.gold}>{money(total)}</Num>
          </View>
          {code !== 'USD' && <Label size={12} color={colors.muted}>{`يُخصم بالدولار: ${usd(total)}`}</Label>}
          {session && shortBy > 0 && (
            <Card style={styles.short}>
              <Ionicons name="wallet-outline" size={22} color={colors.warn} />
              <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>{`رصيدك ${money(wallet.available)}، وناقصك ${money(shortBy)}.`}</Label>
              <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/topup', params: { returnTo: '/cart', need: shortBy.toFixed(2) } })} style={styles.topup}>
                <Label size={13} weight="heavy" color={colors.onPrimary}>اشحن</Label>
              </Pressable>
            </Card>
          )}
          {error && <Label size={13} color={colors.danger} align="center">{error}</Label>}
          {needKyc && <Button label="وثّق هويتك الآن" icon="id-card-outline" variant="outline" onPress={() => router.push('/verify')} />}
          <Button label={busy || (session && !checked) ? '...' : session ? `ادفع مرة واحدة عبر الوسيط • ${money(total)}` : 'سجّل الدخول للدفع'}
            icon="shield-checkmark" variant="gold"
            onPress={busy || (session && (shortBy > 0 || !payable.length || !checked)) ? undefined : pay} />
          <Label size={12} color={colors.textSoft} align="center">يصبح كل منتج طلباً مستقلاً لدى الوسيط، له فحصه ونزاعه الخاص.</Label>
        </View>
      }>
      <ScreenHeader title={`السلة (${cart.count})`} />

      {groups.map((g) => (
        <View key={g.storeId} style={{ gap: space(2), marginBottom: space(4) }}>
          <View style={styles.storeRow}>
            <Ionicons name="storefront-outline" size={18} color={colors.icon} />
            <Label size={15} weight="heavy" style={{ flex: 1 }} numberOfLines={1}>{g.storeName}</Label>
          </View>
          {g.lines.map((l) => {
            const p = priced.find((x) => x.line.listingId === l.listingId)!;
            const changed = p.known && Math.abs(p.price - l.price) >= 0.01;
            return (
              <Card key={l.listingId} style={[styles.line, !p.available && { opacity: 0.55 }]}>
                <Pressable accessibilityRole="link" accessibilityLabel={l.title} onPress={() => router.push(`/listing/${l.listingId}`)}>
                  <Image source={l.coverUri ? { uri: l.coverUri } : (mediaUrl(null, l.categorySlug) as never)} style={styles.thumb} contentFit="cover" />
                </Pressable>
                <View style={{ flex: 1, gap: 4 }}>
                  <Label size={14} weight="bold" numberOfLines={2}>{l.title}</Label>
                  <Num size={16} color={colors.gold}>{money(p.price)}</Num>
                  {changed && <Label size={11} color={colors.warn}>{`تغيّر السعر من ${money(l.price)}`}</Label>}
                  {!p.available && <Label size={12} color={colors.danger}>{p.own ? 'هذا منتج من متجرك' : p.closed ? 'هذا القسم متوقف حالياً' : 'المنتج مُباع أو لم يعد متاحاً'}</Label>}
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={`إزالة ${l.title} من السلة`} hitSlop={10} onPress={() => cart.remove(l.listingId)}>
                  <Ionicons name="trash-outline" size={20} color={colors.danger} />
                </Pressable>
              </Card>
            );
          })}
        </View>
      ))}

      {unavailable.length > 0 && (
        <Button label={`إزالة المنتجات غير المتاحة (${unavailable.length})`} icon="trash-outline" variant="outline"
          onPress={() => cart.removeMany(unavailable.map((u) => u.line.listingId))} />
      )}

      {needsId && (
        <View style={{ marginTop: space(4), gap: space(2) }}>
          <Field label="معرّفك (ID) في ببجي" icon="person-outline" keyboardType="number-pad" value={playerUid} onChangeText={setPlayerUid}
            placeholder="5123456789" maxLength={15} />
          <Label size={12} color={colors.muted}>يصل إلى التجار الذين تُشحن منتجاتهم على المعرّف (شدات، شعبية، خدمات).</Label>
          {idLines.length > 1 && idLines.map((p) => (
            <Field key={p.line.listingId} label={`معرّف مختلف لـ «${p.line.title}» (اختياري)`} keyboardType="number-pad" maxLength={15}
              value={lineIds[p.line.listingId] ?? ''} onChangeText={(v) => setLineIds((x) => ({ ...x, [p.line.listingId]: v }))}
              placeholder="فارغ = المعرّف نفسه أعلاه" />
          ))}
        </View>
      )}
      {hasPopularity && (
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: popOpen }} onPress={() => setPopOpen((v) => !v)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), marginTop: space(3) }}>
          <Ionicons name={popOpen ? 'checkbox' : 'square-outline'} size={22} color={popOpen ? colors.success : colors.warn} />
          <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>الشعبية مفتوحة لديّ (من الإعدادات ← الخصوصية) ليتمكن التاجر من إرسالها.</Label>
        </Pressable>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { paddingHorizontal: space(4), paddingTop: space(3), paddingBottom: space(4), gap: space(2), backgroundColor: colors.bg, borderTopWidth: 1, borderTopColor: colors.line },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space(3) },
  short: { flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3) },
  topup: { backgroundColor: colors.gold, borderRadius: radius.pill, paddingHorizontal: space(4), paddingVertical: space(2) },
  storeRow: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  line: { flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3) },
  thumb: { width: 64, height: 64, borderRadius: radius.md },
});
