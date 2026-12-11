import { useState } from 'react';
import { View } from 'react-native';
import { cancelStoreClose, fetchMyStoreClose, requestStoreClose, type StoreCloseRequest } from '../data/api';
import { errorText } from '../lib/errors';
import { isLive } from '../lib/supabase';
import { useQuery } from '../lib/useQuery';
import { colors, space } from '../theme';
import { ConfirmDialog, Field } from './kit';
import { Button, Card, Label } from './ui';

/** Shown instead of the dashboard actions when the store is closed. */
export function StoreClosedCard() {
  return (
    <Card style={{ gap: space(2), borderColor: colors.warn, marginBottom: space(3) }}>
      <Label size={16} weight="heavy" color={colors.warn}>متجرك مغلق</Label>
      <Label size={13} color={colors.textSoft}>المتجر ومنتجاته مخفيين من التطبيق. رصيدك بيضل إلك وبتقدر تسحبه، وطلباتك القديمة محفوظة.</Label>
      <Label size={13} color={colors.textSoft}>إذا بدك ترجع تفتحه، تواصل مع الدعم.</Label>
    </Card>
  );
}

/** The owner asks to close the store; the admin decides. Open orders block the request on the server. */
export function StoreCloseCard({ storeId }: { storeId: string | null | undefined }) {
  const { data: req, reload } = useQuery(() => fetchMyStoreClose(storeId), null as StoreCloseRequest | null, [storeId]);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    if (!isLive) return;
    setBusy(true); setErr(null);
    try { await fn(); setOpen(false); setReason(''); await reload(); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };

  if (req?.status === 'pending') {
    return (
      <Card style={{ gap: space(2), marginTop: space(6) }}>
        <Label size={15} weight="heavy" color={colors.gold}>طلب إغلاق المتجر قيد المراجعة</Label>
        <Label size={13} color={colors.textSoft}>الإدارة بتراجع طلبك. لحد ما توافق، متجرك شغال عادي.</Label>
        {err && <Label size={12} color={colors.danger}>{err}</Label>}
        <Button label={busy ? '...' : 'تراجع عن الطلب'} icon="arrow-undo" variant="outline" onPress={busy ? undefined : () => run(cancelStoreClose)} />
      </Card>
    );
  }
  return (
    <Card style={{ gap: space(3), marginTop: space(6) }}>
      <ConfirmDialog visible={confirming} danger title="متأكد بدك تغلق متجرك؟" confirmLabel="ابعت الطلب"
        message="بعد موافقة الإدارة بيختفي المتجر ومنتجاته، وما بتقدر تفتح متجر جديد إلا عن طريق الدعم. رصيدك بيضل إلك."
        onCancel={() => setConfirming(false)} onConfirm={() => { setConfirming(false); run(() => requestStoreClose(reason.trim())); }} />
      <Label size={15} weight="heavy">إغلاق المتجر</Label>
      {req?.status === 'rejected' && req.note && req.note !== 'cancelled by owner' && (
        <Label size={13} color={colors.warn}>{`طلبك السابق انرفض: ${req.note}`}</Label>
      )}
      {!open ? (
        <>
          <Label size={13} color={colors.muted}>إذا ما بدك تكمل بالبيع، بتقدر تطلب إغلاق متجرك. لازم ما يكون عندك طلبات أو نزاعات شغالة.</Label>
          <Button label="اطلب إغلاق المتجر" icon="close-circle-outline" variant="outline" onPress={() => setOpen(true)} />
        </>
      ) : (
        <>
          <Field label="سبب الإغلاق" multiline placeholder="اكتب السبب (10 أحرف على الأقل)" value={reason} onChangeText={setReason} />
          {err && <Label size={12} color={colors.danger}>{err}</Label>}
          <View style={{ flexDirection: 'row', gap: space(3) }}>
            <Button label={busy ? '...' : 'ابعت الطلب'} icon="send" variant="outline" style={{ flex: 1 }}
              onPress={busy || reason.trim().length < 10 ? undefined : () => setConfirming(true)} />
            <Button label="إلغاء" variant="outline" style={{ flex: 1 }} onPress={() => { setOpen(false); setErr(null); }} />
          </View>
        </>
      )}
    </Card>
  );
}
