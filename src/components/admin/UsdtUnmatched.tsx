import { useState } from 'react';
import { View } from 'react-native';
import { adminAssignUsdtUnmatched, adminSearchUsers, fetchUsdtUnmatched, type UsdtUnmatched as Item } from '../../data/api';
import { useQuery } from '../../lib/useQuery';
import { colors, space } from '../../theme';
import { ConfirmDialog, Field } from '../kit';
import { Card, Label } from '../ui';
import { Act, adminStyles, type AdminAct } from './parts';

/**
 * USDT that reached the platform address without matching a reservation (wrong amount, sent too
 * late, or no reservation). Credit one only after the user proves it is theirs (exchange screenshot
 * with this TXID), by their account email.
 */
export function UsdtUnmatched({ act }: { act: AdminAct }) {
  const { data: items, reload } = useQuery(fetchUsdtUnmatched, [] as Item[]);
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<{ item: Item; userId: string; email: string } | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  if (items.length === 0) return null;

  const find = async (item: Item) => {
    setLookupError(null);
    const email = (emails[item.txid] ?? '').trim().toLowerCase();
    const users = await adminSearchUsers(email);
    const user = users.find((u) => u.email.toLowerCase() === email);
    if (!user) { setLookupError('لم نعثر على حساب بهذا البريد الإلكتروني تماماً.'); return; }
    setPending({ item, userId: user.id, email: user.email });
  };

  return (
    <View style={{ gap: space(3), marginBottom: space(3) }}>
      <ConfirmDialog visible={!!pending} title={`تضيف ${pending?.item.amount ?? ''} USDT لـ ${pending?.email ?? ''}؟`}
        message="فقط إذا أثبت لك أن التحويل له (صورة من المنصة فيها رقم العملية نفسه). يُضاف المبلغ مخصوماً منه عمولة الشحن."
        confirmLabel="ضيفه" onCancel={() => setPending(null)}
        onConfirm={() => { const p = pending!; setPending(null); act(async () => { await adminAssignUsdtUnmatched(p.item.txid, p.userId); await reload(); }); }} />
      <Label size={15} weight="heavy">تحويلات USDT مجهولة الصاحب</Label>
      {lookupError && <Label size={12} color={colors.danger}>{lookupError}</Label>}
      {items.map((it) => (
        <Card key={it.txid} style={{ gap: space(2), borderColor: colors.gold }}>
          <Label size={15} weight="heavy">{`${it.amount.toFixed(2)} USDT • ${it.when}`}</Label>
          <Label size={11} color={colors.muted}>{`TXID: ${it.txid}`}</Label>
          {it.from && <Label size={11} color={colors.muted}>{`من: ${it.from}`}</Label>}
          <Field placeholder="البريد الإلكتروني لصاحب التحويل" autoCapitalize="none" keyboardType="email-address"
            value={emails[it.txid] ?? ''} onChangeText={(v) => setEmails((e) => ({ ...e, [it.txid]: v }))} />
          <View style={adminStyles.acts}>
            <Act label="إضافته إلى حسابه" tone="ok" onPress={(emails[it.txid] ?? '').includes('@') ? () => { void find(it); } : undefined} />
          </View>
        </Card>
      ))}
    </View>
  );
}
