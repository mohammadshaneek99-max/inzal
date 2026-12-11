import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Chip, MenuRow, SignInPrompt, useNeedsSignIn } from '../../src/components/kit';
import { Card, Label, Num, Pill, Screen, ScreenHeader, Tap, money } from '../../src/components/ui';
import { Avatar } from '../../src/components/Avatar';
import { emptyWallet, fetchMyVerification, fetchWallet, type MyVerification } from '../../src/data/api';
import { ar } from '../../src/i18n/ar';
import { useAuth } from '../../src/lib/auth';
import { isLive } from '../../src/lib/supabase';
import { useQuery } from '../../src/lib/useQuery';
import { colors, space } from '../../src/theme';
import { currencies, useCurrency } from '../../src/lib/currency';
import { useNotifications } from '../../src/lib/notifications';

export default function MoreScreen() {
  const { code, setCode } = useCurrency();
  const { unread } = useNotifications();
  const { session, profile, signOut } = useAuth();
  const needsSignIn = useNeedsSignIn();
  const { data: wallet } = useQuery(() => fetchWallet(session?.user.id), emptyWallet, [session?.user.id]);
  const { data: verif } = useQuery(() => (session ? fetchMyVerification() : Promise.resolve(null)), null as MyVerification, [session?.user.id]);
  const isAdmin = !isLive || profile?.role === 'admin';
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
          <View style={{ alignItems: 'center' }}>
            <Num size={18} color={colors.gold}>{money(wallet.available)}</Num>
            <Label size={11} color={colors.muted}>{ar.home.myBalance}</Label>
          </View>
        </Card>
      )}

      {!needsSignIn && (
        <Card style={styles.group}>
          {hasStore
            ? <MenuRow icon="storefront" label={ar.more.myStore} tone="gold" onPress={() => router.push('/seller')} />
            : <MenuRow icon="storefront" label={ar.more.openStore} tone="gold" onPress={() => router.push('/apply')} />}
          {hasStore && <MenuRow icon="paper-plane" label="تيليجرام والمسودات" onPress={() => router.push('/seller/telegram')} />}
          <MenuRow icon="heart" label={ar.more.favorites} onPress={() => router.push(session ? '/favorites' : '/login')} />
          <MenuRow icon="cart" label="السلة" onPress={() => router.push('/cart')} />
          <MenuRow icon="logo-usd" label="حوّل رصيدك إلى شدات" tone="gold" onPress={() => router.push('/uc')} />
        </Card>
      )}
      {isAdmin && !needsSignIn && (
        <Card style={styles.group}>
          <MenuRow icon="speedometer" label={ar.more.admin} onPress={() => router.push('/admin')} />
        </Card>
      )}
      <Card style={[styles.group, { gap: space(2), paddingVertical: space(3) }]}>
        <Label size={15} weight="bold">عملة العرض</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {currencies.map((c) => <Chip key={c.code} label={`${c.label} (${c.symbol})`} active={code === c.code} onPress={() => setCode(c.code)} />)}
        </View>
        <Label size={12} color={colors.muted}>للعرض فقط: الرصيد والدفع بالدولار دائماً.</Label>
      </Card>
      {!needsSignIn && (
        <Card style={styles.group}>
          <MenuRow icon="person-circle" label="الملف الشخصي" onPress={() => router.push('/profile')} />
          <MenuRow icon="finger-print" label="توثيق الهوية" tone={verif?.status === 'approved' ? undefined : 'gold'}
            trailing={verif?.status === 'approved' ? 'موثّق ✓' : verif?.status === 'pending' ? 'قيد المراجعة' : 'غير موثّق'}
            onPress={() => router.push('/verify')} />
          <MenuRow icon="lock-closed" label="الأمان" onPress={() => router.push('/security')} />
          <MenuRow icon="notifications" label="الإشعارات" trailing={unread ? String(unread) : undefined} onPress={() => router.push('/notifications')} />
          <MenuRow icon="receipt" label="سجل المعاملات" onPress={() => router.push('/transactions')} />
          <MenuRow icon="gift" label="ادعُ أصدقاءك" tone="gold" onPress={() => router.push('/referral')} />
        </Card>
      )}
      <Card style={styles.group}>
        <MenuRow icon="business" label="كل المتاجر" onPress={() => router.push('/stores')} />
        <MenuRow icon="flash" label="عروض لفترة محدودة" onPress={() => router.push('/offers')} />
        <MenuRow icon="search" label="البحث" onPress={() => router.push('/search')} />
      </Card>
      <Card style={styles.group}>
        {!needsSignIn && <MenuRow icon="headset" label="تحدّث مع الدعم" tone="gold" onPress={() => router.push('/support')} />}
        <MenuRow icon="help-circle" label="مركز المساعدة" onPress={() => router.push('/help')} />
        <MenuRow icon="document-text" label={ar.more.terms} onPress={() => router.push('/legal/terms')} />
        <MenuRow icon="shield" label="سياسة الخصوصية" onPress={() => router.push('/legal/privacy')} />
        {!needsSignIn && (
          <MenuRow icon="log-out" label={ar.more.logout} tone="danger"
            onPress={async () => { await signOut(); router.replace('/login'); }} />
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: space(3), borderColor: colors.lineStrong },
  avatar: { width: 64, height: 64 },
  group: { marginTop: space(3), paddingVertical: space(1) },
});
