import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { AccountCard, Chip, EmptyState } from '../components/kit';
import { fetchAccountListings } from '../data/api';
import { useQuery } from '../lib/useQuery';
import { Label, Num, Screen, ScreenHeader } from '../components/ui';
import { rankNames, type AccountListing, type Rank } from '../data/mock';
import { ar } from '../i18n/ar';
import { colors, fonts, radius, space } from '../theme';
import { textStart } from '../lib/rtl';

type Sort = 'new' | 'cheap' | 'expensive';
const ranks: Rank[] = ['conqueror', 'ace_dominator', 'ace_master', 'ace'];
const sorts: { key: Sort; label: string }[] = [
  { key: 'new', label: 'الأحدث' }, { key: 'cheap', label: 'الأرخص' }, { key: 'expensive', label: 'الأغلى' },
];

export function AccountsScreen() {
  const [rank, setRank] = useState<Rank | null>(null);
  const [sort, setSort] = useState<Sort>('new');
  const [xOnly, setXOnly] = useState(false);
  const [q, setQ] = useState('');

  const { data: rows, loading } = useQuery<AccountListing[]>(
    () => fetchAccountListings({ rank, xSuitsOnly: xOnly, q: q.trim(), sort }), [], [rank, xOnly, q, sort]);

  return (
    <Screen>
      <ScreenHeader title={ar.accounts.title} />
      <View style={styles.search}>
        <Ionicons name="search" size={20} color={colors.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder={ar.searchPlaceholder} placeholderTextColor={colors.muted}
          style={styles.input} accessibilityLabel={ar.searchPlaceholder} />
        <Ionicons name="options-outline" size={22} color="#A78BFA" />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}
        contentContainerStyle={{ gap: space(2), paddingHorizontal: space(4) }}>
        <Chip label={ar.accounts.allRanks} active={!rank} onPress={() => setRank(null)} />
        {ranks.map((r) => <Chip key={r} label={rankNames[r]} active={rank === r} onPress={() => setRank(r)} />)}
        <Chip label={ar.accounts.xsuits} icon="sparkles" active={xOnly} onPress={() => setXOnly((v) => !v)} />
      </ScrollView>

      <View style={styles.bar}>
        <View style={styles.count}>
          <Num size={15}>{rows.length}</Num>
          <Label size={14} color={colors.muted}>{ar.accounts.results}</Label>
        </View>
        <View style={{ flexDirection: 'row', gap: space(2) }}>
          {sorts.map((s) => <Chip key={s.key} label={s.label} active={sort === s.key} onPress={() => setSort(s.key)} />)}
        </View>
      </View>

      <View style={styles.grid}>
        {rows.map((a) => <AccountCard key={a.id} a={a} />)}
        {!loading && rows.length === 0 && <View style={{ width: '100%' }}><EmptyState text="ما في حسابات معروضة بهالفلتر لسا" icon="search-outline" /></View>}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row', alignItems: 'center', gap: space(2), height: 50, borderRadius: radius.pill,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, paddingHorizontal: space(4),
  },
  input: { flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 15, textAlign: textStart, outlineStyle: 'none' } as never,
  chipsRow: { marginTop: space(3), marginHorizontal: -space(4) },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space(4), marginBottom: space(3) },
  count: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space(3) },
});
