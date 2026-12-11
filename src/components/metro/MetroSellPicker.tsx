import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { MetroItem } from '../../data/api';
import {
  MAX_TRAITS, hasSkins, metroImage, rarityInfo, rarityKeys, stashFields, traitsByKind, variantInfo, variantKeys,
  weaponClasses, type MetroKindKey, type MetroRarity, type MetroStash, type MetroVariant, type WeaponClass,
} from '../../data/metro';
import { colors, radius, space } from '../../theme';
import { Chip, Field } from '../kit';
import { Label } from '../ui';
import { StashArt, VariantTag } from './MetroBits';

export type MetroChoice = { item: string | null; variant: MetroVariant | null; traits: string[]; rarity: MetroRarity };

type Group = 'weapon' | 'armor' | 'helmet' | 'backpack' | 'melee';
const groups: { key: Group; label: string }[] = [
  { key: 'weapon', label: 'سلاح' }, { key: 'armor', label: 'درع' }, { key: 'helmet', label: 'خوذة' },
  { key: 'backpack', label: 'حقيبة' }, { key: 'melee', label: 'نوادر' },
];

/** Step by step for one Metro item: what it is (with its picture), its skin, its traits, its rarity colour. */
export function MetroSellPicker({ items, value, onChange }: {
  items: MetroItem[]; value: MetroChoice; onChange: (v: MetroChoice) => void;
}) {
  const current = items.find((i) => i.key === value.item) ?? null;
  const [group, setGroup] = useState<Group>((current?.kind as Group) ?? 'weapon');
  const [cls, setCls] = useState<WeaponClass>(current?.weaponClass ?? 'ar');
  const kind = (current?.kind ?? group) as MetroKindKey;
  const traits = traitsByKind[kind] ?? [];
  const list = items.filter((i) => i.kind === group && (group !== 'weapon' || i.weaponClass === cls));

  const pick = (m: MetroItem) => onChange({
    item: m.key, variant: hasSkins(m.kind) ? value.variant ?? 'cobra' : null,
    traits: m.kind === current?.kind ? value.traits : [], rarity: value.rarity,
  });
  const pickGroup = (g: Group) => {
    setGroup(g);
    // Armor, helmet and backpack are one catalogue item each: choosing the group chooses the item.
    const single = items.filter((i) => i.kind === g);
    if (g !== 'weapon' && g !== 'melee' && single.length === 1) pick(single[0]);
  };
  const toggleTrait = (t: string) => {
    const has = value.traits.includes(t);
    if (!has && value.traits.length >= MAX_TRAITS) return;
    onChange({ ...value, traits: has ? value.traits.filter((x) => x !== t) : [...value.traits, t] });
  };

  return (
    <View style={{ gap: space(4) }}>
      <View style={{ gap: space(2) }}>
        <Label size={15} weight="heavy">ماذا تبيع؟</Label>
        <View style={styles.wrap}>
          {groups.map((g) => <Chip key={g.key} label={g.label} active={group === g.key} onPress={() => pickGroup(g.key)} />)}
        </View>
        {group === 'weapon' && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.scrollIn}>
            {weaponClasses.map((c) => <Chip key={c.key} label={c.label} active={cls === c.key} onPress={() => setCls(c.key)} />)}
          </ScrollView>
        )}
        {(group === 'weapon' || group === 'melee') && (
          <View style={styles.grid}>
            {list.map((m) => {
              const on = value.item === m.key;
              const pic = metroImage(m.key, value.variant ?? 'cobra');
              return (
                <Pressable key={m.key} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={m.name}
                  onPress={() => pick(m)} style={styles.cell}>
                  <View style={[styles.item, on && styles.itemOn]}>
                    <View style={styles.art}>
                      {pic != null ? <Image source={pic} style={{ width: '92%', height: '92%' }} contentFit="contain" />
                        : <Ionicons name={m.rare ? 'star' : 'image-outline'} size={24} color={m.rare ? colors.primary : colors.lineStrong} />}
                    </View>
                    <Label size={12} weight="bold" align="center" numberOfLines={1}>{m.name}</Label>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
        {current?.rare && <Label size={12} color={colors.gold}>النوادر لا يبيعها إلا متجر موثّق بالهوية.</Label>}
      </View>

      {current && hasSkins(current.kind) && (
        <View style={{ gap: space(2) }}>
          <Label size={15} weight="heavy">النسخة</Label>
          <View style={styles.wrap}>
            {variantKeys.map((v) => (
              <Pressable key={v} accessibilityRole="radio" accessibilityState={{ selected: value.variant === v }}
                accessibilityLabel={variantInfo[v].label} onPress={() => onChange({ ...value, variant: v })}
                style={[styles.variantBtn, value.variant === v && styles.itemOn]}>
                {metroImage(current.key, v) != null && <Image source={metroImage(current.key, v)!} style={{ width: 64, height: 46 }} contentFit="contain" />}
                <VariantTag variant={v} />
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {current && traits.length > 0 && (
        <View style={{ gap: space(2) }}>
          <Label size={15} weight="heavy">{`الميزات (${value.traits.length} من ${MAX_TRAITS})`}</Label>
          <Label size={12} color={colors.muted}>حدّد الميزات الموجودة على الغرض في اللعبة. تظهر كل ميزة نجمةً على البطاقة.</Label>
          <View style={styles.wrap}>
            {traits.map((t) => {
              const on = value.traits.includes(t.key);
              const full = !on && value.traits.length >= MAX_TRAITS;
              return <Chip key={t.key} label={t.label} icon="star" active={on} onPress={full ? undefined : () => toggleTrait(t.key)} />;
            })}
          </View>
        </View>
      )}

      {current && (
        <View style={{ gap: space(2) }}>
          <Label size={15} weight="heavy">لون الندرة</Label>
          <View style={styles.wrap}>
            {rarityKeys.map((r) => (
              <Pressable key={r} accessibilityRole="radio" accessibilityState={{ selected: value.rarity === r }} accessibilityLabel={rarityInfo[r].label}
                onPress={() => onChange({ ...value, rarity: r })} style={[styles.rarity, value.rarity === r && { borderColor: rarityInfo[r].color }]}>
                <View style={[styles.swatch, { backgroundColor: rarityInfo[r].color }]} />
                <Label size={13} weight="bold">{rarityInfo[r].label}</Label>
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

/** Counts for a «full stash» listing. */
export function MetroStashForm({ value, onChange }: { value: MetroStash; onChange: (v: MetroStash) => void }) {
  return (
    <View style={{ gap: space(3) }}>
      <View style={styles.stashHead}>
        <StashArt size={64} />
        <View style={{ flex: 1, gap: 2 }}>
          <Label size={15} weight="heavy">ماذا في المخزون؟</Label>
          <Label size={12} color={colors.muted}>أدخل العدد، ويرى المشتري ملخصاً على البطاقة. ارفع صور المخزون من اللعبة في الأسفل.</Label>
        </View>
      </View>
      <View style={styles.wrap}>
        {stashFields.map((f) => (
          <View key={f.key} style={{ width: '47%' }}>
            <Field label={f.label} keyboardType="number-pad" placeholder="0" value={value[f.key] != null ? String(value[f.key]) : ''}
              onChangeText={(t) => {
                const n = Math.min(9999, Math.max(0, Math.floor(Number(t.replace(/\D/g, '')) || 0)));
                onChange({ ...value, [f.key]: t.trim() ? n : undefined });
              }} />
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  scroll: { marginHorizontal: -space(4) },
  scrollIn: { gap: space(2), paddingHorizontal: space(4) },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space(1) },
  cell: { width: '25%', padding: space(1) },
  item: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: space(1), gap: 2 },
  itemOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  art: { height: 52, alignItems: 'center', justifyContent: 'center' },
  variantBtn: {
    flexGrow: 1, flexBasis: '30%', alignItems: 'center', gap: space(1), padding: space(2),
    backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line,
  },
  rarity: {
    flexDirection: 'row', alignItems: 'center', gap: space(2), paddingHorizontal: space(3), height: 40,
    borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface,
  },
  swatch: { width: 16, height: 16, borderRadius: 8 },
  stashHead: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
});
