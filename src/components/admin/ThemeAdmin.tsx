import * as Updates from 'expo-updates';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { defaultTheme, readSavedTheme, saveTheme, type ThemeColors } from '../../themeBoot';
import { adminSetSiteConfig, fetchSiteConfig } from '../../lib/siteConfig';
import { useQuery } from '../../lib/useQuery';
import { colors, radius, space } from '../../theme';
import { Field } from '../kit';
import { Card, Label } from '../ui';
import { Act, type AdminAct } from './parts';

type Key = keyof typeof defaultTheme;
const NAMES: Record<Key, { name: string; hint: string; presets: string[] }> = {
  primary: { name: 'اللون الرئيسي', hint: 'الأزرار الرئيسية والتبويب المختار', presets: ['#F5B31B', '#FFC93C', '#FF8A3D', '#3DA9FC', '#7C5CFF', '#34C77B', '#FF4D6D'] },
  gold: { name: 'اللون الذهبي', hint: 'الأسعار والشارات', presets: ['#F3D08A', '#FFD166', '#E9C46A', '#F4A261', '#A0E7E5', '#FFFFFF'] },
  bg: { name: 'الخلفية', hint: 'خلفية كل الصفحات', presets: ['#0E0F11', '#000000', '#0B1020', '#111827', '#1A1423', '#0F1A14'] },
  surface: { name: 'البطاقات', hint: 'خلفية البطاقات والخانات', presets: ['#17191C', '#1F2937', '#18181B', '#1E1B2E', '#162019'] },
  text: { name: 'النص', hint: 'لون الكلام الأساسي', presets: ['#F5F5F2', '#FFFFFF', '#E5E7EB', '#F1EFE7'] },
  success: { name: 'النجاح', hint: 'الموافقة والمبالغ الواردة', presets: ['#34C77B', '#22C55E', '#10B981', '#4ADE80'] },
  danger: { name: 'الخطر', hint: 'الرفض والحذف والأخطاء', presets: ['#FF5A52', '#EF4444', '#F43F5E', '#FF6B6B'] },
};
const HEX = /^#[0-9A-Fa-f]{6}$/;

/** The app's colours. They show from the next time the app opens (styles are fixed when it starts). */
export function ThemeAdmin({ act }: { act: AdminAct }) {
  const { data: saved, reload } = useQuery(() => fetchSiteConfig<ThemeColors>('theme'), null as ThemeColors | null);
  const [draft, setDraft] = useState<Required<ThemeColors>>(defaultTheme);
  useEffect(() => { setDraft({ ...defaultTheme, ...(saved ?? {}) }); }, [saved]);
  const changed = (Object.keys(draft) as Key[]).filter((k) => draft[k].toUpperCase() !== defaultTheme[k].toUpperCase());
  const valid = (Object.keys(draft) as Key[]).every((k) => HEX.test(draft[k]));

  const save = (value: ThemeColors) => act(async () => {
    await adminSetSiteConfig('theme', value);
    saveTheme(value);
    await reload();
  });
  const restart = () => (Platform.OS === 'web' ? globalThis.location?.reload() : Updates.reloadAsync().catch(() => undefined));

  return (
    <View style={{ gap: space(3) }}>
      <Label size={13} color={colors.textSoft}>
        اختر لوناً جاهزاً أو اكتب رمزه (مثل #F5B31B). يظهر عند الناس في المرة القادمة التي يفتحون فيها التطبيق.
      </Label>
      {(Object.keys(NAMES) as Key[]).map((k) => (
        <Card key={k} style={{ gap: space(2) }}>
          <View style={styles.row}>
            <View style={[styles.swatch, { backgroundColor: HEX.test(draft[k]) ? draft[k] : 'transparent' }]} />
            <View style={{ flex: 1 }}>
              <Label size={15} weight="bold">{NAMES[k].name}</Label>
              <Label size={12} color={colors.muted}>{NAMES[k].hint}</Label>
            </View>
          </View>
          <View style={styles.row}>
            {NAMES[k].presets.map((c) => (
              <Pressable key={c} accessibilityRole="radio" accessibilityLabel={c} accessibilityState={{ selected: draft[k].toUpperCase() === c }}
                onPress={() => setDraft((d) => ({ ...d, [k]: c }))}
                style={[styles.dot, { backgroundColor: c }, draft[k].toUpperCase() === c && styles.dotOn]} />
            ))}
          </View>
          <Field value={draft[k]} autoCapitalize="characters" autoCorrect={false} maxLength={7}
            onChangeText={(v) => setDraft((d) => ({ ...d, [k]: v.startsWith('#') ? v : `#${v}` }))} />
        </Card>
      ))}
      {/* A small preview built from the chosen colours. */}
      <View style={[styles.preview, { backgroundColor: draft.bg }]}>
        <View style={[styles.card, { backgroundColor: draft.surface }]}>
          <Label size={15} weight="bold" color={draft.text}>حساب كونكر مع بدلة X</Label>
          <Label size={16} weight="heavy" color={draft.gold}>$25.00</Label>
          <View style={[styles.btn, { backgroundColor: draft.primary }]}><Label size={14} weight="bold" color="#14110A">شراء آمن</Label></View>
          <View style={styles.row}>
            <Label size={12} color={draft.success}>تمّ الاستلام</Label>
            <Label size={12} color={draft.danger}>مرفوض</Label>
          </View>
        </View>
      </View>
      <View style={styles.row}>
        <Act label="حفظ الألوان" tone="ok" onPress={valid ? () => save(Object.fromEntries(changed.map((k) => [k, draft[k].toUpperCase()]))) : undefined} />
        <Act label="الألوان الأصلية" tone="plain" onPress={() => save({})} />
      </View>
      {JSON.stringify(readSavedTheme()) !== JSON.stringify(saved ?? {}) ? null : (
        <Act label="شاهد الألوان الآن (يعيد فتح التطبيق)" tone="plain" onPress={restart} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space(2) },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.lineStrong },
  dot: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' },
  dotOn: { borderWidth: 3, borderColor: '#FFFFFF' },
  preview: { padding: space(4), borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line },
  card: { padding: space(4), borderRadius: radius.md, gap: space(2) },
  btn: { height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
