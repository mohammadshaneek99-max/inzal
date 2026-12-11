import { useState } from 'react';
import { View } from 'react-native';
import { adminCloseStore, adminDecideStoreClose, adminReopenStore, adminStoreCloseRequests, type AdminCloseRequest, type AdminStore } from '../../data/api';
import { useQuery } from '../../lib/useQuery';
import { colors, space } from '../../theme';
import { Field } from '../kit';
import { Card, Label } from '../ui';
import { Act } from './parts';

type Run = (fn: () => Promise<void>) => Promise<void>;

export const storeStatusName = (s: string) =>
  ({ active: 'مفعّل', suspended: 'موقوف', banned: 'محظور', closed: 'مغلق' } as Record<string, string>)[s] ?? s;

/** Owners' requests to close their stores, waiting for a decision. */
export function CloseRequests({ act, onChanged }: { act: Run; onChanged: () => void }) {
  const { data: rows, reload } = useQuery(adminStoreCloseRequests, [] as AdminCloseRequest[]);
  const [note, setNote] = useState<Record<string, string>>({});
  if (rows.length === 0) return null;
  const decide = (r: AdminCloseRequest, approve: boolean) =>
    act(async () => { await adminDecideStoreClose(r.id, approve, (note[r.id] ?? '').trim()); await reload(); onChanged(); });
  return (
    <View style={{ gap: space(3) }}>
      <Label size={15} weight="heavy" color={colors.gold}>{`طلبات إغلاق متجر (${rows.length})`}</Label>
      {rows.map((r) => (
        <Card key={r.id} style={{ gap: space(2), borderColor: colors.gold }}>
          <Label size={15} weight="heavy">{r.storeName}</Label>
          <Label size={12} color={colors.muted}>{`@${r.storeSlug} • ${new Date(r.createdAt).getDate()}/${new Date(r.createdAt).getMonth() + 1}`}</Label>
          <Label size={13} color={colors.textSoft}>{`السبب: ${r.reason}`}</Label>
          {r.openOrders > 0 && <Label size={12} color={colors.warn}>{`لديه ${r.openOrders} طلب جارٍ. لا تُنفَّذ الموافقة إلى أن تنتهي.`}</Label>}
          <Field placeholder="ملاحظة للبائع (اختياري)" value={note[r.id] ?? ''} onChangeText={(v) => setNote((n) => ({ ...n, [r.id]: v }))} />
          <View style={{ flexDirection: 'row', gap: space(2) }}>
            <Act label="الموافقة وإغلاق المتجر" tone="ok" onPress={() => decide(r, true)} />
            <Act label="ارفض" tone="no" onPress={() => decide(r, false)} />
          </View>
        </Card>
      ))}
    </View>
  );
}

/** Close an active store right away (with a reason), or bring a closed one back. */
export function StoreCloseControl({ store, act, onChanged }: { store: AdminStore; act: Run; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (store.status === 'closed') {
    return <Act label="إعادة فتح المتجر" tone="ok" onPress={() => act(async () => { await adminReopenStore(store.id); onChanged(); })} />;
  }
  if (store.status !== 'active') return null;
  if (!open) return <Act label="إغلاق المتجر" tone="no" onPress={() => setOpen(true)} />;
  return (
    <View style={{ gap: space(2) }}>
      <Field label="سبب الإغلاق (يصل إلى البائع)" placeholder="أدخل السبب" value={reason} onChangeText={setReason} />
      <Label size={12} color={colors.muted}>يختفي المتجر ومنتجاته. تبقى الطلبات السابقة والرصيد محفوظة.</Label>
      <View style={{ flexDirection: 'row', gap: space(2) }}>
        <Act label="تأكيد الإغلاق" tone="no" onPress={reason.trim().length < 5 ? undefined : () => act(async () => { await adminCloseStore(store.id, reason.trim()); setOpen(false); setReason(''); onChanged(); })} />
        <Act label="تراجع" tone="plain" onPress={() => setOpen(false)} />
      </View>
    </View>
  );
}
