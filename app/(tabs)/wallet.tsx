import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, GradientButton, Label, Num, ScreenHeader } from '../../src/components/ui';
import { wallet, type LedgerItem } from '../../src/data/mock';
import { ar } from '../../src/i18n/ar';
import { colors, radius, space } from '../../src/theme';

const ledgerIcon: Record<LedgerItem['icon'], keyof typeof Ionicons.glyphMap> = {
  uc: 'logo-usd', sale: 'trending-up', skin: 'shirt', topup: 'arrow-down',
};

function Row({ item }: { item: LedgerItem }) {
  const positive = item.amount > 0;
  return (
    <View style={styles.row}>
      <View style={styles.rowIcon}><Ionicons name={ledgerIcon[item.icon]} size={20} color={positive ? colors.success : colors.gold} /></View>
      <View style={{ flex: 1 }}>
        <Label weight="bold">{item.title}</Label>
        <Num size={12} color={colors.muted} style={{ textAlign: 'right' }}>{item.when}</Num>
      </View>
      <Num size={16} color={positive ? colors.success : colors.danger}>
        {`${positive ? '+' : '-'} $${Math.abs(item.amount).toFixed(2)}`}
      </Num>
    </View>
  );
}

export default function Wallet() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScreenHeader title={ar.wallet.title} back={false} />
      <ScrollView contentContainerStyle={{ padding: space(4), paddingTop: 0, gap: space(4) }}>
        <Card glow style={styles.balanceCard}>
          <View style={{ flex: 1 }}>
            <Label size={14} color={colors.textSoft} weight="bold">{ar.wallet.balance}</Label>
            <Num size={36} color={colors.gold} style={{ textAlign: 'right' }}>{`$ ${wallet.available.toFixed(2)}`}</Num>
            <View style={styles.subBalances}>
              <Label size={12} color={colors.muted}>{`${ar.wallet.escrow}: $${wallet.escrow.toFixed(2)}`}</Label>
            </View>
          </View>
          <Image source={require('../../assets/ic/money.webp')} style={{ width: 72, height: 72 }} contentFit="contain" />
        </Card>

        <View style={styles.actions}>
          <GradientButton label={ar.wallet.topup} icon="add-circle" style={{ flex: 1 }} onPress={() => router.push('/topup')} />
          <GradientButton label={ar.wallet.withdraw} icon="arrow-up-circle-outline" variant="outline" style={{ flex: 1 }} />
        </View>

        <View style={styles.sectionHead}>
          <Label size={17} weight="heavy">{ar.wallet.recent}</Label>
          <Label size={13} weight="bold" color={colors.primaryBright}>{ar.wallet.seeAll}</Label>
        </View>
        <Card style={{ paddingVertical: space(1) }}>
          {wallet.ledger.map((item, i) => (
            <View key={item.id} style={i > 0 && styles.divider}><Row item={item} /></View>
          ))}
        </Card>

        <Card style={styles.secure}>
          <Label size={15} weight="bold" style={{ flex: 1, lineHeight: 24 }}>{ar.wallet.secure}</Label>
          <Image source={require('../../assets/ic/shield.webp')} style={{ width: 44, height: 44 }} contentFit="contain" />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  balanceCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surfaceRaised, padding: space(5) },
  subBalances: { marginTop: space(1) },
  actions: { flexDirection: 'row', gap: space(3) },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
  rowIcon: {
    width: 42, height: 42, borderRadius: radius.md, backgroundColor: colors.surfaceHigh,
    alignItems: 'center', justifyContent: 'center',
  },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  secure: { flexDirection: 'row', alignItems: 'center', gap: space(3), borderColor: 'rgba(34,197,94,0.35)', backgroundColor: colors.successSoft },
});
