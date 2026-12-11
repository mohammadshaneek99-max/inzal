import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';
import { fetchMetroItems, metroKindNames, saveMetroItem, type MetroItem, type MetroKind } from '../../data/api';
import { pickMedia, publicUrl, uploadFile } from '../../lib/upload';
import { useQuery } from '../../lib/useQuery';
import { colors, space } from '../../theme';
import { Chip, Field } from '../kit';
import { Card, Label, Toggle } from '../ui';
import { Act, adminStyles, type AdminAct } from './parts';

const kinds = Object.keys(metroKindNames) as MetroKind[];

/**
 * The Metro Royale catalog sellers pick from: names, pictures, kind, and which items are rare
 * (rare items can only be listed by ID-verified stores). Hidden items stay on old listings.
 */
export function MetroAdmin({ act }: { act: AdminAct }) {
  const { data: items, reload } = useQuery(() => fetchMetroItems(true), [] as MetroItem[]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [newKey, setNewKey] = useState('');
  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState<MetroKind>('melee');
  const [newRare, setNewRare] = useState(true);

  const save = (m: MetroItem, patch: Partial<MetroItem>) => act(async () => { await saveMetroItem({ ...m, ...patch }); await reload(); });
  const pickImage = (m: MetroItem) => act(async () => {
    const [p] = await pickMedia();
    if (!p) return;
    const path = await uploadFile('listing-media', 'metro', p);
    await saveMetroItem({ ...m, image: publicUrl('listing-media', path) });
    await reload();
  });
  const validNew = /^[a-z0-9_]{2,40}$/.test(newKey) && newName.trim().length > 0 && !items.some((m) => m.key === newKey);

  return (
    <View style={{ gap: space(3) }}>
      <Card style={{ gap: space(2), borderColor: colors.gold }}>
        <Label size={14} weight="heavy">غرض جديد (مثلاً نادرة الموسم)</Label>
        <Field placeholder="المفتاح بالإنجليزية (مثل: dragon_blade)" autoCapitalize="none" value={newKey} onChangeText={setNewKey} />
        <Field placeholder="الاسم بالعربية" value={newName} onChangeText={setNewName} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {kinds.map((k) => <Chip key={k} label={metroKindNames[k]} active={newKind === k} onPress={() => setNewKind(k)} />)}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
          <Toggle value={newRare} onValueChange={setNewRare} />
          <Label size={13} style={{ flex: 1 }}>نادرة (لا يبيعها إلا متجر موثّق بالهوية)</Label>
        </View>
        <Act label="أضف" tone="ok" onPress={validNew ? () => act(async () => {
          await saveMetroItem({ key: newKey, name: newName.trim(), kind: newKind, rare: newRare, image: null, active: true, sort: newRare ? 0 : items.length + 100 });
          setNewKey(''); setNewName(''); await reload();
        }) : undefined} />
      </Card>

      {items.map((m) => (
        <Card key={m.key} style={{ gap: space(2), opacity: m.active ? 1 : 0.55, borderColor: m.rare ? colors.gold : undefined }}>
          <View style={adminStyles.top}>
            {m.image ? <Image source={{ uri: m.image }} style={adminStyles.thumb} contentFit="cover" />
              : <View style={[adminStyles.thumb, { backgroundColor: colors.surface }]} />}
            <View style={{ flex: 1, gap: space(1) }}>
              <Field value={names[m.key] ?? m.name} onChangeText={(v) => setNames((n) => ({ ...n, [m.key]: v }))} />
              <Label size={12} color={colors.muted}>{`${metroKindNames[m.kind]}${m.rare ? ' • نادرة' : ''}${m.active ? '' : ' • مخفي'}`}</Label>
            </View>
          </View>
          <View style={adminStyles.acts}>
            <Act label="صورة" tone="plain" onPress={() => pickImage(m)} />
            <Act label="حفظ الاسم" tone="ok" onPress={() => save(m, { name: (names[m.key] ?? m.name).trim() })} />
            <Act label={m.rare ? 'غير نادرة' : 'نادرة'} tone="plain" onPress={() => save(m, { rare: !m.rare })} />
            <Act label={m.active ? 'أخفِ' : 'أظهر'} tone={m.active ? 'no' : 'ok'} onPress={() => save(m, { active: !m.active })} />
          </View>
        </Card>
      ))}
    </View>
  );
}
