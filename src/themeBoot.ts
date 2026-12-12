// Applies the admin's colours before any screen is drawn. Styles are fixed when each file loads,
// so the colours are read synchronously from the device here, at the very start (see index.ts);
// a change from the panel shows from the next time the app opens.
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { colors } from './theme';

export const THEME_KEY = 'inzal.theme.v1';
export type ThemeColors = Partial<Record<'primary' | 'gold' | 'bg' | 'surface' | 'text' | 'success' | 'danger', string>>;
export const defaultTheme: Required<ThemeColors> = {
  primary: colors.primary, gold: colors.gold, bg: colors.bg, surface: colors.surface, text: colors.text,
  success: colors.success, danger: colors.danger,
};

const HEX = /^#[0-9A-Fa-f]{6}$/;
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgba = (h: string, a: number) => `rgba(${rgb(h).join(', ')}, ${a})`;
const shade = (h: string, f: number) => `#${rgb(h).map((c) => Math.max(0, Math.min(255, Math.round(f < 0 ? c * (1 + f) : c + (255 - c) * f))).toString(16).padStart(2, '0')).join('')}`;
const light = (h: string) => { const [r, g, b] = rgb(h); return 0.299 * r + 0.587 * g + 0.114 * b > 150; };

export function readSavedTheme(): ThemeColors {
  try {
    const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(THEME_KEY) : SecureStore.getItem(THEME_KEY);
    return raw ? (JSON.parse(raw) as ThemeColors) : {};
  } catch { return {}; }
}
export function saveTheme(t: ThemeColors) {
  const raw = JSON.stringify(t);
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(THEME_KEY, raw);
    else SecureStore.setItem(THEME_KEY, raw);
  } catch { /* the colours just stay as they are */ }
}

/** Writes the colours (and the shades made from them) into the shared colour table. */
export function applyTheme(t: ThemeColors) {
  const c = colors as unknown as Record<string, string>;
  const ok = (k: keyof ThemeColors) => (t[k] && HEX.test(t[k]!) ? t[k]! : null);
  const p = ok('primary');
  if (p) {
    c.primary = p; c.primaryBright = p; c.primaryPressed = shade(p, -0.12); c.primarySoft = rgba(p, 0.14);
    c.onPrimary = light(p) ? '#14110A' : '#FFFFFF';
  }
  const g = ok('gold'); if (g) { c.gold = g; c.goldSoft = rgba(g, 0.12); }
  const bg = ok('bg'); if (bg) { c.bg = bg; c.bgTop = bg; c.tabBar = shade(bg, 0.02); c.scrim = rgba(bg, 0.6); }
  const s = ok('surface');
  if (s) { c.surface = s; c.surfaceRaised = shade(s, 0.05); c.surfaceHigh = shade(s, 0.1); c.line = shade(s, 0.08); c.lineStrong = shade(s, 0.16); }
  const tx = ok('text'); if (tx) c.text = tx;
  const ok2 = ok('success'); if (ok2) { c.success = ok2; c.successSoft = rgba(ok2, 0.14); }
  const d = ok('danger'); if (d) { c.danger = d; c.dangerSoft = rgba(d, 0.14); }
}

applyTheme(readSavedTheme());
