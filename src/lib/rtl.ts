import { I18nManager, Platform } from 'react-native';

// The app is Arabic-only and the native layout is forced right-to-left (expo-localization
// `forcesRTL` in app.json), so rows already flow from the right on their own.
//
// Text alignment is where the platforms disagree. In React Native 0.88:
// - iOS (Fabric) never swaps 'left'/'right', maps 'start' to natural alignment (the right
//   edge in RTL) but maps 'end' to the physical right edge.
// - Android swaps 'left'/'right' in RTL and resolves 'start'/'end' correctly.
// - The web follows CSS: 'start'/'end' follow dir="rtl", 'left'/'right' are physical.
// So 'start' is safe everywhere, and the reading end needs a per-platform value.

/** Aligns text to the reading start (the right edge in Arabic). */
export const textStart = 'start' as const;
/** Aligns text to the reading end (the left edge in Arabic). */
export const textEnd: 'left' | 'right' = Platform.OS === 'android' && I18nManager.isRTL ? 'right' : 'left';

export type TextSide = 'start' | 'center' | 'end';
export const textAlignFor = (side: TextSide) => (side === 'center' ? 'center' : side === 'start' ? textStart : textEnd);

/**
 * Crypto (USDT) top-up and withdrawal are hidden in the iPhone app: App Store rule 3.1.5 lets only
 * apps published by an organization (not an individual developer account) handle crypto. The web
 * version and Android keep them.
 */
export const cryptoAllowed = Platform.OS !== 'ios';
