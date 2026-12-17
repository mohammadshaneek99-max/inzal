import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Chip, MenuRow, SignInPrompt, useNeedsSignIn } from '../../src/components/kit';
import { STORE_EDITION } from '../../src/lib/edition';
import { Card, Label, Num, Pill, Screen, ScreenHeader, Tap, money } from '../../src/components/ui';
import { Avatar } from '../../src/components/Avatar';
import { emptyWallet, fetchMyVerification, fetchBalance, type MyVerification } from '../../src/data/api';
import { ar } from '../../src/i18n/ar';
import { useAuth } from '../../src/lib/auth';
import { isLive } from '../../src/lib/supabase';
import { useQuery } from '../../src/lib/useQuery';
import { useStaff } from '../../src/lib/staff';
import { colors, space } from '../../src/theme';
import { currencies, useCurrency } from '../../src/lib/currency';
import { useNotifications } from '../../src/lib/notifications';
import { lang, setLanguage } from '../../src/lib/lang';
import { translate } from '../../src/lib/i18n';

export default function MoreScreen() {
  const { code, setCode } = useCurrency();
  const { unread } = useNotifications();
  const { session, profile, signOut } = useAuth();
  const needsSignIn = useNeedsSignIn();
  const { data: wallet } = useQuery(() => fetchBalance(session?.user.id), emptyWallet, [session?.user.id]);
  const { data: verif } = useQuery(() => (session ? fetchMyVerification() : Promise.resolve(null)), null as MyVerification, [session?.user.id]);
  const staff = useStaff();
  const isAdmin = !isLive || profile?.role === 'admin' || staff.isStaff;
  const hasStore = !isLive || !!profile?.store_id;
  const year = profile ? new Date(profile.created_at).getFullYear() : 2026;

  return (
    <Screen>
      <ScreenHeader title={ar.more.title} back={false} />
      {needsSignIn ? <SignInPrompt text="سجّل الدخول لعرض حسابك" /> : (
        <Card glow style={styles.profile}>
          <Tap label="الملف الشخصي" onPress={() => router.push('/profile')} scaleTo={0.92}>
            <Avatar source={profile?.avatar_url ? { uri: profile.avatar_url } : require('../../assets/x/n_accounts.png')} size={64} />
          </Tap>
          <View style={{ flex: 1, gap: 4 }}>
            <Label size={18} weight="heavy">{profile?.display_name ?? ''}</Label>
            <Label size={12} color={colors.muted}>{`عضو منذ ${year}`}</Label>
            {hasStore && <Pill tone="gold" icon="storefront">صاحب متجر</Pill>}
          </View>
          {!STORE_EDITION && <View style={{ alignItems: 'center' }}>
            <Num size={18} color={colors.gold}>{money(wallet.available)}</Num>
            <Label size={11} color={colors.muted}>{ar.home.myBalance}</Label>
          </View>}
        </Card>
      )}

      {isAdmin && !needsSignIn && (
        <Card style={styles.group}>
          <MenuRow icon="speedometer" label={ar.more.admin} tone="gold" onPress={() => router.push('/admin')} />
        </Card>
      )}

      {!needsSignIn && <>
        <Label size={13} color={colors.muted} style={styles.title}>حسابي</Label>
        <Card style={styles.group}>
          <MenuRow icon="person-circle" label="الملف الشخصي" onPress={() => router.push('/profile')} />
          <MenuRow icon="finger-print" label="توثيق الهوية" tone={verif?.status === 'approved' ? undefined : 'gold'}
            trailing={verif?.status === 'approved' ? 'موثّق' : verif?.status === 'pending' ? 'قيد المراجعة' : 'غير موثّق'}
            onPress={() => router.push('/verify')} />
          <MenuRow icon="lock-closed" label="الأمان" onPress={() => router.push('/security')} />
          <MenuRow icon="notifications" label="الإشعارات" trailing={unread ? String(unread) : undefined} onPress={() => router.push('/notifications')} />
          <MenuRow icon="heart" label={ar.more.favorites} onPress={() => router.push('/favorites')} />
        </Card>

        {!STORE_EDITION && <>
        <Label size={13} color={colors.muted} style={styles.title}>المال</Label>
        <Card style={styles.group}>
          <MenuRow icon="receipt" label="سجل المعاملات" onPress={() => router.push('/transactions')} />
          <MenuRow icon="gift" label="ادعُ أصدقاءك" onPress={() => router.push('/referral')} />
        </Card>

        <Label size={13} color={colors.muted} style={styles.title}>البيع</Label>
        <Card style={styles.group}>
          {hasStore
            ? <MenuRow icon="storefront" label={ar.more.myStore} onPress={() => router.push('/seller')} />
            : <MenuRow icon="storefront" label={ar.more.openStore} tone="gold" onPress={() => router.push('/apply')} />}
          {!hasStore && <MenuRow icon="people" label="انضم كمساعد لمتجر" onPress={() => router.push('/join-store')} />}
        </Card>
        </>}
      </>}

      <Label size={13} color={colors.muted} style={styles.title}>اللغة</Label>
      <Card style={[styles.group, { gap: space(2), paddingVertical: space(3) }]}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          <Chip label="العربية" active={lang === 'ar'} onPress={() => setLanguage('ar')} />
          <Chip label="English" active={lang === 'en'} onPress={() => setLanguage('en')} />
        </View>
        <Label size={12} color={colors.muted}>يُعاد فتح التطبيق باللغة التي تختارها.</Label>
      </Card>

      {!STORE_EDITION && <>
      <Label size={13} color={colors.muted} style={styles.title}>عملة العرض</Label>
      <Card style={[styles.group, { gap: space(2), paddingVertical: space(3) }]}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {currencies.map((c) => <Chip key={c.code} label={`${translate(c.label)} (${translate(c.symbol)})`} active={code === c.code} onPress={() => setCode(c.code)} />)}
        </View>
        <Label size={12} color={colors.muted}>للعرض فقط: الرصيد والدفع بالدولار دائماً</Label>
      </Card>
      </>}

      <Label size={13} color={colors.muted} style={styles.title}>المساعدة</Label>
      <Card style={styles.group}>
        {!needsSignIn && <MenuRow icon="headset" label="تحدّث مع الدعم" onPress={() => router.push('/support')} />}
        <MenuRow icon="help-circle" label="مركز المساعدة" onPress={() => router.push('/help')} />
        <MenuRow icon="document-text" label={ar.more.terms} onPress={() => router.push('/legal/terms')} />
        <MenuRow icon="shield" label="سياسة الخصوصية" onPress={() => router.push('/legal/privacy')} />
      </Card>

      {!needsSignIn && (
        <Card style={[styles.group, { marginTop: space(5) }]}>
          <MenuRow icon="log-out" label={ar.more.logout} tone="danger"
            onPress={async () => { await signOut(); router.replace('/login'); }} />
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { marginTop: space(5), marginBottom: -space(1), paddingHorizontal: space(2) },
  profile: { flexDirection: 'row', alignItems: 'center', gap: space(3), borderColor: colors.lineStrong },
  avatar: { width: 64, height: 64 },
  group: { marginTop: space(3), paddingVertical: space(1) },
});
