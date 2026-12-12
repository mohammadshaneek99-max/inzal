import { Ionicons } from '@expo/vector-icons';
import * as Application from 'expo-application';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { androidAttestation, generateDeviceCheckToken } from '../../modules/inzal-device-check';
import { Label } from '../components/ui';
import { colors, space } from '../theme';
import { useAuth } from './auth';
import { supabase } from './supabase';

const INSTALL_KEY = 'inzal.install.v1';

/**
 * iPhone: a random ID kept in the keychain for this device only (not synced through iCloud), so it
 * survives deleting and reinstalling the app. Android: the Android ID. Only its hash leaves the phone.
 */
async function installId(): Promise<string> {
  if (Platform.OS === 'android') {
    // Stays the same across reinstalls; changes only on a factory reset.
    const androidId = Application.getAndroidId();
    if (androidId) return `android:${androidId}`;
  }
  if (Platform.OS === 'web') {
    try {
      const existing = window.localStorage.getItem(INSTALL_KEY);
      if (existing) return existing;
      const fresh = Crypto.randomUUID();
      window.localStorage.setItem(INSTALL_KEY, fresh);
      return fresh;
    } catch {
      return Crypto.randomUUID();
    }
  }
  const opts = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
  const existing = await SecureStore.getItemAsync(INSTALL_KEY, opts);
  if (existing) return existing;
  const fresh = Array.from(Crypto.getRandomBytes(32), (b) => b.toString(16).padStart(2, '0')).join('');
  await SecureStore.setItemAsync(INSTALL_KEY, fresh, opts);
  return fresh;
}

async function deviceHash(): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `inzal-device:${await installId()}`);
}

/**
 * Asks the server whether this device is banned, and records it against the signed-in account.
 * Also lets the server check Apple DeviceCheck, which remembers a banned device even after the
 * phone is erased. Network failures never lock anyone out.
 */
// Whether the server counts this device for selling and Metro (a verified phone, or the web while the owner allows it).
let trustedNow = false;
const trustListeners = new Set<(v: boolean) => void>();
function setTrusted(v: boolean) { trustedNow = v; trustListeners.forEach((f) => f(v)); }
export function useDeviceTrusted(): boolean {
  const [v, setV] = useState(trustedNow);
  useEffect(() => { trustListeners.add(setV); setV(trustedNow); return () => { trustListeners.delete(setV); }; }, []);
  return v;
}

async function checkDevice(): Promise<boolean> {
  if (!supabase) return false;
  const hash = await deviceHash();
  const [{ data }, apple] = await Promise.all([
    supabase.rpc('device_gate', { p_device_hash: hash, p_platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web' }),
    generateDeviceCheckToken().then((token) => (token
      ? supabase!.functions.invoke('device-check', { body: { device_hash: hash, token } }).then((r) => r.data).catch(() => null)
      : null)),
  ]);
  const gate = data as { banned?: boolean; trusted?: boolean } | null;
  setTrusted(!!gate?.trusted);
  if (gate && !gate.banned && !gate.trusted) await attestAndroid(hash);
  return Boolean(gate?.banned || (apple as { banned?: boolean } | null)?.banned);
}

/**
 * Android: proves to the server, with a key made inside the phone's secure hardware, that this is a
 * real locked phone running the genuine app. Selling and Metro Royale need it (iPhones prove the same
 * through Apple DeviceCheck). Signed-in users only; failures just leave the device untrusted.
 */
async function attestAndroid(hash: string): Promise<void> {
  if (Platform.OS !== 'android' || !supabase) return;
  const { data: nonce } = await supabase.rpc('android_attest_challenge', { p_device_hash: hash });
  if (typeof nonce !== 'string') return;
  const chain = await androidAttestation(nonce);
  if (chain.length === 0) return;
  await supabase.functions.invoke('android-attest', { body: { device_hash: hash, nonce, chain } }).catch(() => null);
}

/** Blocks the whole app on a device that belongs to a banned scammer. Only an admin can lift it. */
export function DeviceGate({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [banned, setBanned] = useState(false);
  const uid = session?.user.id;

  useEffect(() => {
    let alive = true;
    checkDevice().then((b) => { if (alive) setBanned(b); }).catch(() => {});
    return () => { alive = false; };
  }, [uid]);

  if (!banned) return <>{children}</>;
  return (
    <View style={styles.wrap} accessibilityRole="alert">
      <Ionicons name="ban" size={64} color={colors.danger} />
      <Label size={20} weight="heavy" align="center">هذا الجهاز محظور من إنزال</Label>
      <Label size={14} color={colors.textSoft} align="center">
        حُظر الجهاز بسبب الاحتيال على مستخدمين. إن رأيت أن في ذلك خطأ فتواصل مع دعم إنزال ليراجع الأمر.
      </Label>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: space(3), padding: space(8) },
});
