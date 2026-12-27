import { Linking } from 'react-native';

import type { ReceivedTap } from '@/backend/rows';

// What the app asks of the Rust desktop shell. bridge.web.ts has the real one.

export interface DesktopSession {
  get(): Promise<string | null>;
  set(value: string): Promise<void>;
  remove(): Promise<void>;
}

export const inDesktopApp = false;
export const desktopSession: DesktopSession | null = null;
export const openUrl = (url: string): Promise<unknown> => Linking.openURL(url);
export const notifyDesktop = (_tap: ReceivedTap): void => undefined;
