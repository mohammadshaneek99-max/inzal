import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Chip, Field, requireAuth } from '../../src/components/kit';
import { Button, Card, Label, Screen, ScreenHeader } from '../../src/components/ui';
import { categoryIcons, categoryOrder, rankNames, type CategoryKey, type Rank } from '../../src/data/mock';
import { createListing } from '../../src/data/api';
import { gunCatalog, linkLabels, regions, type LinkKind, type Region } from '../../src/data/filters';
import { ar } from '../../src/i18n/ar';
import { useAuth } from '../../src/lib/auth';
import { errorText } from '../../src/lib/errors';
import { isLive } from '../../src/lib/supabase';
import { router } from 'expo-router';
import { colors, radius, space } from '../../src/theme';

const ranks = Object.keys(rankNames) as Rank[];
type LinkState = 'changeable' | 'delayed' | 'locked' | 'none';
const linkStates: { key: LinkState; label: string }[] = [
  { key: 'changeable', label: 'بيتغيّر' }, { key: 'delayed', label: 'بعد فترة' }, { key: 'locked', label: 'مقفول' }, { key: 'none', label: 'مش مربوط' },
];

function NewListing() {
  const [cat, setCat] = useState<CategoryKey>('accounts');
  const [rank, setRank] = useState<Rank>('conqueror');
  const { profile } = useAuth();
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [level, setLevel] = useState('');
  const [collection, setCollection] = useState('');
  const [xSuits, setXSuits] = useState('');
  const [guns, setGuns] = useState('');
  const [region, setRegion] = useState<Region>('global');
  const [mythic, setMythic] = useState('');
  const [gunList, setGunList] = useState<string[]>([]);
  const [links, setLinks] = useState<Record<LinkKind, LinkState>>({ email: 'changeable', phone: 'changeable', facebook: 'none', twitter: 'none' });
  const [warranty, setWarranty] = useState('');
  const [eta, setEta] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Home grid keys map to database category slugs.
  const slugFor: Record<CategoryKey, string> = {
    accounts: 'accounts', uc: 'uc', popularity: 'popularity', cars: 'cars', services: 'services',
    conqueror: 'conqueror', metro: 'metro', xsuits: 'x-suits',
  };

  const publish = async () => {
    if (!isLive) return;
    if (!profile?.store_id) { setError('لازم يكون عندك متجر مفعّل أول.'); return; }
    setBusy(true); setError(null);
    try {
      await createListing({
        storeId: profile.store_id, categorySlug: slugFor[cat], title: title.trim(), price: Number(price),
        description: description.trim() || undefined,
        warrantyDays: warranty.trim() ? Number(warranty) || 0 : undefined,
        etaMinutes: eta.trim() ? Number(eta) || 0 : undefined,
        specs: cat === 'accounts' ? {
          rank, level: Number(level) || 1, collection: Number(collection) || 0, xSuits: Number(xSuits) || 0, guns: Number(guns) || 0,
          region, mythic: Number(mythic) || 0, gunList, links,
        } : undefined,
      });
      router.back();
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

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
        <Field label={ar.newListing.name} placeholder="مثال: حساب كونكر مع 5 بدلات X" value={title} onChangeText={setTitle} />
        <Field label={ar.newListing.price} icon="logo-usd" keyboardType="decimal-pad" placeholder="0.00" value={price} onChangeText={setPrice} />

        {cat === 'accounts' && (
          <Card style={{ gap: space(4) }}>
            <Label size={15} weight="heavy">{ar.newListing.specs}</Label>
            <Label size={13} color={colors.textSoft}>{ar.newListing.rank}</Label>
            <View style={styles.wrap}>{ranks.map((r) => <Chip key={r} label={rankNames[r]} active={rank === r} onPress={() => setRank(r)} />)}</View>
            <View style={styles.two}>
              <View style={{ flex: 1 }}><Field label="المستوى" keyboardType="number-pad" placeholder="75" value={level} onChangeText={setLevel} /></View>
              <View style={{ flex: 1 }}><Field label="الكولكشن" keyboardType="number-pad" placeholder="98" value={collection} onChangeText={setCollection} /></View>
            </View>
            <View style={styles.two}>
              <View style={{ flex: 1 }}><Field label="بدلات X" keyboardType="number-pad" placeholder="0" value={xSuits} onChangeText={setXSuits} /></View>
              <View style={{ flex: 1 }}><Field label="أسلحة مطورة" keyboardType="number-pad" placeholder="0" value={guns} onChangeText={setGuns} /></View>
            </View>
            <View style={styles.two}>
              <View style={{ flex: 1 }}><Field label="عدد الميثيك" keyboardType="number-pad" placeholder="0" value={mythic} onChangeText={setMythic} /></View>
              <View style={{ flex: 1, gap: space(2) }}>
                <Label size={14} weight="bold" color={colors.textSoft}>السيرفر</Label>
                <View style={styles.wrap}>{regions.map((r) => <Chip key={r.key} label={r.label} active={region === r.key} onPress={() => setRegion(r.key)} />)}</View>
              </View>
            </View>
            <Label size={13} color={colors.textSoft}>الأسلحة المطوّرة الموجودة بالحساب</Label>
            <View style={styles.wrap}>
              {gunCatalog.map((g) => (
                <Chip key={g.key} label={g.label} active={gunList.includes(g.key)}
                  onPress={() => setGunList((l) => (l.includes(g.key) ? l.filter((x) => x !== g.key) : [...l, g.key]))} />
              ))}
            </View>
            <Label size={13} color={colors.textSoft}>طرق الربط</Label>
            {(Object.keys(linkLabels) as LinkKind[]).map((k) => (
              <View key={k} style={{ gap: space(1) }}>
                <Label size={13} weight="bold">{linkLabels[k]}</Label>
                <View style={styles.wrap}>
                  {linkStates.map((st) => <Chip key={st.key} label={st.label} active={links[k] === st.key} onPress={() => setLinks((v) => ({ ...v, [k]: st.key }))} />)}
                </View>
              </View>
            ))}
          </Card>
        )}

        <View style={styles.two}>
          <View style={{ flex: 1 }}><Field label="الضمان (أيام)" keyboardType="number-pad" placeholder="7" value={warranty} onChangeText={setWarranty} /></View>
          <View style={{ flex: 1 }}><Field label="وقت التسليم (دقائق)" keyboardType="number-pad" placeholder="15" value={eta} onChangeText={setEta} /></View>
        </View>
        <Label size={12} color={colors.muted}>التسليم خلال 15 دقيقة أو أقل بيظهر للمشتري «تسليم فوري».</Label>
        <Field label={ar.newListing.description} multiline placeholder="اكتب تفاصيل المنتج وطريقة التسليم" value={description} onChangeText={setDescription} />
      </View>
      {error && <Label size={14} color={colors.danger} align="center" style={{ marginTop: space(3) }}>{error}</Label>}
      <Button label={busy ? '...' : ar.newListing.publish} icon="cloud-upload" variant="gold" style={{ marginTop: space(5) }} onPress={busy ? undefined : publish} />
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

export default requireAuth(NewListing, 'منتج جديد');
