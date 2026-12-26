import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { loadPad, savePad } from '@/backend/api';

import { dataStore } from './data';
import { SYNC_KEY } from './data-store';
import { OtherAccountError, syncOnce, type OtherAccountChoice } from './sync-engine';

const AFTER_EDIT_MS = 1_000;
const RETRY_MS = 30_000;

interface SyncStatus {
  /** Why the last sync failed, or null when this device is up to date. */
  problem: string | null;
  /** Syncing waits for the user to say what happens to another account's people. */
  mustChoose: boolean;
}
const upToDate: SyncStatus = { problem: null, mustChoose: false };
export const useSync = create<SyncStatus>(() => upToDate);

let userId: string | null = null;
let running: Promise<void> | null = null;
let again = false;
let choice: OtherAccountChoice | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function schedule(delay: number): void {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delay);
}

/** Syncs now, or once more after the sync that is already running. */
export function syncNow(): Promise<void> {
  if (!userId) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  clearTimeout(timer);
  running = run(userId).finally(() => {
    running = null;
  });
  return running;
}

async function run(id: string): Promise<void> {
  const stillSignedIn = () => userId === id;
  do {
    again = false;
    try {
      await syncOnce(id, {
        storage: AsyncStorage,
        store: dataStore,
        remote: { load: () => loadPad(id), save: savePad },
        stillSignedIn,
        otherAccount: choice,
      });
      if (stillSignedIn()) useSync.setState(upToDate);
    } catch (error) {
      if (!stillSignedIn()) return;
      if (error instanceof OtherAccountError) {
        useSync.setState({ problem: null, mustChoose: true });
        return;
      }
      useSync.setState({ problem: error instanceof Error ? error.message : 'Could not sync.' });
      schedule(RETRY_MS);
      return;
    }
  } while (again && stillSignedIn());
}

export function chooseForOtherAccount(answer: OtherAccountChoice): Promise<void> {
  choice = answer;
  useSync.setState({ mustChoose: false });
  return syncNow();
}

/** Syncs for this account until the returned function is called. */
export function startSync(id: string): () => void {
  userId = id;
  choice = null;
  const unsubscribe = dataStore.subscribe((state, previous) => {
    // Changes that come from a sync also land here. The extra sync finds nothing to do.
    if (state.data !== previous.data && !running) schedule(AFTER_EDIT_MS);
    else if (state.data !== previous.data) again = true;
  });
  // If another account's sync is still finishing, start after it.
  void (running ?? Promise.resolve()).then(syncNow);
  return () => {
    unsubscribe();
    clearTimeout(timer);
    userId = null;
    useSync.setState(upToDate);
  };
}

/** After deleting an account: what is on this device now belongs to no account. */
export async function forgetSync(): Promise<void> {
  await AsyncStorage.removeItem(SYNC_KEY);
}
