import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { Platform } from 'react-native';
import { supabase } from './supabase';
import { lang } from './lang';

// iOS push straight to APNs: the app hands its device token to the server, which pushes every
// in-app notification through the push-send edge function. Nothing here runs on Android or web.
const enabled = Platform.OS === 'ios';
const TOKEN_KEY = 'inzal.pushToken';
const ASKED_KEY = 'inzal.pushAsked.v1';

if (enabled) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: true }),
  });
}

async function register() {
  if (!supabase) return;
  const { data } = await Notifications.getDevicePushTokenAsync();
  const token = String(data ?? '').toLowerCase();
  if (!/^[0-9a-f]{64,200}$/.test(token)) return;
  const { error } = await supabase.rpc('register_push_token', { p_token: token, p_env: __DEV__ ? 'sandbox' : 'production' });
  if (error) return;
  await AsyncStorage.setItem(TOKEN_KEY, token);
  // Lock-screen texts come in the language the app is shown in.
  await supabase.rpc('set_push_token_lang', { p_token: token, p_lang: lang }).then(() => undefined, () => undefined);
}

/** Refreshes the token if the person already allowed notifications. Never shows a prompt. */
export async function syncPushToken() {
  if (!enabled) return;
  try {
    const perm = await Notifications.getPermissionsAsync();
    if (perm.granted || perm.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) await register();
  } catch { /* push is best effort */ }
}

/**
 * Asks for permission once, at a moment where it makes sense (after signing in or after the
 * first order), never on app launch. Later calls only refresh the token.
 */
export async function askPushOnce() {
  if (!enabled) return;
  try {
    const perm = await Notifications.getPermissionsAsync();
    if (perm.granted) { await register(); return; }
    if (!perm.canAskAgain || (await AsyncStorage.getItem(ASKED_KEY))) return;
    await AsyncStorage.setItem(ASKED_KEY, '1');
    const res = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: true } });
    if (res.granted) await register();
  } catch { /* push is best effort */ }
}

/** Called before signing out, while the session can still delete its own token. */
export async function forgetPushToken() {
  if (!enabled || !supabase) return;
  try {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (token) await supabase.rpc('unregister_push_token', { p_token: token });
    await AsyncStorage.removeItem(TOKEN_KEY);
    await Notifications.setBadgeCountAsync(0);
  } catch { /* best effort */ }
}

export async function clearBadge() {
  if (enabled) await Notifications.setBadgeCountAsync(0).catch(() => undefined);
}

function openFrom(response: Notifications.NotificationResponse | null) {
  const href = response?.notification.request.content.data?.href;
  if (typeof href === 'string' && href.startsWith('/')) router.push(href as never);
}

/** Opens the screen a tapped push points to, including the push that launched the app. */
export function listenForPushTaps(): () => void {
  if (!enabled) return () => {};
  Notifications.getLastNotificationResponseAsync().then(openFrom).catch(() => undefined);
  const sub = Notifications.addNotificationResponseReceivedListener(openFrom);
  return () => sub.remove();
}
