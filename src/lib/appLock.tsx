import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Label } from '../components/ui';
import { colors, radius, space } from '../theme';

// Optional Face ID / fingerprint lock. When on, the app asks for it on launch and after it
// has been in the background for more than 30 seconds. The setting lives on the device.
const KEY = 'inzal.appLock';
const GRACE_MS = 30_000;

type State = { enabled: boolean; available: boolean; setEnabled: (v: boolean) => Promise<boolean> };
const Ctx = createContext<State>({ enabled: false, available: false, setEnabled: async () => false });

async function verify(prompt: string) {
  const res = await LocalAuthentication.authenticateAsync({ promptMessage: prompt, cancelLabel: 'إلغاء', disableDeviceFallback: false });
  return res.success;
}

export function AppLockProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabledState] = useState(false);
  const [available, setAvailable] = useState(false);
  const [locked, setLocked] = useState(false);
  const leftAt = useRef<number | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    (async () => {
      const ok = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
      setAvailable(ok);
      const on = (await AsyncStorage.getItem(KEY)) === '1';
      setEnabledState(on && ok);
      if (on && ok) setLocked(true);
    })().catch(() => {});
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') leftAt.current = Date.now();
      if (s === 'active' && enabled && leftAt.current && Date.now() - leftAt.current > GRACE_MS) setLocked(true);
    });
    return () => sub.remove();
  }, [enabled]);

  const unlock = useCallback(async () => { if (await verify('افتح إنزال')) setLocked(false); }, []);
  useEffect(() => { if (locked) unlock(); }, [locked, unlock]);

  const setEnabled = useCallback(async (v: boolean) => {
    // Turning it on or off both need the owner's face or finger.
    if (!(await verify(v ? 'فعّل قفل التطبيق' : 'وقّف قفل التطبيق'))) return false;
    await AsyncStorage.setItem(KEY, v ? '1' : '0');
    setEnabledState(v);
    return true;
  }, []);

  return (
    <Ctx.Provider value={{ enabled, available, setEnabled }}>
      {children}
      {locked && (
        <View style={styles.cover} accessibilityViewIsModal>
          <Ionicons name="lock-closed" size={48} color={colors.gold} />
          <Label size={18} weight="heavy" align="center">إنزال مقفول</Label>
          <Pressable accessibilityRole="button" onPress={unlock} style={styles.btn}>
            <Ionicons name="finger-print" size={22} color={colors.onPrimary} />
            <Label size={16} weight="heavy" color={colors.onPrimary}>افتح</Label>
          </Pressable>
        </View>
      )}
    </Ctx.Provider>
  );
}

export const useAppLock = () => useContext(Ctx);

const styles = StyleSheet.create({
  cover: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: space(4), zIndex: 1000 },
  btn: { flexDirection: 'row', alignItems: 'center', gap: space(2), backgroundColor: colors.primary, paddingHorizontal: space(8), height: 50, borderRadius: radius.md },
});
