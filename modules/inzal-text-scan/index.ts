import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

type InzalTextScanModule = { recognizeTextAsync?(uri: string): Promise<string[]> };

// Missing on the web, on Android and in builds made before this module existed: callers treat that as "could not read".
const native = requireOptionalNativeModule<InzalTextScanModule>('InzalTextScan');

/** The lines of text Apple Vision finds in a photo (local file or https URL). Empty when it cannot read it. */
export async function recognizeText(uri: string): Promise<string[]> {
  if (Platform.OS !== 'ios' || !native?.recognizeTextAsync) return [];
  try {
    return await native.recognizeTextAsync(uri);
  } catch {
    return [];
  }
}
