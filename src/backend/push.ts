import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { isDevice } from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { registerPushToken, unregisterPushToken } from './api';

export const pushSupported = true;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

// Kept on disk: signing out must unregister the token even after a restart.
const TOKEN_KEY = 'tatap.push-token';

/**
 * Registers this device for the signed-in account. Asks for permission only when
 * `ask` is set, which must follow a tap by the user. Resolves to whether the server
 * will now notify this device. When asking, rejects with a readable reason instead
 * of resolving to false.
 */
export async function enablePush({ ask }: { ask: boolean }): Promise<boolean> {
  if (Platform.OS === 'android') {
    // Must match channelId in supabase/functions/send-tap. Android also needs a
    // channel to exist before it will show the permission prompt.
    await Notifications.setNotificationChannelAsync('taps', {
      name: 'Taps from people',
      importance: AndroidImportance.HIGH,
    });
  }
  const granted =
    (await Notifications.getPermissionsAsync()).granted ||
    (ask && (await Notifications.requestPermissionsAsync()).granted);
  if (!granted) {
    if (ask) throw new Error("Notifications are off for taTap. Turn them on in your phone's settings.");
    return false;
  }
  const projectId = (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId;
  if (!isDevice || !projectId) {
    if (ask) throw new Error('Notifications need a real device and a build made with EAS.');
    return false;
  }
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  await AsyncStorage.setItem(TOKEN_KEY, data);
  await registerPushToken(data);
  return true;
}

/** Call before signing out, while the server still knows who is asking. */
export async function disablePush(): Promise<void> {
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  if (!token) return;
  await unregisterPushToken(token);
  await AsyncStorage.removeItem(TOKEN_KEY);
}

/**
 * Call after the server ended the session, for example because the user signed out
 * everywhere. Does nothing after a normal sign-out, which has already unregistered.
 */
export async function forgetPush(): Promise<void> {
  if (!(await AsyncStorage.getItem(TOKEN_KEY))) return;
  await Notifications.unregisterForNotificationsAsync();
  await AsyncStorage.removeItem(TOKEN_KEY);
}

/** Runs `open` when the user opens a tap's notification, including one that launched the app. */
export function useOpenedNotification(open: () => void): void {
  const response = Notifications.useLastNotificationResponse();
  const openedId = response?.notification.request.identifier;
  useEffect(() => {
    if (openedId) open();
    // `open` is left out: only a newly opened notification should navigate.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openedId]);
}
