import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import type { MySellerStats } from '../data/api';
import { colors, radius, space } from '../theme';
import { Card, Label, Num, money } from './ui';
import { daysAr } from '../lib/arabic';
import { isEn } from '../lib/lang';
import { translate } from '../lib/i18n';

const tierNames: Record<MySellerStats['tier'], string> = { new: 'جديد', verified: 'موثوق', elite: 'نخبة' };
const pct = (v: number | null) => (v == null ? '—' : `${Math.round(v * 100)}${isEn ? '%' : '٪'}`);
const minutes = (v: number | null) => {
  if (v == null) return '—';
  if (v < 60) return `${Math.max(1, Math.round(v))} ${isEn ? 'min' : 'د'}`;
  const h = v / 60;
  return h < 24 ? `${Math.round(h)} ${isEn ? 'h' : 'س'}` : translate(daysAr(Math.round(h / 24)));
};

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.stat}>
      <Num size={18} color={color}>{value}</Num>
      <Label size={11} color={colors.muted} align="center">{label}</Label>
    </View>
  );
}

/**
 * The seller's own performance (last 30 days and overall) and what the store's tier allows.
 * Completion rate counts finished orders only; response time is how fast orders get accepted.
 */
export function SellerStatsCard({ s }: { s: MySellerStats }) {
  const used = s.maxActiveListings > 0 ? Math.min(1, s.activeListings / s.maxActiveListings) : 0;
  const nearLimit = used >= 0.8;
  return (
    <Card style={{ gap: space(3), marginTop: space(3) }}>
      <View style={styles.head}>
        <Label size={15} weight="heavy">أداء متجرك</Label>
        <View style={styles.tier}>
          <Ionicons name="ribbon" size={14} color={colors.gold} />
          <Label size={12} weight="bold" color={colors.gold}>{`مستوى ${tierNames[s.tier] ?? s.tier}`}</Label>
        </View>
      </View>

      <View style={styles.grid}>
        <Stat label="مبيعات آخر 30 يوماً" value={String(s.sales30d)} />
        <Stat label="إيراد آخر 30 يوماً" value={money(s.revenue30d)} color={colors.gold} />
        <Stat label="نسبة الإكمال" value={pct(s.completionRate)} color={s.completionRate != null && s.completionRate < 0.8 ? colors.warn : colors.success} />
        <Stat label="سرعة قبول الطلب" value={minutes(s.acceptMinutes)} />
        <Stat label="سرعة الرد في المحادثة" value={minutes(s.chatMinutes)} />
        <Stat label="نسبة النزاعات" value={pct(s.disputeRate)} color={s.disputeRate != null && s.disputeRate > 0.1 ? colors.danger : undefined} />
      </View>

      <View style={{ gap: space(1) }}>
        <View style={styles.head}>
          <Label size={12} color={colors.textSoft}>المنتجات المعروضة</Label>
          <Num size={13} color={nearLimit ? colors.warn : colors.text}>{`${s.activeListings} / ${s.maxActiveListings}`}</Num>
        </View>
        <View style={styles.bar}><View style={[styles.fill, { width: `${used * 100}%`, backgroundColor: nearLimit ? colors.warn : colors.primary }]} /></View>
        <Label size={11} color={colors.muted}>{`أعلى سعر لمنتج في مستواك: ${money(s.maxListingPrice)}`}</Label>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space(2) },
  tier: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: space(2), paddingVertical: 4, borderRadius: radius.pill, backgroundColor: colors.goldSoft },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space(3) },
  stat: { width: '33.33%', alignItems: 'center', gap: 2, paddingHorizontal: 2 },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.surface, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
});
