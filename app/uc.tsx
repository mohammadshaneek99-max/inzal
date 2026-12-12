import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Chip, EmptyState, requireAuth } from '../src/components/kit';
import { Card, CountingMoney, Label, Num, Screen, ScreenHeader, Tap, money } from '../src/components/ui';
import { SkeletonRows } from '../src/components/Skeleton';
import { emptyWallet, fetchMyPlayerIdentity, fetchUcOffers, fetchBalance, type PlayerIdentity, type UcOffer } from '../src/data/api';
import { useAuth } from '../src/lib/auth';
import { useCurrency } from '../src/lib/currency';
import { useQuery } from '../src/lib/useQuery';
import { colors, radius, space } from '../src/theme';

const packs = [0, 60, 325, 660, 1800, 3850, 8100];

/**
 * «حوّل رصيدك لشدات»: the wallet balance buys a UC pack from a seller, cheapest per 100 UC first,
 * through the usual escrow, so the money only moves once the UC arrive on the player's own ID.
 */
function UcScreen() {
  useCurrency();
  const { session } = useAuth();
  const uid = session?.user.id;
  const [min, setMin] = useState(0);
  const { data: wallet } = useQuery(() => fetchBalance(uid), emptyWallet, [uid]);
  const { data: me } = useQuery(fetchMyPlayerIdentity, null as PlayerIdentity | null);
  const { data: offers, loading } = useQuery(() => fetchUcOffers(min), [] as UcOffer[], [min], { key: `uc:${min}` });

  return (
    <Screen>
      <ScreenHeader title="حوّل رصيدك إلى شدات" />
      <Card style={styles.balance}>
        <View style={{ gap: 2 }}>
          <Label size={12} color={colors.muted}>رصيدك</Label>
          <CountingMoney value={wallet.available} size={26} />
        </View>
        <View style={{ flex: 1 }} />
        {me && (
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <Label size={12} color={colors.muted}>تُشحن على</Label>
            <Num size={15}>{me.playerId}</Num>
          </View>
        )}
      </Card>
      <Label size={12} color={colors.textSoft} style={{ marginTop: space(2) }}>
        تُشحن الشدات على معرّفك (ID). مبلغك محجوز لدى إنزال إلى أن تصلك الشدات وتؤكد.
      </Label>
      {offers.length > 0 && wallet.available < Math.min(...offers.map((o) => o.price)) && (
        <Tap label="اشحن رصيدك" onPress={() => router.push({ pathname: '/topup', params: { returnTo: '/uc' } })} style={styles.topup}>
          <Ionicons name="add-circle-outline" size={18} color={colors.onPrimary} />
          <Label size={13} weight="heavy" color={colors.onPrimary}>رصيدك لا يكفي لأي عرض. اشحن رصيدك</Label>
        </Tap>
      )}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space(4), marginTop: space(4) }}
        contentContainerStyle={{ paddingHorizontal: space(4), gap: space(2) }}>
        {packs.map((p) => <Chip key={p} label={p === 0 ? 'كل الكميات' : `\u2066${p.toLocaleString('en-US')}+\u2069 شدة`} active={min === p} onPress={() => setMin(p)} />)}
      </ScrollView>

      <View style={{ gap: space(2), marginTop: space(4) }}>
        {offers.map((o, i) => (
          <Tap key={o.id} label={`${o.uc} شدة بـ ${money(o.price)}`} onPress={() => router.push(`/listing/${o.id}`)} scaleTo={0.98}>
            <Card style={[styles.offer, i === 0 && { borderColor: colors.primary }]}>
              <View style={styles.uc}>
                <Num size={17} color={colors.gold}>{o.uc.toLocaleString('en-US')}</Num>
                <Label size={10} color={colors.muted}>شدة</Label>
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Label size={14} weight="bold" numberOfLines={1}>{o.title}</Label>
                <Label size={12} color={colors.muted} numberOfLines={1}>{o.storeName}</Label>
                <View style={styles.row}>
                  {o.instant && <View style={styles.row}><Ionicons name="flash" size={12} color={colors.success} /><Label size={11} color={colors.success}>فوري</Label></View>}
                  <Label size={11} color={colors.muted}>{o.kind === 'uc_code' ? 'رمز شحن' : 'شحن على المعرّف'}</Label>
                </View>
                {i === 0 && <Label size={11} weight="bold" color={colors.primary}>الأرخص لكل 100 شدة</Label>}
              </View>
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <Num size={16}>{money(o.price)}</Num>
                <Label size={10} color={colors.muted}>{`${money(o.perHundred)} لكل 100`}</Label>
              </View>
            </Card>
          </Tap>
        ))}
      </View>
      {loading && offers.length === 0 && <SkeletonRows />}
      {!loading && offers.length === 0 && <EmptyState text={min ? 'لا توجد عروض شدات بهذه الكمية حالياً.' : 'لا توجد عروض شدات حالياً. تُضاف العروض من المتاجر باستمرار.'} icon="logo-usd"
        action={min ? 'كل الكميات' : undefined} onAction={min ? () => setMin(0) : undefined} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  balance: { flexDirection: 'row', alignItems: 'center', marginTop: space(2) },
  offer: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3), borderRadius: radius.xl },
  uc: { width: 62, height: 62, borderRadius: 31, backgroundColor: colors.goldSoft, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  topup: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space(2), marginTop: space(3), height: 44, borderRadius: radius.pill, backgroundColor: colors.gold },
});

export default requireAuth(UcScreen, 'حوّل رصيدك إلى شدات');
