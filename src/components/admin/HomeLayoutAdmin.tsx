import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { adminSetSiteConfig, defaultHomeLayout, fetchHomeLayout, HOME_BLOCK_NAMES, type HomeBlock } from '../../lib/siteConfig';
import { useQuery } from '../../lib/useQuery';
import { colors, space } from '../../theme';
import { Chip } from '../kit';
import { Card, Label, Toggle } from '../ui';
import { Act, type AdminAct } from './parts';

/** What the home screen shows, in which order; the search bar and the top bar always stay first. */
export function HomeLayoutAdmin({ act }: { act: AdminAct }) {
  const { data: saved, reload } = useQuery(fetchHomeLayout, defaultHomeLayout);
  const [rows, setRows] = useState<HomeBlock[]>(saved);
  useEffect(() => { setRows(saved); }, [saved]);
  const dirty = JSON.stringify(rows) !== JSON.stringify(saved);
  const set = (i: number, patch: Partial<HomeBlock>) => setRows((r) => r.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const move = (i: number, d: -1 | 1) => setRows((r) => {
    const j = i + d;
    if (j < 0 || j >= r.length) return r;
    const n = [...r];
    [n[i], n[j]] = [n[j], n[i]];
    return n;
  });

  return (
    <View style={{ gap: space(3) }}>
      <Label size={13} color={colors.textSoft}>
        الشريط العلوي والبحث يبقيان في الأعلى دائماً. رتّب الباقي بالأسهم، وأطفئ ما لا تريده، ثم اضغط «حفظ». يتغيّر عند الناس فوراً.
      </Label>
      {rows.map((b, i) => (
        <Card key={b.id} style={{ gap: space(2), opacity: b.on ? 1 : 0.6 }}>
          <View style={styles.row}>
            <View style={{ gap: 2 }}>
              <Pressable accessibilityRole="button" accessibilityLabel="للأعلى" hitSlop={6} onPress={() => move(i, -1)} disabled={i === 0}>
                <Ionicons name="chevron-up" size={20} color={i === 0 ? colors.line : colors.textSoft} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="للأسفل" hitSlop={6} onPress={() => move(i, 1)} disabled={i === rows.length - 1}>
                <Ionicons name="chevron-down" size={20} color={i === rows.length - 1 ? colors.line : colors.textSoft} />
              </Pressable>
            </View>
            <Label size={15} weight="bold" style={{ flex: 1 }}>{HOME_BLOCK_NAMES[b.id]}</Label>
            <Toggle value={b.on} onValueChange={(on) => set(i, { on })} />
          </View>
          {b.on && b.id === 'sections' && (
            <View style={styles.row}>
              <Label size={13} color={colors.textSoft}>في كل سطر:</Label>
              <Chip label="4 أقسام" active={(b.columns ?? 4) === 4} onPress={() => set(i, { columns: 4 })} />
              <Chip label="3 أقسام (أكبر)" active={b.columns === 3} onPress={() => set(i, { columns: 3 })} />
            </View>
          )}
          {b.on && b.id === 'stores' && (
            <View style={styles.row}>
              <Label size={13} color={colors.textSoft}>عدد المتاجر:</Label>
              {[2, 4, 6, 8].map((n) => <Chip key={n} label={String(n)} active={(b.count ?? 4) === n} onPress={() => set(i, { count: n })} />)}
            </View>
          )}
          {b.on && b.id === 'how' && <Label size={12} color={colors.muted}>يظهر للزوار غير المسجّلين، أو حين لا توجد متاجر وعروض.</Label>}
        </Card>
      ))}
      <View style={styles.row}>
        <Act label="حفظ" tone="ok" onPress={dirty ? () => act(async () => { await adminSetSiteConfig('home_layout', rows); await reload(); }) : undefined} />
        <Act label="الترتيب الأصلي" tone="plain" onPress={() => setRows(defaultHomeLayout)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space(2) },
});
