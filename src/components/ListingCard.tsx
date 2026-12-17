import { STORE_EDITION } from '../lib/edition';
import { storeBadgeNames, type StoreBadge } from '../data/api';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View, type DimensionValue } from 'react-native';
import type { ListingCardData } from '../data/api';
import { useCurrency } from '../lib/currency';
import { formatCountdown, useCountdown } from '../lib/useCountdown';
import { colors, radius, space } from '../theme';
import { AccountBadges } from './Badges';
import { Card, Label, Num, Tap, VerifiedBadge, money } from './ui';

/** Live "ينتهي خلال" countdown. Renders nothing once the time is up or with no end time. */
export function Countdown({ endsAt, compact }: { endsAt: string | null; compact?: boolean }) {
  const left = useCountdown(endsAt);
  if (STORE_EDITION || !endsAt || left <= 0) return null;
  return (
    <View style={[styles.timer, compact && styles.timerCompact]} accessibilityLabel={`ينتهي العرض خلال ${formatCountdown(left)}`}>
      <Ionicons name="time-outline" size={compact ? 12 : 14} color={colors.warn} />
      <Num size={compact ? 11 : 13} color={colors.warn}>{formatCountdown(left)}</Num>
    </View>
  );
}

export function DeliveryTag({ instant }: { instant: boolean }) {
  if (STORE_EDITION) return null;
  const c = instant ? colors.success : colors.icon;
  return (
    <View style={[styles.tag, { backgroundColor: instant ? colors.successSoft : colors.primarySoft }]}>
      <Ionicons name={instant ? 'flash' : 'hand-left-outline'} size={11} color={c} />
      <Label size={11} weight="bold" color={c}>{instant ? 'تسليم فوري' : 'تسليم يدوي'}</Label>
    </View>
  );
}

/** «موثق بالهوية»: the store passed the Jordanian ID check with video. */
export function IdVerifiedTag() {
  return (
    <View style={[styles.tag, { backgroundColor: colors.successSoft }]} accessibilityLabel="موثق بالهوية">
      <Ionicons name="finger-print" size={11} color={colors.success} />
      <Label size={11} weight="bold" color={colors.success}>موثق بالهوية</Label>
    </View>
  );
}

/** «ملكية موثّقة»: an admin checked the seller's in-game proof that they own this account. */
/** «موصى به»: a product the admin picked. */
export function PickTag() {
  return (
    <View style={[styles.tag, { backgroundColor: colors.primarySoft }]} accessibilityLabel="موصى به">
      <Ionicons name="thumbs-up" size={11} color={colors.primary} />
      <Label size={11} weight="bold" color={colors.primary}>موصى به</Label>
    </View>
  );
}

/** How many units are left on a counted listing («آخر قطعة» when one). */
export function StockTag({ left }: { left: number | null | undefined }) {
  if (left == null || left <= 0) return null;
  const last = left === 1;
  const c = last ? colors.warn : colors.textSoft;
  return (
    <View style={[styles.tag, { backgroundColor: last ? colors.warn + '22' : colors.surfaceHigh }]} accessibilityLabel={last ? 'آخر قطعة' : `متوفر ${left}`}>
      <Ionicons name={last ? 'alert-circle' : 'cube-outline'} size={11} color={c} />
      <Label size={11} weight="bold" color={c}>{last ? 'آخر قطعة' : left <= 5 ? `متبقٍّ ${left}` : `متوفر ${left}`}</Label>
    </View>
  );
}

/** The badge the admin gave a store («متجر مميز»، «متجر رسمي»…). */
export function StoreBadgeTag({ badge }: { badge: StoreBadge | null | undefined }) {
  if (!badge) return null;
  return (
    <View style={[styles.tag, { backgroundColor: colors.primarySoft }]} accessibilityLabel={storeBadgeNames[badge]}>
      <Ionicons name={badge === 'official' ? 'ribbon' : badge === 'top_seller' ? 'trending-up' : 'star'} size={11} color={colors.primary} />
      <Label size={11} weight="bold" color={colors.primary}>{storeBadgeNames[badge]}</Label>
    </View>
  );
}

export function OwnershipTag() {
  return (
    <View style={[styles.tag, { backgroundColor: colors.goldSoft }]} accessibilityLabel="ملكية موثّقة">
      <Ionicons name="shield-checkmark" size={11} color={colors.gold} />
      <Label size={11} weight="bold" color={colors.gold}>ملكية موثّقة</Label>
    </View>
  );
}

/** «دعم فوري» tag for popularity planes, where the seller's support answers right away. */
export function InstantSupportTag() {
  return (
    <View style={[styles.tag, { backgroundColor: colors.goldSoft }]} accessibilityLabel="دعم فوري">
      <Ionicons name="flash" size={11} color={colors.gold} />
      <Label size={11} weight="bold" color={colors.gold}>دعم فوري</Label>
    </View>
  );
}

/**
 * Product card used for offers and listing grids. The title always gets two full lines, so
 * cards in a row stay the same height and nothing is cut mid-word on one line.
 */
export function ListingCard({ item, width = 172, subtitle, extra }: { item: ListingCardData; width?: DimensionValue; subtitle?: string; extra?: ReactNode }) {
  // Subscribed so the price re-formats as soon as the display currency changes.
  useCurrency();
  return (
    <Tap style={{ width }} scaleTo={0.96}
      label={`${item.title}${STORE_EDITION ? '' : `، ${money(item.price)}`}، ${item.storeName}${!STORE_EDITION && item.instant ? '، تسليم فوري' : ''}`}
      onPress={() => router.push(item.href as never)}>
        <Card style={styles.card}>
          <View>
            {/* Cards share one iPad-shaped 4:3 frame so the grid lines up; any photo shape shows whole (contain), never cropped. */}
            <View style={styles.image}>
              <Image source={item.image} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={18} accessibilityIgnoresInvertColors />
              <View style={[StyleSheet.absoluteFill, styles.imageDim]} />
              <Image source={item.image} style={StyleSheet.absoluteFill} contentFit="contain" transition={200} accessibilityIgnoresInvertColors />
            </View>
            <View style={styles.overlay}><Countdown endsAt={item.endsAt} compact /></View>
          </View>
          <View style={styles.body}>
            <Label size={14} weight="heavy" numberOfLines={2} style={styles.title}>{item.title}</Label>
            {subtitle ? <Label size={12} color={colors.muted} numberOfLines={1}>{subtitle}</Label> : null}
            {extra ?? (item.account ? <AccountBadges a={item.account} /> : null)}
            <View style={styles.row}>
              <Label size={12} color={colors.textSoft} numberOfLines={1} style={{ flexShrink: 1 }}>{item.storeName}</Label>
              {item.storeVerified && <VerifiedBadge size={13} />}
            </View>
            {item.pick && <PickTag />}
            {item.ownershipVerified && <OwnershipTag />}
            {item.storeIdVerified && <IdVerifiedTag />}
            <View style={styles.row}>
              {item.rating > 0 ? (
                <View style={styles.row}>
                  <Ionicons name="star" size={12} color={colors.gold} />
                  <Num size={12} color={colors.textSoft}>{item.rating.toFixed(1)}</Num>
                  <Num size={11} color={colors.muted}>{`(${item.reviews})`}</Num>
                </View>
              ) : <Label size={11} color={colors.muted}>لا تقييمات بعد</Label>}
            </View>
            <View style={styles.tags}>
              <DeliveryTag instant={item.instant} />
              <StockTag left={item.stockLeft} />
            </View>
            {!STORE_EDITION && <Num size={16} color={colors.gold}>{money(item.price)}</Num>}
          </View>
        </Card>
    </Tap>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
  image: { width: '100%', aspectRatio: 4 / 3, backgroundColor: colors.surface, overflow: 'hidden' },
  imageDim: { backgroundColor: colors.scrim },
  overlay: { position: 'absolute', top: space(2), start: space(2) },
  body: { padding: space(3), gap: 6 },
  // Two lines of 14pt text (line height 20) so every card keeps the same height.
  title: { minHeight: 40 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill },
  timer: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4,
    borderRadius: radius.pill, backgroundColor: 'rgba(14,15,17,0.82)', borderWidth: 1, borderColor: colors.warn + '55',
  },
  timerCompact: { paddingHorizontal: 8, paddingVertical: 2 },
});
