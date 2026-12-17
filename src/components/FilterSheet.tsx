import { STORE_EDITION } from '../lib/edition';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  COLLECTION_LEVEL_ERROR, MAX_COLLECTION_LEVEL, collectionLevelBad, emptyFilters, filterRanks, gunCatalog, linkLabels, maxedSteps, mythicSteps, upgradedSteps, vehicleSteps, warrantySteps, xSuitSteps,
  type CatalogFilters, type LinkKind,
} from '../data/filters';
import { fetchRareItems, type RareItem } from '../data/api';
import { useQuery } from '../lib/useQuery';
import { rankNames } from '../data/mock';
import { colors, radius, space } from '../theme';
import { Chip, Field, latinDigits } from './kit';
import { Button, Label } from './ui';
import { useCurrency } from '../lib/currency';

const toNum = (v: string) => {
  const n = Number(latinDigits(v).replace(/[^0-9.]/g, ''));
  return v.trim() === '' || Number.isNaN(n) ? undefined : n;
};
const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: space(2) }}>
      <Label size={15} weight="heavy">{title}</Label>
      {children}
    </View>
  );
}

/** "أي" plus one chip per step; tapping the active step clears it. */
function Steps({ value, steps, suffix, onChange }: {
  value: number | undefined; steps: number[]; suffix: string; onChange: (v: number | undefined) => void;
}) {
  return (
    <View style={styles.wrap}>
      <Chip label="الكل" active={value == null} onPress={() => onChange(undefined)} />
      {steps.map((n) => <Chip key={n} label={suffix === 'يوم' ? `${n} ${n <= 10 ? 'أيام' : 'يوماً'} فأكثر` : `\u2066${n}+\u2069`}
        active={value === n} onPress={() => onChange(value === n ? undefined : n)} />)}
    </View>
  );
}

/**
 * Bottom sheet with every filter for a category. Edits a draft and only hands it back on
 * «طبّق», so the list behind does not reload on every tap.
 */
export function FilterSheet({ visible, value, accounts, onApply, onClose }: {
  visible: boolean; value: CatalogFilters; accounts: boolean;
  onApply: (f: CatalogFilters) => void; onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [f, setF] = useState(value);
  // Text fields keep what was typed; numbers are parsed on apply.
  const [text, setText] = useState({ priceMin: '', priceMax: '', levelMin: '', levelMax: '', collectionMin: '', collectionMax: '' });
  const { data: rares } = useQuery(fetchRareItems, [] as RareItem[]);
  // Prices are typed in the display currency and sent to the server in USD.
  const { code, rates } = useCurrency();
  const rate = rates[code] ?? 1;
  const toShown = (usdValue?: number) => (usdValue == null ? '' : String(Math.round(usdValue * rate * 100) / 100));
  const toUsd = (shown: string) => { const n = toNum(shown); return n == null ? undefined : Math.round((n / rate) * 100) / 100; };
  const unit = { USD: 'بالدولار', JOD: 'بالدينار', SAR: 'بالريال' }[code];

  useEffect(() => {
    if (!visible) return;
    setF(value);
    setText({
      priceMin: toShown(value.priceMin), priceMax: toShown(value.priceMax),
      levelMin: value.levelMin?.toString() ?? '', levelMax: value.levelMax?.toString() ?? '',
      collectionMin: value.collectionMin?.toString() ?? '', collectionMax: value.collectionMax?.toString() ?? '',
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, value, rate]);

  const set = (patch: Partial<CatalogFilters>) => setF((cur) => ({ ...cur, ...patch }));
  const collectionBad = collectionLevelBad(toNum(text.collectionMin)) || collectionLevelBad(toNum(text.collectionMax));
  const apply = () => !collectionBad && onApply({
    ...f, priceMin: toUsd(text.priceMin), priceMax: toUsd(text.priceMax),
    levelMin: toNum(text.levelMin), levelMax: toNum(text.levelMax),
    collectionMin: toNum(text.collectionMin), collectionMax: toNum(text.collectionMax),
  });
  const clear = () => onApply({ ...emptyFilters, q: value.q, sort: value.sort });

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="إغلاق الفلاتر" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + space(3) }]}>
        <View style={styles.head}>
          <Label size={18} weight="heavy" style={{ flex: 1 }}>الفلاتر</Label>
          <Pressable accessibilityRole="button" accessibilityLabel="إغلاق" onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={24} color={colors.textSoft} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={{ gap: space(5), paddingBottom: space(4) }} keyboardShouldPersistTaps="handled">
          {!STORE_EDITION && <Section title={`السعر ${unit}`}>
            <View style={styles.two}>
              <View style={{ flex: 1 }}><Field placeholder="من" keyboardType="decimal-pad" value={text.priceMin} onChangeText={(v) => setText((t) => ({ ...t, priceMin: v }))} accessibilityLabel="أقل سعر" /></View>
              <View style={{ flex: 1 }}><Field placeholder="إلى" keyboardType="decimal-pad" value={text.priceMax} onChangeText={(v) => setText((t) => ({ ...t, priceMax: v }))} accessibilityLabel="أعلى سعر" /></View>
            </View>
          </Section>}

          {!STORE_EDITION && <>
          <Section title="التسليم">
            <View style={styles.wrap}>
              <Chip label="الكل" active={!f.instant} onPress={() => set({ instant: false })} />
              <Chip label="فوري فقط" icon="flash" active={f.instant} onPress={() => set({ instant: true })} />
            </View>
          </Section>

          <Section title="الضمان">
            <Steps value={f.warrantyMin} steps={warrantySteps} suffix="يوم" onChange={(v) => set({ warrantyMin: v })} />
          </Section>
          </>}

          {accounts && <>
            <Section title="مستوى المجموعات">
              <View style={styles.two}>
                <View style={{ flex: 1 }}><Field placeholder="من" keyboardType="number-pad" value={text.collectionMin} onChangeText={(v) => setText((t) => ({ ...t, collectionMin: v }))} accessibilityLabel="أقل مستوى مجموعات" /></View>
                <View style={{ flex: 1 }}><Field placeholder="إلى" keyboardType="number-pad" value={text.collectionMax} onChangeText={(v) => setText((t) => ({ ...t, collectionMax: v }))} accessibilityLabel="أعلى مستوى مجموعات" /></View>
              </View>
              {collectionBad && <Label size={13} weight="bold" color={colors.danger}>{COLLECTION_LEVEL_ERROR}. أعلى مستوى في اللعبة {MAX_COLLECTION_LEVEL}.</Label>}
            </Section>

            <Section title="النوادر (يجب أن تتوفر كلها)">
              <View style={styles.wrap}>
                {rares.map((r) => <Chip key={r.key} label={r.name} icon="star" active={f.rares.includes(r.key)} onPress={() => set({ rares: toggle(f.rares, r.key) })} />)}
              </View>
            </Section>

            <Section title="عدد الميثيك">
              <Steps value={f.mythicMin} steps={mythicSteps} suffix="" onChange={(v) => set({ mythicMin: v })} />
            </Section>

            <Section title="بدلات X">
              <Steps value={f.xSuitsMin} steps={xSuitSteps} suffix="" onChange={(v) => set({ xSuitsMin: v })} />
            </Section>

            <Section title="أسلحة ماكس">
              <Steps value={f.maxedMin} steps={maxedSteps} suffix="" onChange={(v) => set({ maxedMin: v })} />
            </Section>

            <Section title="أسلحة مطوّرة">
              <Steps value={f.upgradedMin} steps={upgradedSteps} suffix="" onChange={(v) => set({ upgradedMin: v })} />
            </Section>

            <Section title="سيارات مطوّرة">
              <Steps value={f.vehiclesMin} steps={vehicleSteps} suffix="" onChange={(v) => set({ vehiclesMin: v })} />
            </Section>

            <Section title="أسلحة بالاسم (يجب أن تتوفر كلها)">
              <View style={styles.wrap}>
                {gunCatalog.map((g) => <Chip key={g.key} label={g.label} active={f.guns.includes(g.key)} onPress={() => set({ guns: toggle(f.guns, g.key) })} />)}
              </View>
            </Section>

            <Section title="ربط يمكنك تغييره">
              <View style={styles.wrap}>
                {(Object.keys(linkLabels) as LinkKind[]).map((k) => (
                  <Chip key={k} label={linkLabels[k]} active={f.links.includes(k)} onPress={() => set({ links: toggle(f.links, k) })} />
                ))}
              </View>
            </Section>

            <Section title="مستوى الحساب">
              <View style={styles.two}>
                <View style={{ flex: 1 }}><Field placeholder="من" keyboardType="number-pad" value={text.levelMin} onChangeText={(v) => setText((t) => ({ ...t, levelMin: v }))} accessibilityLabel="أقل مستوى" /></View>
                <View style={{ flex: 1 }}><Field placeholder="إلى" keyboardType="number-pad" value={text.levelMax} onChangeText={(v) => setText((t) => ({ ...t, levelMax: v }))} accessibilityLabel="أعلى مستوى" /></View>
              </View>
            </Section>

            <Section title="أعلى رتبة">
              <View style={styles.wrap}>
                {filterRanks.map((r) => <Chip key={r} label={rankNames[r]} active={f.ranks.includes(r)} onPress={() => set({ ranks: toggle(f.ranks, r) })} />)}
              </View>
            </Section>
          </>}
        </ScrollView>

        <View style={styles.two}>
          <Button label="طبّق" icon="checkmark" style={{ flex: 2 }} onPress={apply} />
          <Button label="مسح الكل" variant="outline" style={{ flex: 1 }} onPress={clear} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    maxHeight: '86%', backgroundColor: colors.surface, borderTopStartRadius: radius.xl, borderTopEndRadius: radius.xl,
    borderWidth: 1, borderColor: colors.lineStrong, paddingHorizontal: space(4), paddingTop: space(4), gap: space(3),
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  two: { flexDirection: 'row', gap: space(3) },
});
