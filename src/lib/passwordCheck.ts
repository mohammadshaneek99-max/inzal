import * as Crypto from 'expo-crypto';

/**
 * Checks a new password against the HaveIBeenPwned list of leaked passwords using k-anonymity:
 * only the first 5 characters of its SHA-1 hash leave the phone, never the password.
 * Returns true when the password appears in known breaches. Network problems never block the user.
 */
export async function isLeakedPassword(password: string): Promise<boolean> {
  try {
    const hash = (await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA1, password)).toUpperCase();
    const prefix = hash.slice(0, 5);
    const suffix = hash.slice(5);
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, { headers: { 'Add-Padding': 'true' } });
    if (!res.ok) return false;
    const body = await res.text();
    return body.split('\n').some((line) => {
      const [s, count] = line.trim().split(':');
      return s === suffix && Number(count) > 0;
    });
  } catch {
    return false;
  }
}

/** Basic strength rule shared by sign-up and password change: 8+ characters with a letter and a digit. */
export function passwordTooWeak(password: string): boolean {
  return password.length < 8 || !/[A-Za-z؀-ۿ]/.test(password) || !/\d/.test(password);
}

export const LEAKED_PASSWORD_TEXT = 'كلمة المرور هذه وردت في تسريبات قديمة ومعروفة للمخترقين. اختر كلمة مرور أخرى.';
export const WEAK_PASSWORD_TEXT = 'كلمة المرور يجب ألا تقل عن 8 أحرف وأن تضم حروفاً وأرقاماً.';
