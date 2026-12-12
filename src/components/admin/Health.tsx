import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import { fetchAdminHealth, type AdminHealth } from '../../data/api';
import { useQuery } from '../../lib/useQuery';
import { colors, space } from '../../theme';
import { Card, Label } from '../ui';

const jobNames: Record<string, string> = {
  'inzal-order-timers': 'مهل الطلبات', 'inzal-order-last-call': 'التنبيه الأخير قبل الاكتمال',
  'inzal-usdt-verify': 'فحص تحويلات USDT', 'inzal-apple-sync': 'فحص الأجهزة',
};
const mb = (bytes: number) => `${(bytes / 1048576).toFixed(0)} م.ب`;

function Line({ ok, title, sub }: { ok: boolean; title: string; sub: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: space(2), alignItems: 'flex-start' }}>
      <Ionicons name={ok ? 'checkmark-circle' : 'alert-circle'} size={18} color={ok ? colors.success : colors.danger} />
      <View style={{ flex: 1, gap: 2 }}>
        <Label size={13} weight="bold">{title}</Label>
        <Label size={12} color={ok ? colors.muted : colors.danger}>{sub}</Label>
      </View>
    </View>
  );
}

/** What would otherwise fail silently: stopped timers, books that do not balance, a full free plan. */
export function Health() {
  const { data: h } = useQuery(fetchAdminHealth, null as AdminHealth | null);
  if (!h) return null;
  const stale = h.jobs.filter((j) => j.everyMinute && (j.minutesSinceOk === null || j.minutesSinceOk > 5));
  const failed = h.jobs.filter((j) => j.lastStatus === 'failed');
  const storagePct = Math.round((h.storageBytes / h.storageLimit) * 100);
  const dbPct = Math.round((h.databaseBytes / h.databaseLimit) * 100);
  const allGood = stale.length === 0 && failed.length === 0 && h.difference === 0 && h.timerErrors === 0 && storagePct < 80 && dbPct < 80;
  return (
    <Card style={{ gap: space(3), borderColor: (allGood ? colors.success : colors.danger) + '55' }}>
      <Label size={15} weight="heavy">صحة النظام</Label>
      <Line ok={stale.length === 0 && failed.length === 0}
        title="المهام التلقائية"
        sub={stale.length || failed.length
          ? `متوقفة أو فاشلة: ${[...stale, ...failed].map((j) => jobNames[j.name] ?? j.name).join('، ')}. المهل لا تعمل إلى أن تعود.`
          : 'تعمل: مهل الطلبات، فحص USDT، التنبيهات.'} />
      <Line ok={h.timerErrors === 0} title="أخطاء المؤقتات خلال 24 ساعة" sub={h.timerErrors === 0 ? 'لا يوجد.' : `${h.timerErrors} خطأ. راجع «سجل الإدارة».`} />
      <Line ok={h.difference === 0} title="مطابقة الدفاتر"
        sub={h.difference === 0
          ? `متطابقة. أرصدة المستخدمين \u2066$${h.wallets.toFixed(2)}\u2069، وهذا ما يجب أن يكون لديك فعلاً في كليك و USDT.`
          : `فرق \u2066$${h.difference.toFixed(2)}\u2069 بين أرصدة المستخدمين والقيود. أوقف السحب وراجع فوراً.`} />
      {h.debts > 0 && <Line ok={false} title="ديون على البائعين" sub={`$${h.debts.toFixed(2)} دفعتها المنصة عن بائعين بعد قرارات نزاع، وتُخصم من أرباحهم القادمة.`} />}
      <Line ok={storagePct < 80} title="مساحة الملفات (الخطة المجانية)" sub={`${mb(h.storageBytes)} من ${mb(h.storageLimit)} (${storagePct}%)`} />
      <Line ok={dbPct < 80} title="قاعدة البيانات (الخطة المجانية)" sub={`${mb(h.databaseBytes)} من ${mb(h.databaseLimit)} (${dbPct}%)`} />
    </Card>
  );
}
