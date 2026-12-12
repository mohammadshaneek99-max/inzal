import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Label, Num, Screen, ScreenHeader, SectionTitle, money, type IconName, CountingMoney } from '../../src/components/ui';
import { emptyWallet, emptyWalletSummary, fetchMyDebt, fetchPlatformStatus, fetchWallet, fetchWalletSummary, openPlatform } from '../../src/data/api';
import { type LedgerItem } from '../../src/data/mock';
import { EmptyState, SignInPrompt, useNeedsSignIn } from '../../src/components/kit';
import { useAuth } from '../../src/lib/auth';
import { useQuery } from '../../src/lib/useQuery';
import { ar } from '../../src/i18n/ar';
import { colors, radius, space } from '../../src/theme';
import { useCurrency } from '../../src/lib/currency';
import { daysAr } from '../../src/lib/arabic';

function LedgerRow({ item }: { item: LedgerItem }) {
  const income = item.amount > 0;
  const tone = income ? colors.success : colors.danger;
  return (
    <Card style={styles.row}>
      <View style={[styles.rowIcon, { backgroundColor: income ? colors.successSoft : colors.dangerSoft }]}>
        <Ionicons name={income ? 'arrow-down' : 'arrow-up'} size={18} color={tone} />
      </View>
      <View style={{ flex: 1 }}>
        <Label size={15} weight="bold">{item.title}</Label>
        <Label size={12} color={colors.muted}>{item.when}</Label>
      </View>
      <Num size={15} color={tone}>{money(item.amount, true)}</Num>
    </Card>
  );
}

/** One of the held balances, with a line saying why it is held and when it frees up. */
function Bucket({ icon, tone, title, amount, hint }: { icon: IconName; tone: string; title: string; amount: number; hint: string }) {
  return (
    <View accessible accessibilityLabel={`${title} ${money(amount)}. ${hint}`}>
    <Card style={styles.bucket}>
      <View style={[styles.bucketIcon, { backgroundColor: tone + '22' }]}>
        <Ionicons name={icon} size={18} color={tone} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Label size={14} weight="bold">{title}</Label>
        <Label size={12} color={colors.muted}>{hint}</Label>
      </View>
      <Num size={17} color={amount > 0 ? colors.text : colors.muted}>{money(amount)}</Num>
    </Card>
    </View>
  );
}

const shortDate = (iso: string) => {
  const d = new Date(iso);
  const days = Math.max(0, Math.ceil((d.getTime() - Date.now()) / 864e5));
  return days <= 0 ? 'اليوم' : days === 1 ? 'غداً' : `بعد ${daysAr(days)}`;
};

export default function WalletScreen() {
  useCurrency();
  const { session } = useAuth();
  const uid = session?.user.id;
  const needsSignIn = useNeedsSignIn();
  const { data: wallet, reload: reloadLedger } = useQuery(() => fetchWallet(uid), emptyWallet, [uid], { key: uid ? `wallet:${uid}` : null });
  const { data: sum, reload: reloadSummary } = useQuery(() => fetchWalletSummary(uid), emptyWalletSummary, [uid], { key: uid ? `walletsum:${uid}` : null });
  const { data: platform } = useQuery(fetchPlatformStatus, openPlatform);
  const notices = [
    platform.away.paused ? (platform.away.note ?? 'مراجعة طلبات الشحن والسحب والنزاعات ستتأخر قليلاً. رصيدك وطلباتك محفوظة.') : null,
    platform.topups.paused ? (platform.topups.note ?? 'الشحن متوقف مؤقتاً.') : null,
    platform.withdrawals.paused ? (platform.withdrawals.note ?? 'السحب متوقف مؤقتاً. رصيدك محفوظ.') : null,
    platform.purchases.paused ? (platform.purchases.note ?? 'الشراء متوقف مؤقتاً.') : null,
  ].filter(Boolean) as string[];
  const { data: debt } = useQuery(() => (uid ? fetchMyDebt() : Promise.resolve(0)), 0, [uid]);
  useFocusEffect(useCallback(() => { if (uid) { reloadLedger(); reloadSummary(); } }, [uid, reloadLedger, reloadSummary]));

  if (needsSignIn) {
    return <Screen><ScreenHeader title={ar.wallet.title} back={false} /><SignInPrompt text="سجّل الدخول لعرض محفظتك" /></Screen>;
  }
  const total = sum.available + sum.escrow + sum.pending + sum.withdrawing;
  return (
    <Screen onRefresh={() => Promise.all([reloadLedger(), reloadSummary()])}>
      <ScreenHeader title={ar.wallet.title} back={false} />
      <Card glow style={styles.balance}>
        <Image source={require('../../assets/x/wallet.png')} style={styles.walletIcon} contentFit="contain" />
        <Label size={14} weight="bold" color={colors.textSoft}>متاح للسحب والشراء</Label>
        <CountingMoney value={sum.available} />
        {total > sum.available && (
          <Label size={12} color={colors.muted}>{`مجموع كل أرصدتك ${money(total)}`}</Label>
        )}
      </Card>

      <View style={styles.actions}>
        <Button label={ar.wallet.topup} icon="add" style={{ flex: 1 }} onPress={() => router.push('/topup')} />
        <Button label={ar.wallet.withdraw} icon="arrow-up-circle-outline" variant="outline" style={{ flex: 1 }} onPress={() => router.push('/withdraw')} />
      </View>
      <Button label="حوّل رصيدك إلى شدات" icon="logo-usd" variant="outline" style={{ marginTop: space(3) }} onPress={() => router.push('/uc')} />

      <View style={{ gap: space(2), marginTop: space(4) }}>
        {notices.map((t) => (
          <Card key={t} style={{ flexDirection: 'row', gap: space(2), alignItems: 'center', borderColor: colors.warn + '66' }}>
            <Ionicons name="information-circle" size={18} color={colors.warn} />
            <Label size={12} color={colors.textSoft} style={{ flex: 1 }}>{t}</Label>
          </Card>
        ))}
        {debt > 0 && (
          <Card style={{ gap: 4, borderColor: colors.danger + '66' }}>
            <Label size={14} weight="heavy" color={colors.danger}>{`مبلغ مستحق عليك: ${money(debt)}`}</Label>
            <Label size={12} color={colors.textSoft}>أُعيد إلى مشترٍ مبلغ لم يغطّه رصيدك بعد قرار نزاع. يُخصم من أرباحك القادمة، والسحب والشراء موقوفان إلى أن يُسدَّد.</Label>
          </Card>
        )}
        <Bucket icon="shield-checkmark" tone={colors.primaryBright} title="محجوز في طلباتك" amount={sum.escrow}
          hint="يُحوَّل إلى التاجر عند تأكيد الاستلام، ويعود إليك إذا أُلغي الطلب" />
        <Bucket icon="hourglass" tone={colors.warn} title="أرباح معلّقة" amount={sum.pending}
          hint={sum.pending > 0 && sum.nextReleaseAt
            ? `أقرب دفعة ${money(sum.nextReleaseAmount)} تصبح متاحة ${shortDate(sum.nextReleaseAt)}`
            : 'تنتقل إلى رصيدك المتاح بعد انتهاء فترة الضمان'} />
        {sum.withdrawing > 0 && (
          <Bucket icon="arrow-up-circle" tone={colors.success} title="قيد السحب" amount={sum.withdrawing}
            hint="قيد المعالجة لدى الإدارة، ويصلك إشعار فور تحويله" />
        )}
        {sum.international && (
          <Card style={[styles.bucket, { borderColor: colors.warn }]}>
            <Ionicons name="earth" size={20} color={colors.warn} />
            <Label size={12} color={colors.textSoft} style={{ flex: 1 }}>
              متجرك دولي وغير موثّق بهوية أردنية، لذا تبقى أرباحك معلّقة ضعف مدة الضمان. وثّق متجرك لتُصرف أسرع.
            </Label>
          </Card>
        )}
      </View>

      <SectionTitle title={ar.wallet.recent} action={ar.wallet.seeAll} onAction={() => router.push('/transactions')} />
      <View style={{ gap: space(2) }}>
        {wallet.ledger.length === 0 ? <EmptyState text="لا توجد حركات بعد" icon="wallet-outline" action="اشحن رصيدك" onAction={() => router.push('/topup')} /> : wallet.ledger.map((item) => <LedgerRow key={item.id} item={item} />)}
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
  balance: { alignItems: 'center', gap: space(1), paddingVertical: space(6), borderColor: colors.lineStrong },
  walletIcon: { width: 76, height: 66, marginBottom: space(1) },
  actions: { flexDirection: 'row', gap: space(3), marginTop: space(4) },
  bucket: { flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3) },
  bucketIcon: { width: 38, height: 38, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
  rowIcon: { width: 38, height: 38, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  secure: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginTop: space(4) },
});
