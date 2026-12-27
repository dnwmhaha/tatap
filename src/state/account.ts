import { create } from 'zustand';

import * as api from '@/backend/api';
import { hasStoredSession, supabase } from '@/backend/client';
import { disablePush, enablePush, forgetPush } from '@/backend/push';
import { newTaps, type Friend, type Profile, type ReceivedTap } from '@/backend/rows';
import { notifyDesktop } from '@/desktop/bridge';

import { forgetSync, startSync, syncNow } from './sync';

interface Account {
  /** 'offline' means signed in, but the session cannot be refreshed until the server is reachable. */
  phase: 'unavailable' | 'loading' | 'offline' | 'signed-out' | 'signed-in';
  userId: string | null;
  /** Null until the first load finishes, or until a handle has been chosen. */
  profile: Profile | null;
  friends: Friend[];
  inbox: ReceivedTap[];
  /** False until the first load for this user succeeds. */
  loaded: boolean;
  /** Whether the server will notify this device. */
  pushOn: boolean;
  problem: string | null;
}

const signedOut = { userId: null, profile: null, friends: [], inbox: [], loaded: false, pushOn: false, problem: null };

export const useAccount = create<Account>(() => ({
  ...signedOut,
  phase: supabase ? 'loading' : 'unavailable',
}));

const RETRY_MS = 30_000;
let latestRefresh = 0;
let retry: ReturnType<typeof setTimeout> | undefined;

export async function refreshAccount(): Promise<void> {
  const { userId } = useAccount.getState();
  clearTimeout(retry);
  if (!userId) return;
  // Refreshes can overlap. Only the one that started last has the newest data.
  const refresh = ++latestRefresh;
  const outdated = () => refresh !== latestRefresh || useAccount.getState().userId !== userId;
  try {
    const [profile, friends, inbox] = await Promise.all([
      api.loadProfile(userId),
      api.loadFriends(userId),
      api.loadInbox(userId),
    ]);
    if (outdated()) return;
    const before = useAccount.getState();
    // Phones get a push notification instead. The first load is not news.
    if (before.loaded) newTaps(before.inbox, inbox).forEach(notifyDesktop);
    useAccount.setState({ profile, friends, inbox, loaded: true, problem: null });
    // Registering needs a profile, so a new account cannot do it at sign-in. Best
    // effort: without it taps still arrive, just not as notifications.
    if (profile) turnOnPush({ ask: false }).catch(() => undefined);
  } catch (error) {
    if (outdated()) return;
    useAccount.setState({ problem: error instanceof Error ? error.message : 'Could not load your account.' });
    // A tap may be waiting, and nothing else would look for it while the app stays open.
    retry = setTimeout(() => void refreshAccount(), RETRY_MS);
  }
}

export async function turnOnPush({ ask }: { ask: boolean }): Promise<void> {
  const { userId, pushOn } = useAccount.getState();
  if (pushOn) return;
  const registered = await enablePush({ ask });
  if (useAccount.getState().userId === userId) useAccount.setState({ pushOn: registered });
}

/** Follows sign-in state for as long as the app runs. Returns a function that stops. */
export function startAccount(): () => void {
  if (!supabase) return () => undefined;
  let stopListening = () => {};

  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    const userId = session?.user.id ?? null;
    const previous = useAccount.getState();
    const settled = previous.phase === 'signed-in' || previous.phase === 'signed-out';
    if (settled && previous.userId === userId) return;

    stopListening();
    stopListening = () => {};
    useAccount.setState({ ...signedOut, userId, phase: userId ? 'signed-in' : 'signed-out' });
    if (!userId) {
      // Without a session the server cannot be asked to stop notifying this phone.
      if (event === 'SIGNED_OUT') forgetPush().catch(() => undefined);
      if (event === 'INITIAL_SESSION') void noteIfOffline();
      return;
    }

    // Supabase holds a lock during this callback, so its client can only be used after it returns.
    setTimeout(() => {
      if (useAccount.getState().userId !== userId) return;
      const stopSync = startSync(userId);
      const stopServer = api.onServerChange(userId, {
        onTap: () => void refreshAccount(),
        onPad: () => void syncNow(),
      });
      stopListening = () => {
        stopSync();
        stopServer();
      };
      void refreshAccount();
    }, 0);
  });

  return () => {
    stopListening();
    data.subscription.unsubscribe();
  };
}

async function noteIfOffline(): Promise<void> {
  if ((await hasStoredSession()) && useAccount.getState().phase === 'signed-out') {
    useAccount.setState({ phase: 'offline' });
  }
}

export async function signOut(): Promise<void> {
  // If this fails the device could keep receiving this account's taps, so let the error stop the sign-out.
  await disablePush();
  // Last chance to send unsynced edits. Offline, they stay on this device.
  await Promise.race([syncNow(), new Promise((resolve) => setTimeout(resolve, 5_000))]);
  await api.signOut();
}

export async function deleteAccount(): Promise<void> {
  const { userId } = useAccount.getState();
  await api.deleteAccount();
  if (userId) await forgetSync(userId);
}

export async function markInboxRead(): Promise<void> {
  const unread = useAccount.getState().inbox.filter((tap) => !tap.read).map((tap) => tap.id);
  if (unread.length === 0) return;
  await api.markTapsRead(unread);
  useAccount.setState(({ inbox }) => ({
    inbox: inbox.map((tap) => (unread.includes(tap.id) ? { ...tap, read: true } : tap)),
  }));
}
