import { router, Stack } from 'expo-router';
import { EmptyState } from '../src/components/kit';
import { Screen, ScreenHeader } from '../src/components/ui';

/** A link to something that is gone (or a typo in the address): say so in Arabic and offer the way home. */
export default function NotFound() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'غير موجودة' }} />
      <ScreenHeader title="الصفحة غير موجودة" />
      <EmptyState text="هذا الرابط غير صحيح، أو أن الصفحة لم تعد موجودة." icon="compass-outline" action="العودة إلى الرئيسية" onAction={() => router.replace('/')} />
    </Screen>
  );
}
