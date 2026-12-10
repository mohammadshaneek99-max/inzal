import * as AppleAuthentication from 'expo-apple-authentication';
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

// Apple returns the name only on the very first sign-in, so it is saved to the profile right away.
export async function signInWithApple(): Promise<SocialResult> {
  if (!supabase) throw new Error('offline');
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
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

  const { data, error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken });
  if (error) throw error;

  const fullName = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ').trim();
  if (fullName.length >= 2 && data.user) {
    await supabase.from('profiles').update({ display_name: fullName.slice(0, 40) }).eq('id', data.user.id);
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
