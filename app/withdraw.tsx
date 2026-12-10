import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Field } from '../src/components/kit';
import { Button, Card, Label, Num, Screen, ScreenHeader, money } from '../src/components/ui';
import { sellerStats } from '../src/data/mock';
import { ar } from '../src/i18n/ar';
import { colors, radius, space } from '../src/theme';

export default function WithdrawScreen() {
  const [amount, setAmount] = useState('100');
  const value = Number(amount) || 0;
  const fee = 0; // Sellers withdraw without a fee; buyer refunds use the 1-3% scale on the server.
  const tooLow = value > 0 && value < 50;

  return (
    <Screen>
      <ScreenHeader title={ar.withdraw.title} />
      <Card glow style={styles.balance}>
        <Label size={13} color={colors.muted}>{ar.withdraw.available}</Label>
        <Num size={34} color={colors.gold}>{money(sellerStats.available)}</Num>
      </Card>

      <View style={{ gap: space(4), marginTop: space(5) }}>
        <Field label={ar.withdraw.amount} icon="cash-outline" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
        <Label size={12} color={tooLow ? colors.danger : colors.muted}>{ar.withdraw.min}</Label>
        <Field label={ar.withdraw.address} icon="wallet-outline" value="TQ8f7hK2m9vYp4zR3nW6cB1xT5uJ8aZ4hN" editable={false} />
        <View style={styles.hint}>
          <Ionicons name="time-outline" size={16} color={colors.warn} />
          <Label size={12} color={colors.textSoft} style={{ flex: 1 }}>{ar.withdraw.addressHint}</Label>
        </View>
      </View>

      <Card style={styles.summary}>
        <View style={styles.line}><Label color={colors.textSoft}>{ar.withdraw.fee}</Label><Num>{money(fee)}</Num></View>
        <View style={styles.divider} />
        <View style={styles.line}>
          <Label weight="heavy">{ar.withdraw.receive}</Label>
          <Num size={20} color={colors.gold}>{money(Math.max(0, value - fee))}</Num>
        </View>
      </Card>

      <Button label={ar.withdraw.submit} icon="arrow-up-circle" style={{ marginTop: space(5) }} />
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
