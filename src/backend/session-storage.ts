import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { desktopSession } from '@/desktop/bridge';

/** Set on a computer whose keychain cannot be used. */
export const useSessionProblem = create<string | null>(() => null);

const memory = new Map<string, string>();

/** The desktop app encrypts the session with a key from the system keychain. */
const desktopStorage = desktopSession && {
  async getItem(key: string): Promise<string | null> {
    const known = memory.get(key);
    if (known !== undefined) return known;
    try {
      return await desktopSession!.get();
    } catch {
      useSessionProblem.setState(
        'taTap could not open this computer’s keychain, so it cannot tell whether you are signed in. ' +
          'Allow access to the keychain and try again, or sign in below.',
        true,
      );
      return null;
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    memory.set(key, value);
    try {
      await desktopSession!.set(value);
      useSessionProblem.setState(null, true);
    } catch {
      useSessionProblem.setState(
        'taTap could not use this computer’s keychain, so you will need to sign in again next time.',
        true,
      );
    }
  },
  async removeItem(key: string): Promise<void> {
    memory.delete(key);
    await desktopSession!.remove();
  },
};

// Supabase also stores a short-lived PKCE verifier under other keys. taTap signs in
// with typed codes, so the session is the only value that ever reaches this.
export const sessionStorage = desktopStorage ?? AsyncStorage;
