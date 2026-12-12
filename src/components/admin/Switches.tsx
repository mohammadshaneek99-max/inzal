import { useState } from 'react';
import { View } from 'react-native';
import { adminSetSwitch, fetchPlatformStatus, openPlatform, type SwitchKey } from '../../data/api';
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
