import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ConfirmDialog, EmptyState, requireAuth } from '../../src/components/kit';
import { Button, Card, Label, Num, Pill, Screen, ScreenHeader, money } from '../../src/components/ui';
import { fetchMyListings, fetchMyStoreRole, setListingStatus, type MyListing, type StoreRole } from '../../src/data/api';
import { useAuth } from '../../src/lib/auth';
import { errorText } from '../../src/lib/errors';
import { useQuery } from '../../src/lib/useQuery';
import { colors, radius, space } from '../../src/theme';
import { useCurrency } from '../../src/lib/currency';
import { SkeletonRows } from '../../src/components/Skeleton';

const statusLabel: Record<string, { text: string; tone: 'success' | 'gold' | 'primary' }> = {
  active: { text: 'منشور', tone: 'success' }, paused: { text: 'موقوف مؤقتاً', tone: 'gold' },
  draft: { text: 'مسودة', tone: 'primary' }, sold: { text: 'مُباع', tone: 'primary' },
};

function MyListingsScreen() {
  useCurrency();
  const { profile } = useAuth();
  const { data: rows, reload, loading } = useQuery(() => fetchMyListings(profile?.store_id), [] as MyListing[], [profile?.store_id]);
  const { data: role } = useQuery(fetchMyStoreRole, 'owner' as StoreRole, [profile?.store_id]);
  const isOwner = role !== 'assistant';
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<MyListing | null>(null);
  useFocusEffect(useCallback(() => { reload(); }, [reload]));

  const act = async (fn: () => Promise<void>) => {
    setError(null);
    try { await fn(); await reload(); } catch (e) { setError(errorText(e)); }
  };

  return (
    <Screen>
      <ScreenHeader title="منتجاتي" />
      {isOwner
        ? <Button label="منتج جديد" icon="add-circle" variant="gold" onPress={() => router.push('/seller/new')} />
        : <Label size={13} color={colors.textSoft}>بصفتك مساعداً، تعدّل وصف المنتجات وصورها وتوقفها أو تنشرها. الإضافة والسعر والحذف لصاحب المتجر.</Label>}
      {error && <Label size={13} color={colors.danger} align="center" style={{ marginTop: space(3) }}>{error}</Label>}
      <View style={{ gap: space(3), marginTop: space(4) }}>
        {loading && rows.length === 0 && <SkeletonRows />}
        {!loading && rows.length === 0 && <EmptyState text="لم تنشر أي منتج بعد" icon="cube-outline" action={isOwner ? 'أضف منتجاً' : undefined} onAction={isOwner ? () => router.push('/seller/new') : undefined} />}
        {rows.map((l) => {
          const st = statusLabel[l.status] ?? { text: l.status, tone: 'primary' as const };
          return (
            <Card key={l.id} style={{ gap: space(3) }}>
              <Pressable accessibilityRole="button" onPress={() => router.push(`/listing/${l.id}`)} style={styles.row}>
                <Image source={l.image} style={styles.img} contentFit="cover" />
                <View style={{ flex: 1, gap: 4 }}>
                  <Label size={15} weight="heavy" numberOfLines={2}>{l.title}</Label>
                  <View style={styles.row}>
                    <Pill tone={st.tone}>{st.text}</Pill>
                    {l.stock != null && <Label size={12} color={colors.muted}>{`المخزون ${l.stock}`}</Label>}
                  </View>
                  <View style={styles.row}>
                    <Num size={16} color={colors.gold}>{money(l.price)}</Num>
                    <Ionicons name="eye-outline" size={13} color={colors.muted} />
                    <Num size={12} color={colors.muted}>{l.views}</Num>
                  </View>
                </View>
              </Pressable>
              {l.status !== 'sold' && (
                <View style={styles.row}>
                  <Button size="sm" variant="secondary" icon="create-outline" label="تعديل" onPress={() => router.push({ pathname: '/seller/new', params: { id: l.id } })} />
                  {isOwner && !l.isAccount && (
                    <Button size="sm" variant="secondary" icon="copy-outline" label="نسخ" onPress={() => router.push({ pathname: '/seller/new', params: { copy: l.id } })} />
                  )}
                  {l.status === 'active' && (
                    <Button size="sm" variant="secondary" icon="pause-circle-outline" label="إيقاف" onPress={() => act(() => setListingStatus(l.id, 'paused'))} />
                  )}
                  {(l.status === 'paused' || l.status === 'draft') && (
                    <Button size="sm" variant="success" icon="play-circle-outline" label="نشر" onPress={() => act(() => setListingStatus(l.id, 'active'))} />
                  )}
                  {isOwner && l.isAccount && (
                    <Button size="sm" variant="secondary" icon={l.ownershipVerified ? 'shield-checkmark' : 'shield-outline'} label={l.ownershipVerified ? 'ملكية موثّقة' : 'توثيق الملكية'} onPress={() => router.push(`/seller/ownership/${l.id}`)} />
                  )}
                  {isOwner && <Button size="sm" variant="danger" icon="trash-outline" label="حذف" onPress={() => setRemoving(l)} />}
                </View>
              )}
            </Card>
          );
        })}
      </View>
      <ConfirmDialog visible={!!removing} danger title="حذف المنتج؟" message={removing?.title}
        confirmLabel="احذف" onCancel={() => setRemoving(null)}
        onConfirm={() => { const l = removing; setRemoving(null); if (l) act(() => setListingStatus(l.id, 'removed')); }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  img: { width: 76, height: 76, borderRadius: radius.md },
  action: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, height: 36, borderRadius: radius.sm, backgroundColor: colors.surface },
});

export default requireAuth(MyListingsScreen, 'منتجاتي');
