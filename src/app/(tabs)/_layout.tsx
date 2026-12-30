import { Tabs } from 'expo-router/js-tabs';

import { useTheme } from '@/ui/theme';
import { TopTabs } from '@/ui/top-tabs';

export default function TabsLayout() {
  const theme = useTheme();
  return (
    <Tabs
      tabBar={(props) => <TopTabs {...props} />}
      screenOptions={{ headerShown: false, tabBarPosition: 'top', sceneStyle: { backgroundColor: theme.background } }}
    >
      <Tabs.Screen name="index" options={{ title: 'taTap' }} />
      <Tabs.Screen name="inbox" options={{ title: 'Inbox' }} />
      <Tabs.Screen name="friends" options={{ title: 'Friends' }} />
      <Tabs.Screen name="packs" options={{ title: 'Messages' }} />
    </Tabs>
  );
}
