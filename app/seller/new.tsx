import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Chip, Field } from '../../src/components/kit';
import { Button, Card, Label, Screen, ScreenHeader } from '../../src/components/ui';
import { categoryIcons, categoryOrder, rankNames, type CategoryKey, type Rank } from '../../src/data/mock';
import { ar } from '../../src/i18n/ar';
import { colors, radius, space } from '../../src/theme';

const ranks = Object.keys(rankNames) as Rank[];

export default function NewListing() {
  const [cat, setCat] = useState<CategoryKey>('accounts');
  const [rank, setRank] = useState<Rank>('conqueror');

  return (
    <Screen>
      <ScreenHeader title={ar.newListing.title} />
      <Label size={15} weight="heavy" style={{ marginBottom: space(3) }}>{ar.newListing.category}</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space(4) }}
        contentContainerStyle={{ gap: space(2), paddingHorizontal: space(4) }}>
        {categoryOrder.map((k) => (
          <Pressable key={k} accessibilityRole="radio" accessibilityState={{ selected: cat === k }} onPress={() => setCat(k)}>
            <Card active={cat === k} style={styles.cat}>
              <Image source={categoryIcons[k]} style={{ width: 44, height: 44 }} contentFit="contain" />
              <Label size={12} weight="bold" align="center">{ar.categories[k]}</Label>
            </Card>
          </Pressable>
        ))}
      </ScrollView>

      <View style={{ gap: space(4), marginTop: space(5) }}>
        <Pressable accessibilityRole="button" accessibilityLabel={ar.newListing.addPhotos} style={styles.photos}>
          <Ionicons name="images-outline" size={30} color="#A78BFA" />
          <Label size={14} weight="bold" color={colors.textSoft}>{ar.newListing.addPhotos}</Label>
        </Pressable>
        <Field label={ar.newListing.name} placeholder="مثال: حساب كونكر مع 5 بدلات X" />
        <Field label={ar.newListing.price} icon="logo-usd" keyboardType="decimal-pad" placeholder="0.00" />

        {cat === 'accounts' && (
          <Card style={{ gap: space(4) }}>
            <Label size={15} weight="heavy">{ar.newListing.specs}</Label>
            <Label size={13} color={colors.textSoft}>{ar.newListing.rank}</Label>
            <View style={styles.wrap}>{ranks.map((r) => <Chip key={r} label={rankNames[r]} active={rank === r} onPress={() => setRank(r)} />)}</View>
            <View style={styles.two}>
              <View style={{ flex: 1 }}><Field label="المستوى" keyboardType="number-pad" placeholder="75" /></View>
              <View style={{ flex: 1 }}><Field label="الكولكشن" keyboardType="number-pad" placeholder="98" /></View>
            </View>
            <View style={styles.two}>
              <View style={{ flex: 1 }}><Field label="بدلات X" keyboardType="number-pad" placeholder="0" /></View>
              <View style={{ flex: 1 }}><Field label="أسلحة مطورة" keyboardType="number-pad" placeholder="0" /></View>
            </View>
          </Card>
        )}

        <Field label={ar.newListing.description} multiline placeholder="اكتب تفاصيل المنتج وطريقة التسليم" />
      </View>
      <Button label={ar.newListing.publish} icon="cloud-upload" variant="gold" style={{ marginTop: space(5) }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  cat: { width: 92, alignItems: 'center', gap: space(1), paddingVertical: space(3), paddingHorizontal: space(1) },
  photos: {
    height: 130, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.lineStrong,
    alignItems: 'center', justifyContent: 'center', gap: space(2), backgroundColor: colors.surface,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  two: { flexDirection: 'row', gap: space(3) },
});
