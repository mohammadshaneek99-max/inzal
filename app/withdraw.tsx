import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Field } from '../src/components/kit';
import { Button, Card, Label, Num, Screen, ScreenHeader, money } from '../src/components/ui';
import { fetchPayoutDestination, fetchWallet, requestWithdrawal, setPayoutDestination } from '../src/data/api';
import * as mock from '../src/data/mock';
import { ar } from '../src/i18n/ar';
import { useAuth } from '../src/lib/auth';
import { errorText } from '../src/lib/errors';
import { isLive } from '../src/lib/supabase';
import { useQuery } from '../src/lib/useQuery';
import { colors, radius, space } from '../src/theme';

export default function WithdrawScreen() {
  const { session, profile } = useAuth();
  const uid = session?.user.id;
  const { data: wallet } = useQuery(() => fetchWallet(uid), { ...mock.wallet, available: mock.sellerStats.available, pending: 0, withdrawing: 0 }, [uid]);
  const { data: dest, reload: reloadDest } = useQuery(() => fetchPayoutDestination(uid), null as Awaited<ReturnType<typeof fetchPayoutDestination>>, [uid]);
  const [amount, setAmount] = useState('100');
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const value = Number(amount) || 0;
  // Sellers withdraw without a fee; buyers pay 1-3% (the server applies the same scale).
  const isMerchant = !isLive || !!profile?.store_id;
  const fee = isMerchant ? 0 : Math.round(value * (value < 100 ? 0.03 : value < 500 ? 0.02 : 0.01) * 100) / 100;
  const tooLow = value > 0 && value < 50;

  const run = async (fn: () => Promise<string | void>, okText: (r: string | void) => string) => {
    if (!isLive) return;
    setBusy(true); setMessage(null);
    try { const r = await fn(); setMessage({ ok: true, text: okText(r) }); } catch (e) { setMessage({ ok: false, text: errorText(e) }); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <ScreenHeader title={ar.withdraw.title} />
      <Card glow style={styles.balance}>
        <Label size={13} color={colors.muted}>{ar.withdraw.available}</Label>
        <Num size={34} color={colors.gold}>{money(wallet.available)}</Num>
      </Card>

      {!dest ? (
        <View style={{ gap: space(4), marginTop: space(5) }}>
          <Field label={ar.withdraw.address} icon="wallet-outline" value={address} onChangeText={setAddress} autoCapitalize="none" placeholder="T..." />
          <View style={styles.hint}>
            <Ionicons name="time-outline" size={16} color={colors.warn} />
            <Label size={12} color={colors.textSoft} style={{ flex: 1 }}>{ar.withdraw.addressHint}</Label>
          </View>
          <Button label={busy ? '...' : 'احفظ العنوان'} icon="save" onPress={busy ? undefined : () =>
            run(async () => { await setPayoutDestination(address.trim()); await reloadDest(); }, () => 'انحفظ العنوان. بتقدر تسحب عليه بعد 48 ساعة.')} />
        </View>
      ) : (
        <>
          <View style={{ gap: space(4), marginTop: space(5) }}>
            <Field label={ar.withdraw.amount} icon="cash-outline" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
            <Label size={12} color={tooLow ? colors.danger : colors.muted}>{ar.withdraw.min}</Label>
            <Field label={ar.withdraw.address} icon="wallet-outline" value={dest.destination} editable={false} />
            {!dest.ready && (
              <View style={styles.hint}>
                <Ionicons name="time-outline" size={16} color={colors.warn} />
                <Label size={12} color={colors.textSoft} style={{ flex: 1 }}>{ar.withdraw.addressHint}</Label>
              </View>
            )}
          </View>

          <Card style={styles.summary}>
            <View style={styles.line}><Label color={colors.textSoft}>{ar.withdraw.fee}</Label><Num>{money(fee)}</Num></View>
            <View style={styles.divider} />
            <View style={styles.line}>
              <Label weight="heavy">{ar.withdraw.receive}</Label>
              <Num size={20} color={colors.gold}>{money(Math.max(0, value - fee))}</Num>
            </View>
          </Card>

          <Button label={busy ? '...' : ar.withdraw.submit} icon="arrow-up-circle" style={{ marginTop: space(5) }}
            onPress={busy ? undefined : () => run(() => requestWithdrawal(value), (r) => `انبعث طلب السحب ${r ?? ''}. بيتحوّل خلال 24 ساعة.`)} />
        </>
      )}
      {message && <Label size={14} color={message.ok ? colors.success : colors.danger} align="center" style={{ marginTop: space(3) }}>{message.text}</Label>}
      <Label size={12} color={colors.muted} align="center" style={{ marginTop: space(3) }}>{ar.withdraw.note}</Label>
    </Screen>
  );
}

const styles = StyleSheet.create({
  balance: { alignItems: 'center', gap: space(1), paddingVertical: space(5) },
  hint: { flexDirection: 'row', alignItems: 'center', gap: space(2), padding: space(3), borderRadius: radius.md, backgroundColor: colors.warnSoft },
  summary: { marginTop: space(5), gap: space(3) },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  divider: { height: 1, backgroundColor: colors.line },
});
