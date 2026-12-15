// The app's language: Arabic or English. Decided once, before any screen draws, so every module
// that reads it (texts, dates, layout direction) agrees for the whole run. Changing it saves the
// choice and restarts the app.
import { getLocales } from 'expo-localization';
import * as SecureStore from 'expo-secure-store';
import * as Updates from 'expo-updates';
import { Platform } from 'react-native';

export type Lang = 'ar' | 'en';
const KEY = 'inzal.lang';

function readSaved(): Lang | null {
  try {
    const v = Platform.OS === 'web'
      ? (typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null)
      : SecureStore.getItem(KEY);
    return v === 'ar' || v === 'en' ? v : null;
  } catch { return null; }
}

const ARAB_REGIONS = new Set(['JO', 'SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'IQ', 'SY', 'LB', 'PS', 'EG', 'LY', 'TN', 'DZ', 'MA', 'SD', 'YE', 'MR', 'SO', 'DJ', 'KM']);

/**
 * The first language before the person picks one: Arabic when the phone is in Arabic or set to an
 * Arab country (many players there keep their phones in English), otherwise English.
 */
function fromDevice(): Lang {
  try {
    const locale = getLocales()[0];
    if (!locale) return 'ar';
    if (locale.languageCode === 'ar') return 'ar';
    return locale.regionCode && ARAB_REGIONS.has(locale.regionCode.toUpperCase()) ? 'ar' : 'en';
  } catch { return 'ar'; }
}

export const lang: Lang = readSaved() ?? fromDevice();
export const isEn = lang === 'en';
export const isRTL = !isEn;
/** Locale for dates and times; digits stay Latin in both languages. */
export const dateLocale = isEn ? 'en-GB' : 'ar-JO-u-nu-latn';

/** Saves the language and restarts the app in it. */
export async function setLanguage(next: Lang) {
  try {
    if (Platform.OS === 'web') localStorage.setItem(KEY, next);
    else SecureStore.setItem(KEY, next);
  } catch { /* the device refused to save; the app restarts in the same language */ }
  if (next === lang) return;
  if (Platform.OS === 'web') { globalThis.location?.reload(); return; }
  await Updates.reloadAsync().catch(() => undefined);
}
