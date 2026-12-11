import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { colors, fonts } from '../../src/theme';
import { ar } from '../../src/i18n/ar';
import { useNotifications } from '../../src/lib/notifications';

const icon = (name: keyof typeof Ionicons.glyphMap) =>
  ({ color, focused }: { color: import('react-native').ColorValue; focused: boolean }) =>
    <Ionicons name={(focused ? name : `${name}-outline`) as keyof typeof Ionicons.glyphMap} size={24} color={color as string} />;

export default function TabsLayout() {
  // One «new message» notification per conversation, so this counts conversations with unread messages.
  const { items } = useNotifications();
  const unreadChats = items.filter((n) => n.kind === 'new_message' && !n.read).length;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primaryBright,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.tabBar, borderTopColor: colors.line, height: 84, paddingTop: 8 },
        tabBarLabelStyle: { fontFamily: fonts.bold, fontSize: 12 },
        sceneStyle: { backgroundColor: colors.bg },
      }}>
      <Tabs.Screen name="index" options={{ title: ar.tabs.home, tabBarIcon: icon('home') }} />
      <Tabs.Screen name="orders" options={{ title: ar.tabs.orders, tabBarIcon: icon('bag-handle') }} />
      <Tabs.Screen name="chats" options={{ title: ar.tabs.chats, tabBarIcon: icon('chatbubbles'), tabBarBadge: unreadChats || undefined }} />
      <Tabs.Screen name="wallet" options={{ title: ar.tabs.wallet, tabBarIcon: icon('wallet') }} />
      <Tabs.Screen name="more" options={{ title: ar.tabs.more, tabBarIcon: icon('ellipsis-horizontal') }} />
    </Tabs>
  );
}
