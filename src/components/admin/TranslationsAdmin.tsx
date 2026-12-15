import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { en as builtIn } from '../../i18n/en';
import { isLive, supabase } from '../../lib/supabase';
import { useQuery } from '../../lib/useQuery';
import { colors, radius, space } from '../../theme';
import { EmptyState, Field, Segmented } from '../kit';
import { Card, Label } from '../ui';
import { Act, type AdminAct } from './parts';

type Row = { ar: string; where: string };
type Saved = { ar: string; en: string };

const ARABIC = /[؀-ۿ]/;
const add = (out: Map<string, string>, text: unknown, where: string) => {
  if (typeof text !== 'string') return;
  const t = text.trim();
  if (t && ARABIC.test(t) && !out.has(t)) out.set(t, where);
};

/** Every Arabic text the admin made in the panel: sections, banners, Metro items, seasons, payment methods. */
async function fetchPanelTexts(): Promise<Row[]> {
  if (!isLive || !supabase) return [];
  const db = supabase;
  const [cats, subs, site, metro, rares, seasons, methods] = await Promise.all([
    db.from('categories').select('name_ar, hint, sub_options'),
    db.from('subcategories').select('label, hint'),
    db.from('site_banners').select('title, subtitle'),
    db.from('metro_items').select('name_ar'),
    db.from('rare_items').select('name_ar'),
    db.from('seasons').select('title_ar'),
    db.from('payment_methods').select('name_ar, eta_ar, note_ar'),
  ]);
  const out = new Map<string, string>();
  for (const c of cats.data ?? []) {
    add(out, c.name_ar, 'قسم'); add(out, c.hint, 'قسم');
    if (Array.isArray(c.sub_options)) c.sub_options.forEach((o: unknown) => add(out, o, 'قسم'));
  }
  for (const s of subs.data ?? []) { add(out, s.label, 'قسم فرعي'); add(out, s.hint, 'قسم فرعي'); }
  for (const b of site.data ?? []) { add(out, b.title, 'بنر'); add(out, b.subtitle, 'بنر'); }
  for (const m of metro.data ?? []) add(out, m.name_ar, 'المترو');
  for (const r of rares.data ?? []) add(out, r.name_ar, 'النوادر');
  for (const s of seasons.data ?? []) add(out, s.title_ar, 'موسم');
  for (const m of methods.data ?? []) { add(out, m.name_ar, 'طريقة دفع'); add(out, m.eta_ar, 'طريقة دفع'); add(out, m.note_ar, 'طريقة دفع'); }
  return [...out].map(([ar, where]) => ({ ar, where }));
}

async function fetchSaved(): Promise<Saved[]> {
  if (!isLive || !supabase) return [];
  const { data, error } = await supabase.from('translations').select('ar, en');
  if (error) throw error;
  return (data ?? []) as Saved[];
}

async function save(ar: string, en: string) {
  const { error } = await supabase!.rpc('admin_save_translation', { p_ar: ar, p_en: en });
  if (error) throw error;
}

/**
 * The English that people who use the app in English see. The app's own texts are already
 * translated; this is for what the admin writes in the panel (a new section, a banner, a Metro
 * item), and for rewording any built-in English. Applies the next time the app opens.
 */
export function TranslationsAdmin({ act }: { act: AdminAct }) {
  const { data: panel, loading } = useQuery(fetchPanelTexts, [] as Row[], [], { key: 'admin:panel-texts' });
  const { data: saved, reload } = useQuery(fetchSaved, [] as Saved[]);
  const [view, setView] = useState<'missing' | 'panel' | 'all'>('missing');
  const [q, setQ] = useState('');
  const custom = useMemo(() => new Map(saved.map((s) => [s.ar, s.en])), [saved]);
  const englishOf = (ar: string) => custom.get(ar) ?? builtIn[ar] ?? '';

  const rows: Row[] = useMemo(() => {
    const needle = q.trim();
    if (view === 'all') {
      if (needle.length < 2) return [];
      return Object.keys(builtIn).concat(saved.map((s) => s.ar))
        .filter((ar, i, a) => a.indexOf(ar) === i && (ar.includes(needle) || (custom.get(ar) ?? builtIn[ar] ?? '').toLowerCase().includes(needle.toLowerCase())))
        .slice(0, 40).map((ar) => ({ ar, where: custom.has(ar) ? 'معدّلة' : 'من التطبيق' }));
    }
    const list = view === 'missing' ? panel.filter((r) => !englishOf(r.ar)) : panel;
    return needle ? list.filter((r) => r.ar.includes(needle)) : list;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, q, panel, saved]);

  const missingCount = panel.filter((r) => !englishOf(r.ar)).length;

  return (
    <View style={{ gap: space(3) }}>
      <Label size={13} color={colors.textSoft}>
        من يستخدم التطبيق بالإنجليزية يرى كل شيء بالإنجليزية. نصوص التطبيق مترجمة، وما تضيفه أنت من الأدمن (قسم جديد، بنر، غرض مترو، موسم) اكتب له الإنجليزية هنا. يظهر عند الناس عند فتح التطبيق من جديد.
      </Label>
      <Segmented value={view} onChange={setView} options={[
        { key: 'missing', label: 'بلا ترجمة', badge: missingCount },
        { key: 'panel', label: 'نصوص الأدمن' },
        { key: 'all', label: 'كل التطبيق' },
      ]} />
      <Field icon="search" value={q} onChangeText={setQ}
        placeholder={view === 'all' ? 'ابحث عن نص بالعربية أو بالإنجليزية' : 'ابحث'} />
      {view === 'all' && q.trim().length < 2 && <Label size={12} color={colors.muted}>اكتب حرفين على الأقل لتظهر النتائج.</Label>}
      {view !== 'all' && !loading && rows.length === 0 && (
        <EmptyState icon="checkmark-done-outline" text={view === 'missing' ? 'كل نصوص الأدمن مترجمة' : 'لا توجد نصوص'} />
      )}
      {rows.map((r) => (
        <TranslationRow key={r.ar} row={r} current={englishOf(r.ar)} custom={custom.has(r.ar)} act={act} onDone={reload} />
      ))}
      <NewTranslation act={act} onDone={reload} />
    </View>
  );
}

function TranslationRow({ row, current, custom, act, onDone }: { row: Row; current: string; custom: boolean; act: AdminAct; onDone: () => void }) {
  const [value, setValue] = useState(current);
  const changed = value.trim() !== current;
  return (
    <Card style={{ gap: space(2) }}>
      <View style={styles.head}>
        <Label raw size={14} weight="bold" style={{ flex: 1 }}>{row.ar}</Label>
        <View style={styles.tag}><Label size={11} color={colors.muted}>{row.where}</Label></View>
      </View>
      <Field value={value} onChangeText={setValue} placeholder="English" autoCapitalize="sentences" maxLength={500} />
      <View style={styles.acts}>
        {changed && value.trim() && <Act label="احفظ" tone="ok" onPress={() => act(async () => { await save(row.ar, value); onDone(); })} />}
        {custom && <Act label="رجّع الأصلي" tone="plain" onPress={() => act(async () => { await save(row.ar, ''); onDone(); })} />}
      </View>
    </Card>
  );
}

function NewTranslation({ act, onDone }: { act: AdminAct; onDone: () => void }) {
  const [ar, setAr] = useState('');
  const [en, setEn] = useState('');
  return (
    <Card style={{ gap: space(2), marginTop: space(2) }}>
      <Label size={14} weight="heavy">ترجمة نص آخر</Label>
      <Label size={12} color={colors.muted}>انسخ النص العربي كما يظهر في التطبيق، واكتب له الإنجليزية.</Label>
      <Field value={ar} onChangeText={setAr} placeholder="النص بالعربية" maxLength={500} />
      <Field value={en} onChangeText={setEn} placeholder="English" maxLength={500} />
      <Act label="احفظ الترجمة" tone="ok" onPress={ar.trim() && en.trim() ? () => act(async () => { await save(ar, en); setAr(''); setEn(''); onDone(); }) : undefined} />
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space(2) },
  tag: { paddingHorizontal: space(2), paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.surface },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
});
