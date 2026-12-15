import { useLocalSearchParams } from 'expo-router';
import { Linking, Pressable, View } from 'react-native';
import { Card, Label, Screen, ScreenHeader } from '../../src/components/ui';
import legalAr from '../../src/data/legal.json';
import legalEn from '../../src/data/legal_en.json';
import { isEn } from '../../src/lib/lang';

const legal = isEn ? legalEn : legalAr;
import { colors, space } from '../../src/theme';

/** Terms and privacy policy; the same text is published as a web page for the App Store. */
export default function LegalScreen() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const d = doc === 'privacy' ? legal.privacy : legal.terms;
  const url = `https://inzal.unimate.my/${doc === 'privacy' ? 'privacy' : 'terms'}`;
  return (
    <Screen>
      <ScreenHeader title={d.title} />
      <Label size={12} color={colors.muted}>{`آخر تحديث: ${legal.updated}`}</Label>
      <Label size={14} color={colors.textSoft} style={{ marginTop: space(3) }}>{d.intro}</Label>
      <View style={{ gap: space(3), marginTop: space(4) }}>
        {d.sections.map((s) => (
          <Card key={s.h} style={{ gap: space(2) }}>
            <Label size={15} weight="heavy">{s.h}</Label>
            {s.p.map((t) => <Label key={t} size={14} color={colors.textSoft}>{`• ${t}`}</Label>)}
          </Card>
        ))}
      </View>
      <Pressable accessibilityRole="link" onPress={() => Linking.openURL(url)} style={{ marginTop: space(4), alignSelf: 'center' }}>
        <Label size={12} color={colors.muted}>{`النسخة المنشورة: ${url.replace('https://', '')}`}</Label>
      </Pressable>
    </Screen>
  );
}
