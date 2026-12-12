import { Inter_700Bold } from '@expo-google-fonts/inter';
import { IBMPlexSansArabic_400Regular, IBMPlexSansArabic_600SemiBold, IBMPlexSansArabic_700Bold, useFonts } from '@expo-google-fonts/ibm-plex-sans-arabic';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { I18nManager, Platform, View } from 'react-native';
import { AuthProvider, useAuth } from '../src/lib/auth';
import { CartProvider } from '../src/lib/cart';
import { CurrencyProvider } from '../src/lib/currency';
import { NotificationsProvider } from '../src/lib/notifications';
import { AppLockProvider } from '../src/lib/appLock';
import { DeviceGate } from '../src/lib/deviceGate';
import { colors } from '../src/theme';
import { OpeningSplash } from '../src/components/OpeningSplash';
import { UpdateBar } from '../src/components/UpdateBar';
import { PlayerGate } from '../src/components/PlayerSetup';

// Keep the native (black) splash up until the fonts are in, then the animated one takes over.
SplashScreen.preventAutoHideAsync().catch(() => {});

// Arabic first: right-to-left everywhere. The real switch is native (expo-localization
// `forcesRTL` in app.json), so the very first launch is already RTL. This JS call is only a
// fallback for builds without that native setting (such as Expo Go), where it applies from
// the next launch.
if (Platform.OS !== 'web' && !I18nManager.isRTL) {
  I18nManager.allowRTL(true);
  I18nManager.forceRTL(true);
}

/**
 * Holds the screens back until the saved sign-in is restored. Without it, a fresh start (above all
 * right after an update) showed a few seconds of an empty guest app: zero balance, "unavailable" methods.
 */
function AuthGate({ children }: { children: React.ReactNode }) {
  const { ready } = useAuth();
  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  return <>{children}</>;
}

export default function RootLayout() {
  const [loaded] = useFonts({ IBMPlexSansArabic_400Regular, IBMPlexSansArabic_600SemiBold, IBMPlexSansArabic_700Bold, Inter_700Bold });

  useEffect(() => {
    if (Platform.OS === 'web') {
      document.documentElement.dir = 'rtl';
      document.documentElement.lang = 'ar';
      document.body.style.backgroundColor = colors.bg;
    }
  }, []);

  useEffect(() => { if (loaded) SplashScreen.hideAsync().catch(() => {}); }, [loaded]);

  if (!loaded) return <View style={{ flex: 1, backgroundColor: '#000' }} />;

  return (
    <AuthProvider>
      <AuthGate>
      <DeviceGate>
      <CurrencyProvider>
      <CartProvider>
      <NotificationsProvider>
      <AppLockProvider>
      <StatusBar style="light" />
      <PlayerGate>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'default' }} />
      </PlayerGate>
      </AppLockProvider>
      <UpdateBar />
      <OpeningSplash />
      </NotificationsProvider>
      </CartProvider>
      </CurrencyProvider>
      </DeviceGate>
      </AuthGate>
    </AuthProvider>
  );
}
