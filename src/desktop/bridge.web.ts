import { invoke, isTauri } from '@tauri-apps/api/core';
import { Linking } from 'react-native';

import type { ReceivedTap } from '@/backend/rows';

import type { DesktopSession } from './bridge';

// The same web build runs in browsers and in the desktop app. Commands are
// implemented in desktop/src/lib.rs.
export const inDesktopApp = isTauri();

export const desktopSession: DesktopSession | null = inDesktopApp
  ? {
      get: () => invoke<string | null>('session_get'),
      set: (value) => invoke('session_set', { value }),
      remove: () => invoke('session_remove'),
    }
  : null;

export const openUrl = (url: string): Promise<unknown> =>
  inDesktopApp ? invoke('open_hand_off', { url }) : Linking.openURL(url);

/** The shell stays quiet when the window is already in front. */
export function notifyDesktop(tap: ReceivedTap): void {
  if (!inDesktopApp) return;
  const body = tap.emoji ? `${tap.emoji} ${tap.body}` : tap.body;
  invoke('notify_tap', { sender: tap.senderName, body }).catch(() => undefined);
}
