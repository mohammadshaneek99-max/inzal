import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { adminDeleteText, adminSaveText, fetchTextOverrides, type TextOverride } from '../../lib/texts';
import { useQuery } from '../../lib/useQuery';
import { colors, radius, space } from '../../theme';
import { ConfirmDialog, EmptyState, Field, Segmented } from '../kit';
import { Card, Label } from '../ui';
import { Act, type AdminAct } from './parts';

type CatalogText = { t: string; n: number; f: string[] };
/** Every text written in the app, collected at each web build (scripts/extract-texts.mjs). */
async function fetchCatalog(): Promise<CatalogText[]> {
  const res = await fetch('https://inzal.unimate.my/app/texts.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('catalog');
  return ((await res.json()) as { texts: CatalogText[] }).texts;
}
const norm = (s: string) => s.replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase();

/**
 * Change any text in the app: search for it, then replace that exact text, or a word wherever it
 * appears. Applies on every phone within seconds of the app opening, with no update.
 */
export function TextsAdmin({ act }: { act: AdminAct }) {
  const { data: catalog, loading } = useQuery(fetchCatalog, [] as CatalogText[], [], { key: 'admin:texts-catalog' });
  const { data: saved, reload } = useQuery(fetchTextOverrides, [] as TextOverride[]);
  const [view, setView] = useState<'find' | 'saved'>('find');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<{ from: string; to: string; whole: boolean; id?: string } | null>(null);
  const [removing, setRemoving] = useState<TextOverride | null>(null);

  const results = useMemo(() => {
    const k = norm(q.trim());
    if (k.length < 2) return [];
    return catalog.filter((c) => norm(c.t).includes(k)).slice(0, 40);
  }, [q, catalog]);
  const overrideOf = (text: string) => saved.find((o) => o.whole && o.from === text);

  if (editing) {
    return <Editor value={editing} act={act} onCancel={() => setEditing(null)} onDone={async () => { setEditing(null); await reload(); }} />;
  }
  return (
    <View style={{ gap: space(3) }}>
      <Segmented<'find' | 'saved'> value={view} onChange={setView}
        options={[{ key: 'find', label: 'ابحث عن نص' }, { key: 'saved', label: 'تعديلاتي', badge: saved.length }]} />
      {view === 'find' ? <>
        <Field icon="search-outline" value={q} onChangeText={setQ} placeholder="اكتب جزءاً من النص كما يظهر في التطبيق" />
        <Act label="استبدال كلمة في كل التطبيق" tone="plain" onPress={() => setEditing({ from: q.trim(), to: '', whole: false })} />
        {loading && catalog.length === 0 && <Label size={13} color={colors.muted} align="center">جارٍ تحميل نصوص التطبيق...</Label>}
        {q.trim().length >= 2 && results.length === 0 && !loading && (
          <EmptyState text="لا يوجد نص بهذه الكلمات. جرّب كلمة أقصر، أو استبدلها كلمةً في كل التطبيق." icon="text-outline" />
        )}
        {results.map((c) => {
          const o = overrideOf(c.t);
          return (
            <Pressable key={c.t} accessibilityRole="button" onPress={() => setEditing({ from: c.t, to: o?.to ?? c.t, whole: true, id: o?.id })}>
              <Card style={{ gap: 4 }}>
                <Label raw size={14} weight="bold">{c.t}</Label>
                {o && <Label raw size={13} color={colors.success}>{`يظهر الآن: ${o.to || '(مخفي)'}`}</Label>}
                <Label size={11} color={colors.muted}>{`في ${c.f.join('، ')}${c.n > 1 ? ` • ${c.n} مواضع` : ''}`}</Label>
              </Card>
            </Pressable>
          );
        })}
        <Label size={12} color={colors.muted}>
          النص الذي فيه «…» يحتوي رقماً أو اسماً يتغيّر (مثل السعر). استبدل كلمة منه بزر «استبدال كلمة في كل التطبيق».
        </Label>
      </> : <>
        {saved.length === 0 && <EmptyState text="لم تغيّر أي نص بعد" icon="text-outline" />}
        {saved.map((o) => (
          <Card key={o.id} style={{ gap: space(2) }}>
            <View style={styles.row}>
              <Ionicons name={o.whole ? 'document-text-outline' : 'swap-horizontal'} size={18} color={colors.gold} />
              <Label size={12} color={colors.muted}>{o.whole ? 'نص كامل' : 'كلمة في كل التطبيق'}</Label>
            </View>
            <Label raw size={13} color={colors.textSoft} style={styles.strike}>{o.from}</Label>
            <Label raw size={14} weight="bold">{o.to || '(مخفي)'}</Label>
            <View style={styles.row}>
              <Act label="تعديل" tone="plain" onPress={() => setEditing({ from: o.from, to: o.to, whole: o.whole, id: o.id })} />
              <Act label="رجّع الأصلي" tone="no" onPress={() => setRemoving(o)} />
            </View>
          </Card>
        ))}
      </>}
      <ConfirmDialog visible={!!removing} title="إرجاع النص الأصلي؟" message={removing?.from} confirmLabel="رجّعه"
        onCancel={() => setRemoving(null)}
        onConfirm={() => { const o = removing!; setRemoving(null); act(async () => { await adminDeleteText(o.id); await reload(); }); }} />
    </View>
  );
}

function Editor({ value, act, onCancel, onDone }: {
  value: { from: string; to: string; whole: boolean }; act: AdminAct; onCancel: () => void; onDone: () => void;
}) {
  const [from, setFrom] = useState(value.from);
  const [to, setTo] = useState(value.to);
  const [whole, setWhole] = useState(value.whole);
  const ok = whole ? from.length > 0 : from.trim().length >= 2;
  return (
    <Card style={{ gap: space(3), borderColor: colors.gold }}>
      <Label size={15} weight="heavy">تغيير نص</Label>
      <Segmented<'whole' | 'word'> value={whole ? 'whole' : 'word'} onChange={(v) => setWhole(v === 'whole')}
        options={[{ key: 'whole', label: 'هذا النص بالضبط' }, { key: 'word', label: 'كلمة في كل التطبيق' }]} />
      {whole ? (
        <View style={styles.orig}>
          <Label size={12} color={colors.muted}>النص الحالي</Label>
          <Label raw size={14}>{from}</Label>
        </View>
      ) : (
        <Field label="الكلمة أو العبارة التي تريد تغييرها" value={from} onChangeText={setFrom} maxLength={400} />
      )}
      <Field label="يصبح" value={to} onChangeText={setTo} maxLength={400} multiline />
      <Label size={12} color={colors.muted}>
        {whole ? 'يتغيّر هذا النص وحده في كل مكان يظهر فيه. اتركه فارغاً لإخفائه.'
          : 'تتغيّر هذه الكلمة داخل كل النصوص التي تحتويها، فاختر كلمة واضحة لا تكون جزءاً من كلمات أخرى.'}
      </Label>
      <View style={styles.row}>
        <Act label="حفظ" tone="ok" onPress={ok && to !== from ? () => act(async () => { await adminSaveText(from, to, whole); onDone(); }) : undefined} />
        <Act label="تراجع" tone="plain" onPress={onCancel} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space(2) },
  strike: { textDecorationLine: 'line-through' },
  orig: { padding: space(3), borderRadius: radius.md, backgroundColor: colors.bg, gap: 4 },
});
