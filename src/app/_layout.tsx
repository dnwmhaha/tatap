import {
  BricolageGrotesque_500Medium,
  BricolageGrotesque_700Bold,
  useFonts,
} from '@expo-google-fonts/bricolage-grotesque';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, View } from 'react-native';

import { useOpenedNotification } from '@/backend/push';
import { refreshAccount, startAccount } from '@/state/account';
import { dataStore, useDataStatus } from '@/state/data';
import { syncNow } from '@/state/sync';
import { ConfirmHost } from '@/ui/confirm';
import { Button, Txt } from '@/ui/kit';
import { font, useTheme } from '@/ui/theme';

void SplashScreen.preventAutoHideAsync();

export const unstable_settings = { initialRouteName: 'index' };

export default function RootLayout() {
  const theme = useTheme();
  const status = useDataStatus();
  // A font that fails to load falls back to the system font instead of blocking the app.
  const [fontsLoaded, fontError] = useFonts({ BricolageGrotesque_500Medium, BricolageGrotesque_700Bold });
  const ready = (fontsLoaded || fontError !== null) && status !== 'loading';

  useEffect(() => {
    void dataStore.getState().load();
    const stop = startAccount();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void refreshAccount();
      void syncNow();
    });
    return () => {
      stop();
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;
  if (status === 'unreadable') return <StorageFailed />;

  return (
    <>
      <StatusBar style="auto" />
      <ConfirmHost />
      <NotificationLinks />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.background },
          headerTintColor: theme.text,
          headerTitleStyle: { fontFamily: font.bold, fontSize: 19 },
          headerShadowVisible: false,
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: theme.background },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false, title: 'taTap' }} />
        <Stack.Screen name="person/[id]" options={{ title: 'Person' }} />
        <Stack.Screen name="packs" options={{ title: 'Messages' }} />
        <Stack.Screen name="pack/[id]" options={{ title: 'Pack' }} />
        <Stack.Screen name="friends" options={{ title: 'Friends' }} />
        <Stack.Screen name="inbox" options={{ title: 'Inbox' }} />
      </Stack>
    </>
  );
}

/** Mounted only once the navigator exists, so that it can navigate straight away. */
function NotificationLinks() {
  useOpenedNotification(() => router.navigate('/inbox'));
  return null;
}

function StorageFailed() {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: theme.background }}>
      <Txt variant="title">taTap can’t read this device’s storage</Txt>
      <Txt>Nothing has been changed. Free up some space if the device is full, then try again.</Txt>
      <Button kind="primary" label="Try again" onPress={() => void dataStore.getState().load()} />
    </View>
  );
}
