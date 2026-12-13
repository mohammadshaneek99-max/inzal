import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import { supabase } from './supabase';

export type SocialResult = 'ok' | 'cancelled';

export async function appleAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

/** A fresh random nonce: Apple signs its hash into the token, Supabase checks it against the raw value. */
async function makeNonce(): Promise<{ raw: string; hashed: string }> {
  const raw = Array.from(Crypto.getRandomBytes(32), (b) => b.toString(16).padStart(2, '0')).join('');
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, raw);
  return { raw, hashed };
}

// Apple returns the name only on the very first sign-in, so it is saved to the profile right away.
// The nonce ties the token to this sign-in attempt, so a stolen token cannot be replayed.
export async function signInWithApple(): Promise<SocialResult> {
  if (!supabase) throw new Error('offline');
  const nonce = await makeNonce();
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      nonce: nonce.hashed,
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });
  } catch (e) {
    if ((e as { code?: string })?.code === 'ERR_REQUEST_CANCELED') return 'cancelled';
    throw e;
  }
  if (!credential.identityToken) throw new Error('apple_no_token');

  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'apple', token: credential.identityToken, nonce: nonce.raw,
  });
  if (error) throw error;

  const fullName = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ').trim();
  if (fullName.length >= 2 && data.user) {
    await supabase.from('profiles').update({ display_name: fullName.slice(0, 40) }).eq('id', data.user.id);
  }

  // Hand Apple's one-time code to the server so it can store a refresh token. On account
  // deletion the server revokes it (Apple App Review Guideline 5.1.1(v)). Non-fatal: the
  // sign-in has already succeeded, so a failure here must not block the user.
  if (credential.authorizationCode) {
    try {
      await supabase.functions.invoke('apple-auth', {
        body: { action: 'link', code: credential.authorizationCode },
      });
    } catch {
      // ignore
    }
  }
  return 'ok';
}

const googleIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '';
const googleWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '';

export function googleAvailable(): boolean {
  return Platform.OS !== 'web' && Boolean(googleIosClientId && googleWebClientId);
}

// Loaded lazily so the web build never touches the native module.
function googleModule() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('@react-native-google-signin/google-signin') as typeof import('@react-native-google-signin/google-signin');
}

let googleConfigured = false;

// The ID token is minted for the web client ID, which is the audience Supabase verifies.
export async function signInWithGoogle(): Promise<SocialResult> {
  if (!supabase) throw new Error('offline');
  const { GoogleSignin, isSuccessResponse, isErrorWithCode, statusCodes } = googleModule();
  if (!googleConfigured) {
    GoogleSignin.configure({ iosClientId: googleIosClientId, webClientId: googleWebClientId });
    googleConfigured = true;
  }
  try {
    if (Platform.OS === 'android') await GoogleSignin.hasPlayServices();
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return 'cancelled';
    const token = response.data.idToken;
    if (!token) throw new Error('google_no_token');
    const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token });
    if (error) throw error;
    return 'ok';
  } catch (e) {
    if (isErrorWithCode(e) && (e.code === statusCodes.SIGN_IN_CANCELLED || e.code === statusCodes.IN_PROGRESS)) {
      return 'cancelled';
    }
    throw e;
  }
}
