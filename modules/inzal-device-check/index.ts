import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

type InzalDeviceCheckModule = {
  generateTokenAsync?(): Promise<string | null>;
  attestAsync?(challengeBase64: string): Promise<string[]>;
};

// Missing on the web and in Expo Go; callers treat that as "no proof from this device".
const native = requireOptionalNativeModule<InzalDeviceCheckModule>('InzalDeviceCheck');

/** iPhone: a one-off Apple DeviceCheck token (base64), or null where DeviceCheck is unavailable. */
export async function generateDeviceCheckToken(): Promise<string | null> {
  if (Platform.OS !== 'ios' || !native?.generateTokenAsync) return null;
  try {
    return await native.generateTokenAsync();
  } catch {
    return null;
  }
}

/** Android: the hardware key attestation chain (base64 DER, leaf first) for the server's challenge. */
export async function androidAttestation(challengeBase64: string): Promise<string[]> {
  if (Platform.OS !== 'android' || !native?.attestAsync) return [];
  try {
    return await native.attestAsync(challengeBase64);
  } catch {
    return [];
  }
}
