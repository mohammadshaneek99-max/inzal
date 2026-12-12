import { useState } from 'react';
import { View } from 'react-native';
import { adminSetSetting, adminSetSwitch, fetchAdminSettings, fetchPlatformStatus, openPlatform, type AdminSetting, type SwitchKey } from '../../data/api';
import { useQuery } from '../../lib/useQuery';
import { colors, space } from '../../theme';
import { ConfirmDialog, Field } from '../kit';
import { Button, Card, Label } from '../ui';

const rows: { key: SwitchKey; name: string; on: string; off: string; effect: string }[] = [
  { key: 'purchases', name: 'الشراء', on: 'إيقاف الشراء', off: 'تشغيل الشراء', effect: 'لا يُنشأ أي طلب جديد من أي شاشة. الطلبات الجارية تكمل كالمعتاد.' },
  { key: 'topups', name: 'الشحن', on: 'إيقاف الشحن', off: 'تشغيل الشحن', effect: 'لا يُنشأ أي طلب شحن جديد. التحويلات التي وصلت فعلاً تُعتمد.' },
  { key: 'withdrawals', name: 'السحب', on: 'إيقاف السحب', off: 'تشغيل السحب', effect: 'لا يُنشأ أي طلب سحب جديد. الأرصدة تبقى محفوظة لأصحابها.' },
  { key: 'away', name: 'وضع الغياب', on: 'تفعيل وضع الغياب', off: 'إنهاء وضع الغياب', effect: 'يظهر للمستخدمين تنبيه بأن مراجعة الشحن والسحب والنزاعات ستتأخر. لا يوقف شيئاً بنفسه.' },
];

/** Emergency switches. The server enforces each one on every path, not only on the screens. */
export function Switches({ act }: { act: (fn: () => Promise<void>) => Promise<void> }) {
  const { data: status, reload } = useQuery(fetchPlatformStatus, openPlatform);
  const [asking, setAsking] = useState<SwitchKey | null>(null);
  const [note, setNote] = useState('');
  const row = rows.find((r) => r.key === asking);
  const paused = asking ? status[asking].paused : false;
  return (
    <Card style={{ gap: space(3), borderColor: colors.danger + '55' }}>
      <Label size={15} weight="heavy">مفاتيح الطوارئ</Label>
      <Label size={12} color={colors.textSoft}>كل مفتاح يسري فوراً على التطبيق كله، ومن أي طريق.</Label>
      {rows.map((r) => {
        const s = status[r.key];
        return (
          <View key={r.key} style={{ gap: space(2) }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
              <Label size={14} weight="bold" style={{ flex: 1 }}>{r.name}</Label>
              <Label size={12} weight="heavy" color={s.paused ? colors.danger : colors.success}>
                {r.key === 'away' ? (s.paused ? 'مفعّل' : 'غير مفعّل') : (s.paused ? 'متوقف' : 'يعمل')}
              </Label>
            </View>
            {s.paused && !!s.note && <Label size={12} color={colors.muted}>{s.note}</Label>}
            <Button size="sm" variant={s.paused ? 'secondary' : 'danger'} label={s.paused ? r.off : r.on}
              onPress={() => { setNote(s.note ?? ''); setAsking(r.key); }} />
          </View>
        );
      })}
      <ConfirmDialog visible={!!asking} danger={!paused} title={row ? (paused ? `${row.off}؟` : `${row.on}؟`) : ''}
        message={row?.effect} confirmLabel={paused ? 'شغّل' : 'أوقف'}
        onCancel={() => setAsking(null)}
        onConfirm={() => { const k = asking; setAsking(null); if (k) act(async () => { await adminSetSwitch(k, !paused, paused ? null : note.trim() || null); await reload(); }); }}>
        {!paused && <Field label="ملاحظة تظهر للمستخدمين (اختياري)" value={note} onChangeText={setNote} placeholder="مثلاً: صيانة حتى الساعة 6 مساءً" />}
      </ConfirmDialog>
    </Card>
  );
}

const settingRows: Record<string, { name: string; unit: string; hint: string }> = {
  withdraw_daily_limit: { name: 'الحد اليومي للسحب لكل مستخدم', unit: '$', hint: 'صفر = بلا حد. أو من 20 إلى 1,000,000 دولار خلال 24 ساعة.' },
  large_order_threshold: { name: 'حد «الطلب الكبير» الذي يُراجَع', unit: '$', hint: 'صفر = لا مراجعة. أو من 100 إلى 1,000,000 دولار.' },
  buyer_fee_under_100: { name: 'رسم سحب المشتري: أقل من 100$', unit: '%', hint: 'من 0 إلى 10. لمن ليس لديه متجر.' },
  buyer_fee_under_500: { name: 'رسم سحب المشتري: من 100$ إلى أقل من 500$', unit: '%', hint: 'من 0 إلى 10.' },
  buyer_fee_500_up: { name: 'رسم سحب المشتري: 500$ فأكثر', unit: '%', hint: 'من 0 إلى 10.' },
  web_selling_open: { name: 'البيع من نسخة الويب (أندرويد)', unit: '1 = مفتوح، 0 = مغلق', hint: 'فترة أولى 14 يوماً: يُغلق تلقائياً في 26/12/2026 الساعة 8:25 مساءً، ويمكنك فتحه أو إغلاقه يدوياً في أي وقت. الآيفون لا يبيع من الويب أبداً، ويبقى البيع من التطبيق كما هو.' },
  cross_method_fee_percent: { name: 'رسم السحب بطريقة مختلفة (للتاجر)', unit: '%', hint: 'من 0 إلى 10. يُطبَّق على التاجر الذي يسحب بطريقة غير التي دفع بها أغلب زبائنه. صفر يلغيه.' },
};

function SettingRow({ s, onSave }: { s: AdminSetting; onSave: (v: number) => void }) {
  const [v, setV] = useState(String(s.value));
  const [asking, setAsking] = useState(false);
  const row = settingRows[s.key];
  const n = Number(v.replace(',', '.'));
  const dirty = Number.isFinite(n) && n !== s.value;
  if (!row) return null;
  return (
    <View style={{ gap: space(2) }}>
      <Field label={`${row.name} (${row.unit})`} keyboardType="decimal-pad" value={v} onChangeText={setV} />
      <Label size={11} color={colors.muted}>{row.hint}</Label>
      <Button size="sm" variant={dirty ? 'success' : 'secondary'} label="حفظ" onPress={dirty ? () => setAsking(true) : undefined} />
      <ConfirmDialog visible={asking} title={`تغيير «${row.name}»؟`} message={`من ${s.value}${row.unit} إلى ${n}${row.unit}. يسري فوراً على الطلبات الجديدة.`}
        confirmLabel="احفظ" onCancel={() => setAsking(false)} onConfirm={() => { setAsking(false); onSave(n); }} />
    </View>
  );
}

/** Money rules the owner tunes himself: limits and fees. */
export function MoneyRules({ act }: { act: (fn: () => Promise<void>) => Promise<void> }) {
  const { data: settings, reload } = useQuery(fetchAdminSettings, [] as AdminSetting[]);
  if (settings.length === 0) return null;
  return (
    <Card style={{ gap: space(3) }}>
      <Label size={15} weight="heavy">قواعد المال</Label>
      {settings.map((s) => <SettingRow key={`${s.key}:${s.value}`} s={s} onSave={(v) => act(async () => { await adminSetSetting(s.key, v); await reload(); })} />)}
      <Label size={11} color={colors.muted}>العمولات والمهل ومدة تعليق الأرباح لكل قسم في «إعدادات الأقسام». رسوم وحدود كل طريقة دفع في البطاقات أدناه.</Label>
    </Card>
  );
}
