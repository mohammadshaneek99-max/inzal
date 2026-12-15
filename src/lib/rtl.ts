import { I18nManager, Platform } from 'react-native';
import { isEn } from './lang';

// The app is Arabic first and the native layout is forced right-to-left (expo-localization
// `forcesRTL` in app.json), so rows already flow from the right on their own.
//
// Text alignment is where the platforms disagree. In React Native 0.88:
// - iOS (Fabric) never swaps 'left'/'right', maps 'start' to natural alignment (the right
//   edge in RTL) but maps 'end' to the physical right edge.
// - Android swaps 'left'/'right' in RTL and resolves 'start'/'end' correctly.
// - The web follows CSS: 'start'/'end' follow dir="rtl", 'left'/'right' are physical.
// So 'start' is safe everywhere, and the reading end needs a per-platform value.

//
// In English the native layout stays right-to-left (it is fixed in the build) and the screens are
// flipped by the root view's `direction: 'ltr'`, so the alignment is given as a physical side:
// left on iOS and the web, and the swapped value on Android, which mirrors 'left'/'right' itself.

const androidSwaps = Platform.OS === 'android' && I18nManager.isRTL;
/** Aligns text to the reading start (the right edge in Arabic, the left in English). */
export const textStart: 'start' | 'left' | 'right' = isEn ? (androidSwaps ? 'right' : 'left') : 'start';
/** Aligns text to the reading end (the left edge in Arabic, the right in English). */
export const textEnd: 'left' | 'right' = isEn ? (androidSwaps ? 'left' : 'right') : (androidSwaps ? 'right' : 'left');

/** Icons that point along the reading direction, mirrored for English. */
export function dirIcon<T extends string>(name: T): T {
  if (!isEn) return name;
  if (name.includes('-back')) return name.replace('-back', '-forward') as T;
  if (name.includes('-forward')) return name.replace('-forward', '-back') as T;
  return name;
}

export type TextSide = 'start' | 'center' | 'end';
export const textAlignFor = (side: TextSide) => (side === 'center' ? 'center' : side === 'start' ? textStart : textEnd);

/**
 * Crypto (USDT) top-up and withdrawal are hidden in the iPhone app: App Store rule 3.1.5 lets only
 * apps published by an organization (not an individual developer account) handle crypto. The web
 * version and Android keep them.
 */
export const cryptoAllowed = Platform.OS !== 'ios';
