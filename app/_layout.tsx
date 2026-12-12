import { Inter_700Bold } from '@expo-google-fonts/inter';
import { IBMPlexSansArabic_400Regular, IBMPlexSansArabic_600SemiBold, IBMPlexSansArabic_700Bold, useFonts } from '@expo-google-fonts/ibm-plex-sans-arabic';
import { router, Stack, usePathname, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { I18nManager, Platform, Pressable, Text, View } from 'react-native';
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
import { loadTexts } from '../src/lib/texts';
import { fetchSiteConfig } from '../src/lib/siteConfig';
import { readSavedTheme, saveTheme, type ThemeColors } from '../src/themeBoot';
import * as Updates from 'expo-updates';
import { supabase } from '../src/lib/supabase';

/** Records a screen crash (error text and where in the code), so it can be fixed without guessing. */
async function reportCrash(error: Error | undefined, screen: string | null) {
  try {
    if (!supabase || !error) return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    await supabase.from('client_errors').insert({
      screen: (screen ?? '').slice(0, 200), message: String(error.message ?? error).slice(0, 600),
      stack: String(error.stack ?? '').slice(0, 3000), platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web',
      app_version: String(Updates.updateId ?? 'embedded').slice(0, 60),
    });
  } catch { /* reporting must never break the error screen */ }
}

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
/**
 * The web version is for Android and computers until the Android app is on Google Play.
 * On an iPhone or iPad the person is sent to the App Store app instead.
 */
function isAppleMobileWeb(): boolean {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1);
}

function IosWebNotice() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 }}>
      <Text style={{ color: colors.gold, fontSize: 30, fontWeight: '700' }}>إنزال</Text>
      <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700', textAlign: 'center' }}>على الآيفون، استخدم تطبيق إنزال</Text>
      <Text style={{ color: colors.textSoft, fontSize: 15, textAlign: 'center', lineHeight: 24 }}>
        نسخة الموقع مخصّصة لأجهزة أندرويد والحاسوب. على الآيفون والآيباد حمّل تطبيق «إنزال - وصلك مضمون» من App Store، فهو أسرع وأكثر أماناً لمحفظتك.
      </Text>
    </View>
  );
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const { ready } = useAuth();
  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  return <>{children}</>;
}

/**
 * Safety net: if any screen throws while drawing, the person sees this instead of a white screen or a
 * closed app, and can try again or go home. Plain React Native only, so it still works when a
 * provider above it is what failed. The error text itself is never shown (it may hold internal detail).
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const screen = usePathname();
  useEffect(() => { console.error('screen_error', error?.message); reportCrash(error, screen); }, [error, screen]);
  const btn = { paddingVertical: 14, paddingHorizontal: 28, borderRadius: 999, alignItems: 'center' as const, minWidth: 200 };
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 }}>
      <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700', textAlign: 'center' }}>حدث خلل في هذه الشاشة</Text>
      <Text style={{ color: colors.textSoft, fontSize: 14, textAlign: 'center', lineHeight: 22 }}>
        لم يتأثر رصيدك ولا طلباتك. أعد المحاولة، وإن تكرر الخلل فارجع إلى الرئيسية وراسل الدعم.
      </Text>
      <Pressable accessibilityRole="button" onPress={retry} style={[btn, { backgroundColor: colors.gold }]}>
        <Text style={{ color: '#000', fontSize: 15, fontWeight: '700' }}>أعد المحاولة</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => { try { router.replace('/'); } catch { /* still on the error screen */ } retry(); }}
        style={[btn, { borderWidth: 1, borderColor: colors.line }]}>
        <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>الرئيسية</Text>
      </Pressable>
    </View>
  );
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
  // The admin's wording for texts, from the device first and then the server.
  useEffect(() => { loadTexts(); }, []);
  // The admin's colours: stored on the device now, shown from the next opening (see src/themeBoot.ts).
  useEffect(() => {
    fetchSiteConfig<ThemeColors>('theme').then((t) => {
      if (JSON.stringify(t ?? {}) !== JSON.stringify(readSavedTheme())) saveTheme(t ?? {});
    }).catch(() => undefined);
  }, []);

  if (!loaded) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  if (isAppleMobileWeb()) return <IosWebNotice />;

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
