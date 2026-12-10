import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { Button, Card, Label, Num, Screen, ScreenHeader, SectionTitle, money } from '../../src/components/ui';
import { emptyWallet, fetchWallet } from '../../src/data/api';
import { type LedgerItem } from '../../src/data/mock';
import { EmptyState, SignInPrompt, useNeedsSignIn } from '../../src/components/kit';
import { useAuth } from '../../src/lib/auth';
import { useQuery } from '../../src/lib/useQuery';
import { ar } from '../../src/i18n/ar';
import { colors, fonts, radius, space } from '../../src/theme';
import { useCurrency } from '../../src/lib/currency';

function LedgerRow({ item }: { item: LedgerItem }) {
  const income = item.amount > 0;
  const tone = income ? colors.success : colors.danger;
  return (
    <Card style={styles.row}>
      <View style={[styles.rowIcon, { backgroundColor: income ? colors.successSoft : colors.dangerSoft }]}>
        <Ionicons name={income ? 'arrow-up' : 'cart'} size={18} color={tone} />
      </View>
      <View style={{ flex: 1 }}>
        <Label size={15} weight="bold">{item.title}</Label>
        <Label size={12} color={colors.muted}>{item.when}</Label>
      </View>
      <Num size={15} color={tone}>{money(item.amount, true)}</Num>
    </Card>
  );
}

export default function WalletScreen() {
  useCurrency();
  const { session } = useAuth();
  const needsSignIn = useNeedsSignIn();
  const { data: wallet } = useQuery(() => fetchWallet(session?.user.id), emptyWallet, [session?.user.id]);
  if (needsSignIn) {
    return <Screen><ScreenHeader title={ar.wallet.title} back={false} /><SignInPrompt text="سجّل دخولك عشان تشوف محفظتك" /></Screen>;
  }
  return (
    <Screen>
      <ScreenHeader title={ar.wallet.title} back={false} />
      <Card glow style={styles.balance}>
        <Image source={require('../../assets/x/wallet.png')} style={styles.walletIcon} contentFit="contain" />
        <Num size={38} color={colors.gold}>{money(wallet.available)}</Num>
        <View style={styles.escrow} accessibilityLabel={`${ar.wallet.escrow} ${money(wallet.escrow)}. ${ar.wallet.escrowHint}`}>
          <Ionicons name="information-circle-outline" size={15} color={colors.muted} />
          {/* One paragraph, so the colon sits right after the Arabic label and the amount follows it. */}
          <Label size={13} color={colors.textSoft}>
            {`${ar.wallet.escrow}: `}<Text style={{ fontFamily: fonts.number }}>{money(wallet.escrow)}</Text>
          </Label>
        </View>
      </Card>

      <View style={styles.actions}>
        <Button label={ar.wallet.topup} icon="add" style={{ flex: 1 }} onPress={() => router.push('/topup')} />
        <Button label={ar.wallet.withdraw} icon="arrow-up-circle-outline" variant="outline" style={{ flex: 1 }} onPress={() => router.push('/withdraw')} />
      </View>

      <SectionTitle title={ar.wallet.recent} action={ar.wallet.seeAll} onAction={() => router.push('/transactions')} />
      <View style={{ gap: space(2) }}>
        {wallet.ledger.length === 0 ? <EmptyState text="ما في حركات لسا" /> : wallet.ledger.map((item) => <LedgerRow key={item.id} item={item} />)}
      </View>

      <Card style={styles.secure}>
        <Ionicons name="shield-checkmark" size={30} color={colors.success} />
        <View style={{ flex: 1 }}>
          <Label size={14} weight="bold">{ar.wallet.secure}</Label>
          <Label size={12} color={colors.muted}>{ar.wallet.secureSub}</Label>
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  balance: { alignItems: 'center', gap: space(2), paddingVertical: space(6), borderColor: colors.lineStrong },
  walletIcon: { width: 76, height: 66 },
  escrow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actions: { flexDirection: 'row', gap: space(3), marginTop: space(4) },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
  rowIcon: { width: 38, height: 38, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  secure: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginTop: space(4) },
});
