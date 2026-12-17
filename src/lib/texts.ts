// The admin's text replacements, applied to every text the app draws (see Label). Kept on the
// device so a phone that opens offline still shows the admin's wording.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { isLive, supabase } from './supabase';
import { addTranslations, translate, unbranded } from './i18n';
import { STORE_EDITION } from './edition';
import { isEn } from './lang';

export type TextOverride = { id: string; from: string; to: string; whole: boolean };

const CACHE = 'inzal.texts.v1';
let whole = new Map<string, string>();
let words: [string, string][] = [];
let version = 0;
const listeners = new Set<() => void>();

function apply(list: TextOverride[]) {
  whole = new Map(list.filter((o) => o.whole).map((o) => [o.from, o.to]));
  // Longer words first, so «شدات مجانية» is replaced before «شدات».
  words = list.filter((o) => !o.whole).map((o) => [o.from, o.to] as [string, string]).sort((a, b) => b[0].length - a[0].length);
  version += 1;
  listeners.forEach((l) => l());
}

/** The text as the admin wants it shown. */
export function t(s: string): string {
  const out = reworded(s);
  return STORE_EDITION && !isEn ? unbranded(out) : out;
}

function reworded(s: string): string {
  // The admin's replacements are Arabic wording; in English the dictionary decides.
  if (isEn) return translate(s);
  if (!whole.size && !words.length) return s;
  const hit = whole.get(s);
  if (hit !== undefined) return hit;
  let out = s;
  for (const [from, to] of words) if (out.includes(from)) out = out.split(from).join(to);
  return out;
}

export function useTextsVersion() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => version, () => version);
}

export async function fetchTextOverrides(): Promise<TextOverride[]> {
  if (!isLive || !supabase) return [];
  const { data, error } = await supabase.from('text_overrides').select('id, from_text, to_text, whole').order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r: Record<string, any>) => ({ id: r.id, from: r.from_text, to: r.to_text, whole: !!r.whole }));
}

const TR_CACHE = 'inzal.translations.v1';

/** The admin's English for texts made in the panel (sections, banners…), from the device then the server. */
async function loadTranslations() {
  if (!isEn) return;
  const bump = () => { version += 1; listeners.forEach((l) => l()); };
  try {
    const cached = await AsyncStorage.getItem(TR_CACHE);
    if (cached) { addTranslations(JSON.parse(cached)); bump(); }
  } catch { /* the server copy follows */ }
  if (!isLive || !supabase) return;
  try {
    const { data, error } = await supabase.from('translations').select('ar, en');
    if (error) throw error;
    const list = (data ?? []) as { ar: string; en: string }[];
    addTranslations(list); bump();
    await AsyncStorage.setItem(TR_CACHE, JSON.stringify(list)).catch(() => undefined);
  } catch { /* offline: keep what we have */ }
}

/** Shows the saved wording at once, then the latest from the server. */
export async function loadTexts() {
  loadTranslations();
  try {
    const cached = await AsyncStorage.getItem(CACHE);
    if (cached) apply(JSON.parse(cached) as TextOverride[]);
  } catch { /* a broken cache only means waiting for the server */ }
  try {
    const list = await fetchTextOverrides();
    apply(list);
    await AsyncStorage.setItem(CACHE, JSON.stringify(list)).catch(() => undefined);
  } catch { /* offline: keep what we have */ }
}

export async function adminSaveText(from: string, to: string, wholeText: boolean) {
  const { error } = await supabase!.rpc('admin_save_text_override', { p_from: from, p_to: to, p_whole: wholeText });
  if (error) throw error;
  await loadTexts();
}
export async function adminDeleteText(id: string) {
  const { error } = await supabase!.rpc('admin_delete_text_override', { p_id: id });
  if (error) throw error;
  await loadTexts();
}
