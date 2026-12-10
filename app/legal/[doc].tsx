import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { Card, Label, Screen, ScreenHeader } from '../../src/components/ui';
import legal from '../../src/data/legal.json';
import { colors, space } from '../../src/theme';

/** Terms and privacy policy; the same text is published as a web page for the App Store. */
export default function LegalScreen() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const d = doc === 'privacy' ? legal.privacy : legal.terms;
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
    </Screen>
  );
}
