import { Roboto_300Light, Roboto_400Regular, Roboto_500Medium, useFonts } from '@expo-google-fonts/roboto';
import { RobotoCondensed_700Bold } from '@expo-google-fonts/roboto-condensed';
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
import { brand, font, useTheme } from '@/ui/theme';

void SplashScreen.preventAutoHideAsync();

export const unstable_settings = { initialRouteName: '(tabs)' };

export default function RootLayout() {
  const theme = useTheme();
  const status = useDataStatus();
  // A font that fails to load falls back to the system font instead of blocking the app.
  const [fontsLoaded, fontError] = useFonts({
    Roboto_300Light,
    Roboto_400Regular,
    Roboto_500Medium,
    RobotoCondensed_700Bold,
  });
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
      <StatusBar style="light" />
      <ConfirmHost />
      <NotificationLinks />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: brand.shell },
          headerTintColor: brand.onShell,
          headerTitleAlign: 'center',
          headerTitleStyle: { fontFamily: font.regular, fontSize: 19 },
          headerShadowVisible: false,
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: theme.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'taTap' }} />
        <Stack.Screen name="person/[id]" options={{ title: 'Person' }} />
        <Stack.Screen name="pack/[id]" options={{ title: 'Pack' }} />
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
