// English for every Arabic text the app draws. The app is written in Arabic; when the language is
// English, each text is looked up here as it is drawn. A text with changing parts (a number, a name)
// is matched against the dictionary's patterns, where {0}, {1}… stand for those parts.
import { en } from '../i18n/en';
import { isEn } from './lang';
import { STORE_EDITION } from './edition';

const ARABIC = /[؀-ۿ]/;
const exact = new Map<string, string>();
type Pattern = { re: RegExp; to: string; order: number[]; strict: boolean; unit: boolean };
const patterns: Pattern[] = [];

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

if (isEn) {
  const list: [string, string, number][] = [];
  for (const [ar, to] of Object.entries(en)) {
    const key = norm(ar);
    if (!/\{\d+\}/.test(key)) { exact.set(key, to); continue; }
    // Patterns with too little fixed text would swallow unrelated texts.
    const fixed = key.replace(/\{\d+\}/g, '').replace(/[\s•·:،,.\-()«»⁦-⁩]/g, '');
    if (fixed.length < 2) continue;
    list.push([key, to, fixed.length]);
  }
  // The most specific pattern wins.
  list.sort((a, b) => b[2] - a[2]);
  for (const [key, to] of list) {
    const order: number[] = [];
    const src = key.split(/(\{\d+\})/).map((part) => {
      const m = part.match(/^\{(\d+)\}$/);
      if (m) { order.push(Number(m[1])); return '([\\s\\S]+?)'; }
      return escape(part).replace(/ /g, '\\s+');
    }).join('');
    // A pattern with little fixed text («{0} ساعة») only takes numbers and names in Latin letters,
    // so it can't swallow a whole sentence that merely ends with that word.
    const strict = key.replace(/\{\d+\}/g, '').replace(/[^\u0600-\u06FF]/g, '').length < 7;
    // «{0} ساعة» is a number and its unit: it never takes words, so «باقي 18 ساعة» is read as
    // «باقي {0}» around «18 ساعة», not the other way round.
    const unit = /^\{0\} [\u0600-\u06FF.]+$/.test(key);
    patterns.push({ re: new RegExp(`^${src}$`), to, order, strict, unit });
  }
}

const cache = new Map<string, string>();
const missing = new Set<string>();

/** The admin's English for texts made in the panel; they win over the built-in dictionary. */
export function addTranslations(list: { ar: string; en: string }[]) {
  if (!isEn) return;
  for (const { ar, en: to } of list) exact.set(norm(ar), to);
  cache.clear();
  missing.clear();
}

/** Whether a text has English (so an ad with no English can hide its Arabic words). */
export function hasEnglish(s: string | null | undefined): boolean {
  return !s || !ARABIC.test(translate(s));
}

function lookup(core: string, depth: number): string | null {
  const hit = exact.get(core);
  if (hit !== undefined) return hit;
  for (const p of patterns) {
    const m = core.match(p.re);
    if (!m) continue;
    // …unless that Arabic part is itself a known text («باقي {0}» with «18 ساعة»).
    if (p.unit && m.slice(1).some((v) => ARABIC.test(v))) continue;
    if (p.strict && m.slice(1).some((v) => ARABIC.test(v) && (depth >= 3 || ARABIC.test(translate(v, depth + 1))))) continue;
    const parts: string[] = [];
    p.order.forEach((n, i) => { parts[n] = m[i + 1]; });
    return p.to.replace(/\{(\d+)\}/g, (_, n) => {
      const v = parts[Number(n)] ?? '';
      return depth < 3 && ARABIC.test(v) ? translate(v, depth + 1) : v;
    });
  }
  return null;
}

/**
 * A known text with something around it: a numbering («2. »), a bullet, a flag, a number before a
 * unit, or end punctuation.
 */
function trimmed(core: string, depth: number): string | null {
  const m = core.match(/^([^\u0600-\u06FF«]*?)([\u0600-\u06FF«][\s\S]*?)([\s.…:،!؟?]*)$/);
  if (!m || (!m[1] && !m[3])) return null;
  const [, lead, body, tail] = m;
  const hit = (tail.includes('.') ? lookup(`${body}.`, depth + 1) : null) ?? lookup(body, depth + 1);
  if (hit === null) return null;
  const end = tail.includes('.') && hit.endsWith('.') ? tail.replace('.', '') : tail;
  return lead + hit + end.replace(/،/g, ',').replace(/؟/g, '?');
}

/**
 * The App Store edition names no game publisher's brand anywhere it draws text (App Store 5.2):
 * «ببجي» reads «اللعبة» and «PUBG» reads «game», including in what stores write.
 */
export const unbranded = (s: string) => s.replace(/ببجي(\s+موبايل)?/g, 'اللعبة').replace(/PUBG(\s+MOBILE|\s+Mobile)?/g, 'game');

/** The text in the app's language. Arabic is returned as it is. */
export function translate(s: string, depth = 0): string {
  const out = translateText(s, depth);
  return STORE_EDITION && depth === 0 && out ? unbranded(out) : out;
}

function translateText(s: string, depth: number): string {
  if (!isEn || !s || !ARABIC.test(s)) return s;
  const cached = cache.get(s);
  if (cached !== undefined) return cached;
  const lead = s.match(/^\s*/)![0];
  const tail = s.match(/\s*$/)![0];
  const core = norm(s);
  let out = lookup(core, depth);
  if (out === null) out = trimmed(core, depth);
  if (out === null) {
    // A text joined from known pieces: translate each line, then each «•» part.
    for (const sep of ['\n', ' • ', ' · ', ' — ', '. ']) {
      if (!s.includes(sep)) continue;
      const pieces = s.split(sep);
      // Sentences keep their full stop, as the dictionary has them.
      const done = sep === '. '
        ? pieces.map((piece, i) => (i < pieces.length - 1 ? translate(`${piece}.`, depth + 1).replace(/\.$/, '') : translate(piece, depth + 1)))
        : pieces.map((piece) => translate(piece, depth + 1));
      if (done.some((d, i) => d !== pieces[i])) { out = done.join(sep); break; }
    }
  }
  if (out === null) { missing.add(core); out = core; }
  const result = lead + out + tail;
  if (cache.size > 5000) cache.clear();
  cache.set(s, result);
  return result;
}

/** Texts drawn without an English match, for checking the dictionary. */
export const untranslated = () => [...missing];
if (typeof globalThis !== 'undefined') Object.assign(globalThis, { __inzalUntranslated: untranslated, __inzalTranslate: translate });
