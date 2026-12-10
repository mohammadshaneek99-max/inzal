import { BarlowCondensed_900Black } from '@expo-google-fonts/barlow-condensed';
import { Inter_700Bold } from '@expo-google-fonts/inter';
import { Tajawal_500Medium, Tajawal_700Bold, Tajawal_800ExtraBold, useFonts } from '@expo-google-fonts/tajawal';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { I18nManager, Platform, View } from 'react-native';
import { AuthProvider } from '../src/lib/auth';
import { CartProvider } from '../src/lib/cart';
import { CurrencyProvider } from '../src/lib/currency';
import { NotificationsProvider } from '../src/lib/notifications';
import { AppLockProvider } from '../src/lib/appLock';
import { colors } from '../src/theme';

// Arabic first: right-to-left everywhere. The real switch is native (expo-localization
// `forcesRTL` in app.json), so the very first launch is already RTL. This JS call is only a
// fallback for builds without that native setting (such as Expo Go), where it applies from
// the next launch.
if (Platform.OS !== 'web' && !I18nManager.isRTL) {
  I18nManager.allowRTL(true);
  I18nManager.forceRTL(true);
}

export default function RootLayout() {
  const [loaded] = useFonts({ Tajawal_500Medium, Tajawal_700Bold, Tajawal_800ExtraBold, Inter_700Bold, BarlowCondensed_900Black });

  useEffect(() => {
    if (Platform.OS === 'web') {
      document.documentElement.dir = 'rtl';
      document.documentElement.lang = 'ar';
      document.body.style.backgroundColor = colors.bg;
    }
  }, []);

  if (!loaded) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  return (
    <AuthProvider>
      <CurrencyProvider>
      <CartProvider>
      <NotificationsProvider>
      <AppLockProvider>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'default' }} />
      </AppLockProvider>
      </NotificationsProvider>
      </CartProvider>
      </CurrencyProvider>
    </AuthProvider>
  );
}
