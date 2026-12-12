import { recognizeText } from '../../modules/inzal-text-scan';

const arabicDigits = '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';
const toLatinDigits = (s: string) => s.replace(/[٠-٩۰-۹]/g, (d) => String(arabicDigits.indexOf(d) % 10));

/** A game ID is 9 to 12 digits in a row (the same rule the server uses for text). */
export function findGameId(text: string): string | null {
  const m = toLatinDigits(text).match(/(?<!\d)[1-9]\d{8,11}(?!\d)/);
  return m ? m[0] : null;
}

/**
 * Checks listing photos for a visible game ID, on the device. Returns the position (from 1) of the
 * first photo that shows one, or 0 when none does. Showing an ID lets people deal outside the app.
 */
export async function firstPhotoWithGameId(uris: string[]): Promise<number> {
  for (let i = 0; i < uris.length; i++) {
    const lines = await recognizeText(uris[i]);
    if (lines.some((l) => findGameId(l))) return i + 1;
  }
  return 0;
}
