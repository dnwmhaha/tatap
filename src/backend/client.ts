import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

const SESSION_KEY = 'tatap.session';

/** Null when the build has no backend. Everything except in-app taps still works. */
export const supabase =
  url && key
    ? createClient(url, key, {
        auth: {
          storage: AsyncStorage,
          storageKey: SESSION_KEY,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
      })
    : null;

/**
 * True when someone is signed in but the session could not be refreshed, which is
 * what happens when the app opens offline. Supabase reports that as no session.
 */
export async function hasStoredSession(): Promise<boolean> {
  return (await AsyncStorage.getItem(SESSION_KEY)) !== null;
}

// Timers do not run in the background, so refresh the session only while the app is open.
if (supabase && Platform.OS !== 'web') {
  const { auth } = supabase;
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void auth.startAutoRefresh();
    else void auth.stopAutoRefresh();
  });
}
