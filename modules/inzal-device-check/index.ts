import { requireOptionalNativeModule } from 'expo';

type InzalDeviceCheckModule = { generateTokenAsync(): Promise<string | null> };

// Missing on the web and in Expo Go; callers treat that as "no DeviceCheck token".
const native = requireOptionalNativeModule<InzalDeviceCheckModule>('InzalDeviceCheck');

/** A one-off Apple DeviceCheck token (base64), or null where DeviceCheck is unavailable. */
export async function generateDeviceCheckToken(): Promise<string | null> {
  if (!native) return null;
  try {
    return await native.generateTokenAsync();
  } catch {
    return null;
  }
}
