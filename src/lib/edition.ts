import { Platform } from 'react-native';

/**
 * The App Store edition: the iPhone app has no buying, selling, wallet or payments (App Store
 * Guideline 3.1.1: goods for another game can't be traded inside an iOS app). Trading happens on
 * the web version. This is decided by the platform at build time and is never read from the
 * server, settings or storage, and no update may switch trading back on for iOS (Guideline 2.3.1).
 */
export const STORE_EDITION = Platform.OS === 'ios';

/** Screens that only exist for trading; the iOS app sends links to them home. */
export const tradeOnlyRoutes = [
  '/cart', '/topup', '/withdraw', '/transactions', '/apply', '/join-store', '/referral', '/uc', '/wallet', '/seller', '/offers',
];
export const isTradeOnlyPath = (path: string) =>
  tradeOnlyRoutes.some((r) => path === r || path.startsWith(`${r}/`));

/**
 * Sections the iPhone app shows: cosmetic items (cars, X-suits, Metro gear). UC is a currency,
 * accounts are sold against PUBG's terms, and rank or popularity pushing and the services
 * section manipulate standing in another service (App Store 3.2.2(vii)), so those stay off iOS.
 * A section the admin adds later stays off iOS too until it is listed here in a new build.
 */
export const iosSections = ['cars', 'xsuits', 'x-suits', 'metro'];
export const sectionOnIos = (keyOrSlug: string | null | undefined) =>
  !STORE_EDITION || (!!keyOrSlug && iosSections.includes(keyOrSlug));
