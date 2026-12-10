import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { MenuRow, SignInPrompt, useNeedsSignIn } from '../../src/components/kit';
import { Card, Label, Num, Pill, Screen, ScreenHeader, money } from '../../src/components/ui';
import { fetchWallet } from '../../src/data/api';
import * as mock from '../../src/data/mock';
import { ar } from '../../src/i18n/ar';
import { useAuth } from '../../src/lib/auth';
import { isLive } from '../../src/lib/supabase';
import { useQuery } from '../../src/lib/useQuery';
import { colors, space } from '../../src/theme';

export default function MoreScreen() {
  const { session, profile, signOut } = useAuth();
  const needsSignIn = useNeedsSignIn();
  const { data: wallet } = useQuery(() => fetchWallet(session?.user.id), { ...mock.wallet, pending: 0, withdrawing: 0 }, [session?.user.id]);
  const isAdmin = !isLive || profile?.role === 'admin';
  const hasStore = !isLive || !!profile?.store_id;
  const year = profile ? new Date(profile.created_at).getFullYear() : 2026;

  return (
    <Screen>
      <ScreenHeader title={ar.more.title} back={false} />
      {needsSignIn ? <SignInPrompt text="سجّل دخولك عشان تشوف حسابك" /> : (
        <Card glow style={styles.profile}>
          <Image source={require('../../assets/x/n_accounts.png')} style={styles.avatar} contentFit="contain" />
          <View style={{ flex: 1, gap: 4 }}>
            <Label size={18} weight="heavy">{profile?.display_name ?? 'محمد'}</Label>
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
          <MenuRow icon="heart" label={ar.more.favorites} />
        </Card>
      )}
      {isAdmin && !needsSignIn && (
        <Card style={styles.group}>
          <MenuRow icon="speedometer" label={ar.more.admin} onPress={() => router.push('/admin')} />
        </Card>
      )}
      <Card style={styles.group}>
        <MenuRow icon="document-text" label={ar.more.terms} />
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
