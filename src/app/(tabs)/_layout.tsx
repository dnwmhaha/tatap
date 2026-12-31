import { Tabs } from 'expo-router/js-tabs';
import { View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { TabBar } from '@/ui/tab-bar';
import { brand, useTheme } from '@/ui/theme';

export default function TabsLayout() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1 }}>
      {/* The clock and battery icons are white, so they need navy behind them. */}
      <View style={{ height: insets.top, backgroundColor: brand.shellDeep }} />
      <Tabs
        tabBar={(props) => <TabBar {...props} />}
        // The strip above and the tab bar already keep screens clear of the notch and home indicator.
        screenLayout={({ children }) => (
          <SafeAreaInsetsContext.Provider value={{ ...insets, top: 0, bottom: 0 }}>
            {children}
          </SafeAreaInsetsContext.Provider>
        )}
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: theme.background } }}
      >
        <Tabs.Screen name="index" options={{ title: 'taTap' }} />
        <Tabs.Screen name="inbox" options={{ title: 'Inbox' }} />
        <Tabs.Screen name="friends" options={{ title: 'Friends' }} />
        <Tabs.Screen name="packs" options={{ title: 'Messages' }} />
      </Tabs>
    </View>
  );
}
