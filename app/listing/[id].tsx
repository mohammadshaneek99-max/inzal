import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Field } from '../../src/components/kit';
import { Button, Card, Label, Num, Rating, Screen, ScreenHeader, VerifiedBadge, money, type IconName } from '../../src/components/ui';
import { fetchListing, placeOrder, type ListingDetail } from '../../src/data/api';
import { rankNames } from '../../src/data/mock';
import { ar } from '../../src/i18n/ar';
import { useAuth } from '../../src/lib/auth';
import { errorText } from '../../src/lib/errors';
import { isLive } from '../../src/lib/supabase';
import { useQuery } from '../../src/lib/useQuery';
import { colors, radius, space } from '../../src/theme';

const needsPlayerId = ['by_player_id', 'gift_friendship', 'in_match', 'clan_transfer'];
const linkText: Record<string, string> = { changeable: 'قابل للتغيير', delayed: 'بعد فترة', locked: 'مقفول', none: 'غير مربوط' };
const short = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n.toLocaleString('en-US'));

function Spec({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  return (
    <Card style={styles.spec}>
      <View style={styles.specTop}>
        <Label size={12} color={colors.textSoft} numberOfLines={1} style={{ flex: 1 }}>{label}</Label>
        <Ionicons name={icon} size={20} color="#A78BFA" />
      </View>
      <Label size={20} weight="heavy">{value}</Label>
    </Card>
  );
}

export default function ListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const { data: l } = useQuery<ListingDetail | null>(() => fetchListing(id), null, [id]);
  const [playerUid, setPlayerUid] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const buy = async () => {
    if (!l) return;
    if (!isLive) { router.push('/order/INZ-482915'); return; }
    if (!session) { router.push('/login'); return; }
    setBusy(true); setError(null);
    try {
      const res = await placeOrder(l.id, { playerUid: playerUid.trim() || undefined, popularityOpen: l.categorySlug === 'popularity' });
      router.replace(`/order/${res.order_number}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (!l) return <Screen><ScreenHeader title="" /><Label color={colors.muted} align="center">...</Label></Screen>;
  const s = l.specs;

  return (
    <Screen
      footer={
        <View style={styles.footer}>
          {error && <Label size={13} color={colors.danger} align="center">{error}</Label>}
          <Button label={busy ? '...' : ar.listing.buy} icon="shield-checkmark" variant="gold" onPress={busy ? undefined : buy} />
          <View style={styles.safe}>
            <Ionicons name="shield-checkmark" size={14} color={colors.gold} />
            <Label size={13} color={colors.textSoft}>{ar.listing.safeNote}</Label>
          </View>
        </View>
      }>
      <ScreenHeader title={l.title} />

      <View style={styles.hero}>
        <Image source={l.image} style={StyleSheet.absoluteFill} contentFit="cover" />
        <LinearGradient colors={['transparent', 'rgba(13,9,32,0.9)']} style={styles.heroShade} />
        <Num size={30} color={colors.gold} style={styles.heroPrice}>{money(l.price)}</Num>
      </View>

      {s && (
        <View style={styles.specs}>
          {s.rank && <Spec icon="trophy" label="أعلى رتبة" value={rankNames[s.rank as keyof typeof rankNames] ?? s.rank} />}
          <Spec icon="bar-chart" label={ar.listing.level} value={String(s.level)} />
          <Spec icon="albums" label="مستوى الكولكشن" value={String(s.collection)} />
          <Spec icon="sparkles" label="بدلات X" value={String(s.xSuits)} />
          <Spec icon="flash" label={ar.listing.upgradedGuns} value={String(s.upgradedGuns)} />
          {s.popularity > 0 && <Spec icon="flame" label="الشعبية" value={short(s.popularity)} />}
          <Spec icon="mail" label="ربط البريد" value={linkText[s.linkEmail] ?? s.linkEmail} />
          <Spec icon="call" label="ربط الهاتف" value={linkText[s.linkPhone] ?? s.linkPhone} />
        </View>
      )}

      {l.description && <Card style={{ marginTop: space(3) }}><Label size={14} color={colors.textSoft}>{l.description}</Label></Card>}

      {needsPlayerId.includes(l.deliveryMethod) && (
        <View style={{ marginTop: space(4) }}>
          <Field label="الـ ID تبعك بببجي" icon="game-controller-outline" keyboardType="number-pad" value={playerUid} onChangeText={setPlayerUid} placeholder="5123456789" />
        </View>
      )}

      <Pressable accessibilityRole="button" accessibilityLabel={l.storeName} onPress={() => router.push(`/store/${l.storeId}`)}>
        <Card style={styles.store}>
          <Image source={require('../../assets/x/shop.png')} style={{ width: 50, height: 50 }} contentFit="contain" />
          <View style={{ flex: 1, gap: 4 }}>
            <View style={styles.row}>
              <Label size={16} weight="heavy">{l.storeName}</Label>
              {l.storeVerified && <VerifiedBadge />}
            </View>
            {l.storeRating ? <Rating value={Number(l.storeRating)} count={String(l.storeDeals)} /> : <Label size={12} color={colors.muted}>متجر جديد</Label>}
          </View>
          <Ionicons name="chevron-back" size={20} color={colors.muted} />
        </Card>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { height: 230, borderRadius: radius.xl, overflow: 'hidden', borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface },
  heroShade: { position: 'absolute', start: 0, end: 0, bottom: 0, height: 90 },
  heroPrice: { position: 'absolute', bottom: space(3), end: space(4) },
  specs: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: space(3) },
  spec: { width: '48.5%', gap: space(1), paddingVertical: space(3) },
  specTop: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  store: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginTop: space(3), paddingVertical: space(3) },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  footer: { paddingHorizontal: space(4), paddingTop: space(3), paddingBottom: space(4), gap: space(2), backgroundColor: colors.bg },
  safe: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
});
