import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

/**
 * Keeps the login session in the phone's keychain / keystore instead of plain app storage, so a
 * backup or a file dump of the app does not hand out a working session. Values are split into
 * chunks because Android's secure store is only reliable up to ~2 KB per entry.
 * Sessions saved by older builds in AsyncStorage are moved over on first read.
 */
const CHUNK = 1800;
const opts = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
// Secure store keys allow only letters, digits and ". - _".
const safe = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, '_');
const countKey = (key: string) => `${safe(key)}.n`;
const partKey = (key: string, i: number) => `${safe(key)}.${i}`;

async function readSecure(key: string): Promise<string | null> {
  const n = Number(await SecureStore.getItemAsync(countKey(key), opts));
  if (!n) return null;
  const parts: string[] = [];
  for (let i = 0; i < n; i++) {
    const part = await SecureStore.getItemAsync(partKey(key, i), opts);
    if (part === null) return null;
    parts.push(part);
  }
  return parts.join('');
}

async function removeSecure(key: string) {
  const n = Number(await SecureStore.getItemAsync(countKey(key), opts)) || 0;
  await SecureStore.deleteItemAsync(countKey(key), opts);
  for (let i = 0; i < n; i++) await SecureStore.deleteItemAsync(partKey(key, i), opts);
}

async function writeSecure(key: string, value: string) {
  await removeSecure(key);
  const n = Math.max(1, Math.ceil(value.length / CHUNK));
  for (let i = 0; i < n; i++) await SecureStore.setItemAsync(partKey(key, i), value.slice(i * CHUNK, (i + 1) * CHUNK), opts);
  // The count goes last: a half-written session reads as no session, never as a corrupt one.
  await SecureStore.setItemAsync(countKey(key), String(n), opts);
}

export const secureSessionStorage = {
  async getItem(key: string) {
    const value = await readSecure(key);
    if (value !== null) return value;
    const legacy = await AsyncStorage.getItem(key);
    if (legacy !== null) {
      await writeSecure(key, legacy);
      await AsyncStorage.removeItem(key);
    }
    return legacy;
  },
  setItem: (key: string, value: string) => writeSecure(key, value),
  async removeItem(key: string) {
    await removeSecure(key);
    await AsyncStorage.removeItem(key);
  },
};
