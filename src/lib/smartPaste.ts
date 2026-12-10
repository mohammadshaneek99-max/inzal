// «اللصق الذكي»: reads a PUBG account ad as sellers post it on Telegram or WhatsApp and turns
// it into the listing form's fields. Everything runs on the phone; nothing is sent anywhere.
//
// Approach: normalise the text (Arabic digits, diacritics, letter variants), drop contact
// details, then go line by line. Each line is tried against every field pattern; matched
// parts are removed, and whatever is left of a line (if it still says something) goes to
// «مواصفات وملاحظات إضافية».

export type ParsedAd = {
  collection?: number;
  level?: number;
  vehicles?: number;
  upgradedGuns?: number;
  maxedGuns?: number;
  xSuits?: number;
  mythic?: number;
  rank?: string;
  rares: string[];
  guns: string[];
  priceUsd?: number;
  priceOriginal?: { amount: number; currency: 'USD' | 'JOD' | 'SAR' };
  notes: string;
  removedContacts: number;
};

// Arabic numerals, kashida, diacritics and letter variants → one canonical form for matching.
export function normalize(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/,/g, '.') // "1,5" style decimals; thousands separators are rare in these ads
    .replace(/[ \t]+/g, ' ');
}

const N = '(\\d{1,4})';
// Optional joiners between a keyword and its number: ":", "-", "=", "عدد", "فيه", emoji, etc.
const J = '[\\s:=\\-–>|•*]*(?:عدد|فيه|فيها|يوجد|بحدود)?[\\s:=\\-–>|•*]*';

type Rule = { field: keyof ParsedAd; patterns: RegExp[] };
const rule = (field: keyof ParsedAd, keywords: string): Rule => ({
  field,
  patterns: [
    new RegExp(`(?:عدد\\s*)?(?:ال)?(?:${keywords})${J}${N}`, 'i'),
    new RegExp(`${N}\\s*(?:${keywords})`, 'i'),
  ],
});

// Order matters: specific phrases before general ones (e.g. "لفل المجموع" before "لفل").
const rules: Rule[] = [
  rule('collection', '(?:لفل|ليفل|مستوي|مستوى|level)\\s*(?:ال)?(?:مجموع|مجموعه|مجموعات|كولكشن|كولكشين|كوليكشن|collection)|(?:ال)?كولكشن|(?:ال)?كولكشين|(?:ال)?كوليكشن|collection'),
  rule('level', '(?:لفل|ليفل|مستوي|مستوى|level)\\s*(?:ال)?حساب|(?:لفل|ليفل|level)(?=[\\s:=\\-]*\\d)'),
  rule('maxedGuns', '(?:سلاح|اسلحه|اسلحة|اسلحات)?\\s*(?:ماكس|max|مكس|مطور(?:ه)?\\s*(?:بالكامل|فل|ماكس))'),
  rule('upgradedGuns', '(?:سلاح|اسلحه|اسلحة|اسلحات)\\s*(?:مطورات|مطوره|مطور|تطوير)|مطورات|مطوره'),
  rule('vehicles', 'سيارات\\s*مطوره|سياره\\s*مطوره|عربيات\\s*مطوره|سيارات|سياره|عربيات|عربيه|مركبات'),
  rule('xSuits', '(?:بدلات|بدله)\\s*(?:ذهبيه|ذهبي|اكس|x)|اكسات|x\\s*suits?'),
  rule('mythic', '(?:ميثك|مثك|ميثيك|ميثيكات|مثكات|ميثكات|mythic|mythics)'),
];

const ranks: [string, RegExp][] = [
  ['conqueror', /كونكر|كونكرر|conqueror/i],
  ['ace_dominator', /ايس\s*دومينيتر|ايس\s*دوم|ace\s*dom/i],
  ['ace_master', /ايس\s*ماستر|ace\s*master/i],
  ['ace', /(?:^|\s)ايس(?=\s|$)|\bace\b/i],
  ['crown', /كراون|crown/i],
  ['diamond', /دايموند|دايمند|diamond/i],
];

// Rare items by their common names (normalised spelling). Keys match the rare_items table.
const rareAliases: [string, RegExp][] = [
  ['mummy_helmet', /خوذه\s*(?:ال)?مومي(?:ا|اء)?/],
  ['mummy_yellow', /(?:ال)?مومي(?:ا|اء)?\s*(?:ال)?(?:صفرا|صفراء|ذهبي|ذهبيه|اصفر)/],
  ['mummy_white', /(?:ال)?مومي(?:ا|اء)?\s*(?:ال)?(?:بيضا|بيضاء|ابيض)/],
  ['bape', /\bbape\b|بيب\s*ابي|(?:^|\s)بيب(?=\s|$)/i],
  ['godzilla', /(?:بدله|سكن)?\s*(?:غودزيلا|جودزيلا|قودزيلا|godzilla)(?!\s*awm)/i],
  ['pharaoh', /(?:ال)?فرعون|pharaoh/i],
  ['season2_suit', /بدله\s*(?:ال)?(?:سيزون|موسم|سيزن)\s*2\b|s2\s*suit/i],
  ['season3_suit', /بدله\s*(?:ال)?(?:سيزون|موسم|سيزن)\s*3\b|s3\s*suit/i],
  ['joker_backpack', /(?:حقيبه|شنطه)\s*(?:ال)?جوكر/],
];

// Named upgradable guns (keys from the app's gun catalogue).
const gunAliases: [string, RegExp][] = [
  ['m416_glacier', /m4(?:16)?\s*(?:ال)?(?:ثلجي|ثلج|جلاسير|glacier)/i],
  ['m416_lizard', /m4(?:16)?\s*(?:ال)?(?:سحليه|سحلية|lizard)/i],
  ['m416_fool', /m4(?:16)?\s*(?:ال)?(?:مهرج|fool)/i],
  ['m416_imperial', /m4(?:16)?\s*(?:ال)?(?:امبراطوري|imperial)/i],
  ['akm_glacier', /akm?\s*(?:ال)?(?:ثلجي|glacier)|اكم\s*ثلجي/i],
  ['akm_desert', /akm?\s*(?:ال)?(?:صحراوي|desert)/i],
  ['ump45_glacier', /ump(?:45)?\s*(?:ال)?(?:ثلجي|glacier)/i],
  ['awm_godzilla', /awm\s*(?:ال)?(?:غودزيلا|جودزيلا|godzilla)/i],
  ['m24_pharaoh', /m24\s*(?:ال)?(?:فراعنه|فرعون|pharaoh)/i],
  ['scarl_pumpkin', /scar(?:-?l)?\s*(?:ال)?(?:يقطين|pumpkin)/i],
];

// Contact details: handles, Telegram/WhatsApp/other links, phone numbers.
const contactPatterns: RegExp[] = [
  /(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me|wa\.me|chat\.whatsapp\.com|instagram\.com|facebook\.com|fb\.com|snapchat\.com|tiktok\.com|discord\.gg)\/\S*/gi,
  /https?:\/\/\S+/gi,
  /(?:^|\s)@[A-Za-z0-9_.]{3,}/g,
  /(?:\+|00)\d[\d\s-]{7,15}\d/g,
  /(?:^|[^\d])07[789][\s-]?\d{3}[\s-]?\d{4}(?!\d)/g, // Jordanian mobiles
  /(?:^|[^\d])05\d[\s-]?\d{3}[\s-]?\d{4}(?!\d)/g, // Saudi mobiles
];
const contactWords = /(?:للتواصل|تواصل|واتس|واتساب|تلجرام|تليجرام|تيليجرام|تلغرام|انستا|سناب|خاص|راسلني|كلمني)\s*:?\s*$/;

// Price: "السعر 120$", "150 دينار", "200 JD", "$90", "السعر: 300 ريال".
const pricePatterns: [RegExp, 'USD' | 'JOD' | 'SAR'][] = [
  [/(\d+(?:\.\d+)?)\s*(?:دينار|دنانير|jd|jod|د\.?ا)/i, 'JOD'],
  [/(\d+(?:\.\d+)?)\s*(?:ريال|sar|ر\.?س)/i, 'SAR'],
  [/(\d+(?:\.\d+)?)\s*(?:\$|دولار|usd|usdt)/i, 'USD'],
  [/\$\s*(\d+(?:\.\d+)?)/i, 'USD'],
  [/(?:السعر|سعر|price)\s*:?\s*(\d+(?:\.\d+)?)/i, 'USD'],
];

const decoration = /^[\s\p{Emoji_Presentation}\p{Extended_Pictographic}•*\-–_~|>.:،,+&]+|[\s\p{Emoji_Presentation}\p{Extended_Pictographic}•*\-–_~|>.:،,+&]+$/gu;
const meaningful = (s: string) => s.replace(decoration, '').replace(/\s+/g, ' ').trim();

const stopwords = new Set(['للتواصل', 'تواصل', 'واتس', 'واتساب', 'تلجرام', 'تليجرام', 'تلغرام', 'انستا', 'سناب', 'خاص', 'راسلني', 'كلمني', 'و', 'او', 'مع', 'فيه', 'فيها', 'عدد', 'حساب', 'الحساب', 'للبيع', 'بيع', 'سعر', 'السعر', 'على', 'من', 'كامل', 'تقريبا', 'وفيه']);

function cleanContacts(s: string) {
  let t = s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  for (const p of contactPatterns) t = t.replace(p, ' ');
  return t.replace(contactWords, ' ');
}

export function parseAd(text: string, rates: Record<string, number> = { USD: 1, JOD: 0.709, SAR: 3.75 }): ParsedAd {
  const out: ParsedAd = { rares: [], guns: [], notes: '', removedContacts: 0 };
  const notes: string[] = [];

  for (const rawLine of text.split(/\r?\n/)) {
    let line = normalize(rawLine);
    if (!line.trim()) continue;

    for (const p of contactPatterns) {
      line = line.replace(p, (m) => { out.removedContacts += 1; return m.match(/^[^\d+@h]/) ? m[0] : ' '; });
    }
    if (contactWords.test(line.trim())) { out.removedContacts += 1; line = line.replace(contactWords, ' '); }

    if (out.priceUsd == null) {
      for (const [re, cur] of pricePatterns) {
        const m = line.match(re);
        if (m) {
          const amount = Number(m[1]);
          if (amount > 0) {
            out.priceOriginal = { amount, currency: cur };
            out.priceUsd = Math.round((amount / (rates[cur] || 1)) * 100) / 100;
            line = line.replace(m[0], ' ').replace(/(?:السعر|سعر|price)\s*:?/i, ' ');
          }
          break;
        }
      }
    }

    for (const [key, re] of gunAliases) {
      if (re.test(line)) { if (!out.guns.includes(key)) out.guns.push(key); line = line.replace(re, ' '); }
    }
    for (const [key, re] of rareAliases) {
      if (re.test(line)) { if (!out.rares.includes(key)) out.rares.push(key); line = line.replace(re, ' '); }
    }

    for (const r of rules) {
      if (out[r.field] != null) continue;
      for (const re of r.patterns) {
        const m = line.match(re);
        if (m) {
          const n = Number(m[1]);
          if (Number.isFinite(n)) { (out as Record<string, unknown>)[r.field] = n; line = line.replace(m[0], ' '); }
          break;
        }
      }
    }

    if (!out.rank) {
      for (const [key, re] of ranks) {
        // "كونكر سيزون 8" describes history, not the highest rank field alone; still record the
        // rank and keep the line as a note so the detail is not lost.
        if (re.test(line)) { out.rank = key; break; }
      }
    }

    const rest = meaningful(line);
    const words = rest.split(/\s+/).filter((w) => /[\p{L}]{2,}/u.test(w) && !stopwords.has(w));
    if (words.length) {
      // Untouched lines keep the seller's own spelling; partly used lines keep what is left.
      notes.push(line === normalize(rawLine) ? meaningful(cleanContacts(rawLine)) : meaningful(rest.replace(/^(?:و|او|مع)\s+/, '')));
    }
  }

  out.notes = notes.filter(Boolean).map((n) => `• ${n}`).join('\n');
  return out;
}
