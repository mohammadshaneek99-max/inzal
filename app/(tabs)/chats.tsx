import { router } from 'expo-router';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, GradientButton, Label, ScreenHeader } from '../../src/components/ui';
import { colors, space } from '../../src/theme';

// Built in the next design round; kept as a clear placeholder so every tab works.
export default function Screen() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScreenHeader title="المحادثات" back={false} />
      <View style={{ padding: space(4), gap: space(3) }}>
        <Card><Label color={colors.textSoft}>هاي الشاشة بالجولة الجاية من التصميم.</Label></Card>
        <GradientButton label="شوف تفاصيل طلب تجريبي" icon="receipt" onPress={() => router.push('/order/INZ-482915')} />
      </View>
    </SafeAreaView>
  );
}
