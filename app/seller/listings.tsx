import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ConfirmDialog, EmptyState, requireAuth } from '../../src/components/kit';
import { Button, Card, Label, Num, Pill, Screen, ScreenHeader, money } from '../../src/components/ui';
import { fetchMyListings, setListingStatus, type MyListing } from '../../src/data/api';
import { useAuth } from '../../src/lib/auth';
import { errorText } from '../../src/lib/errors';
import { useQuery } from '../../src/lib/useQuery';
import { colors, radius, space } from '../../src/theme';
import { useCurrency } from '../../src/lib/currency';
import { SkeletonRows } from '../../src/components/Skeleton';

const statusLabel: Record<string, { text: string; tone: 'success' | 'gold' | 'primary' }> = {
  active: { text: 'منشور', tone: 'success' }, paused: { text: 'موقوف مؤقتاً', tone: 'gold' },
  draft: { text: 'مسودة', tone: 'primary' }, sold: { text: 'انباع', tone: 'primary' },
};

function MyListingsScreen() {
  useCurrency();
  const { profile } = useAuth();
  const { data: rows, reload, loading } = useQuery(() => fetchMyListings(profile?.store_id), [] as MyListing[], [profile?.store_id]);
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
      <Button label="منتج جديد" icon="add-circle" variant="gold" onPress={() => router.push('/seller/new')} />
      {error && <Label size={13} color={colors.danger} align="center" style={{ marginTop: space(3) }}>{error}</Label>}
      <View style={{ gap: space(3), marginTop: space(4) }}>
        {loading && rows.length === 0 && <SkeletonRows />}
        {!loading && rows.length === 0 && <EmptyState text="ما نشرت ولا منتج لسا" icon="cube-outline" />}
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
                  <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/seller/new', params: { id: l.id } })} style={styles.action}>
                    <Ionicons name="create-outline" size={16} color={colors.icon} /><Label size={13} weight="bold" color={colors.icon}>تعديل</Label>
                  </Pressable>
                  {!l.isAccount && (
                    <Pressable accessibilityRole="button" accessibilityLabel="انسخ كمنتج جديد" onPress={() => router.push({ pathname: '/seller/new', params: { copy: l.id } })} style={styles.action}>
                      <Ionicons name="copy-outline" size={16} color={colors.icon} /><Label size={13} weight="bold" color={colors.icon}>نسخ</Label>
                    </Pressable>
                  )}
                  {l.status === 'active' && (
                    <Pressable accessibilityRole="button" onPress={() => act(() => setListingStatus(l.id, 'paused'))} style={styles.action}>
                      <Ionicons name="pause-circle-outline" size={16} color={colors.gold} /><Label size={13} weight="bold" color={colors.gold}>إيقاف</Label>
                    </Pressable>
                  )}
                  {(l.status === 'paused' || l.status === 'draft') && (
                    <Pressable accessibilityRole="button" onPress={() => act(() => setListingStatus(l.id, 'active'))} style={styles.action}>
                      <Ionicons name="play-circle-outline" size={16} color={colors.success} /><Label size={13} weight="bold" color={colors.success}>نشر</Label>
                    </Pressable>
                  )}
                  {l.isAccount && (
                    <Pressable accessibilityRole="button" onPress={() => router.push(`/seller/ownership/${l.id}`)} style={styles.action}>
                      <Ionicons name={l.ownershipVerified ? 'shield-checkmark' : 'shield-outline'} size={16} color={colors.gold} />
                      <Label size={13} weight="bold" color={colors.gold}>{l.ownershipVerified ? 'ملكية موثّقة' : 'وثّق الملكية'}</Label>
                    </Pressable>
                  )}
                  <Pressable accessibilityRole="button" onPress={() => setRemoving(l)} style={styles.action}>
                    <Ionicons name="trash-outline" size={16} color={colors.danger} /><Label size={13} weight="bold" color={colors.danger}>حذف</Label>
                  </Pressable>
                </View>
              )}
            </Card>
          );
        })}
      </View>
      <ConfirmDialog visible={!!removing} danger title="تحذف المنتج؟" message={removing?.title}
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
