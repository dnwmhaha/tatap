import { createStore } from 'zustand/vanilla';

import { initialData } from '@/core/curated';
import { mergeData, same } from '@/core/merge';
import { dataSchema, type Data } from '@/core/model';

export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

interface DataState {
  /** 'unreadable' means storage itself failed, so nothing is written until a load works. */
  status: 'loading' | 'ready' | 'unreadable';
  data: Data;
  /** Something the user should know about their saved data. */
  problem: string | null;
  /** Resolves to false if storage failed. Data that was already loaded stays usable. */
  load(): Promise<boolean>;
  update(change: (data: Data) => Data): void;
  /** Waits for every change so far to be saved. Resolves to whether the latest one was. */
  flush(): Promise<boolean>;
}

export const DATA_KEY = 'tatap.data';
/** Holds what the last sync saw. It only makes sense next to the data it describes. */
export const SYNC_KEY = 'tatap.sync';
export const BACKUP_KEY = 'tatap.data.unreadable';
const SAVE_PROBLEM = 'Your last change could not be saved on this device.';

function parse(raw: string): Data | null {
  try {
    return dataSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function createDataStore(storage: KeyValueStorage) {
  // Writes are chained so that an older one can never land after a newer one.
  let lastWrite: Promise<void> = Promise.resolve();
  let writes = 0;
  let saved = true;
  /** What storage held when it was last read or written. */
  let stored = initialData();

  return createStore<DataState>()((set, get) => ({
    status: 'loading',
    data: initialData(),
    problem: null,

    async load() {
      try {
        let raw: string | null;
        let seen: number;
        // A change made while reading is newer than what was read, so read again.
        do {
          await lastWrite;
          seen = writes;
          raw = await storage.getItem(DATA_KEY);
        } while (seen !== writes);
        const data = raw === null ? initialData() : parse(raw);
        // Starting fresh must not look like the user deleted everything, or the next
        // sync would delete it on their other devices too.
        if ((raw === null || !data) && (await storage.getItem(SYNC_KEY))) await storage.setItem(SYNC_KEY, '');
        // Keep the unreadable copy before anything can overwrite it.
        if (!data) await storage.setItem(BACKUP_KEY, raw ?? '');

        if (!saved) {
          // Another browser tab saved while a change here could not be. Keep both.
          const base = stored;
          if (raw !== null && data) stored = data;
          get().update((mine) => (raw !== null && data ? mergeData(base, mine, data) : mine));
          return true;
        }
        if (data) {
          stored = data;
          // Keep the same object when nothing changed, so that nobody reacts to a reload.
          const current = get().data;
          set({ status: 'ready', data: same(data, current) ? current : data, problem: null });
          return true;
        }
        stored = initialData();
        set({
          status: 'ready',
          data: initialData(),
          problem: 'Your saved people and messages could not be read, so taTap started fresh.',
        });
        return true;
      } catch {
        if (get().status !== 'ready') set({ status: 'unreadable' });
        return false;
      }
    },

    update(change) {
      if (get().status !== 'ready') return;
      const data = change(get().data);
      set({ data });
      writes += 1;
      lastWrite = lastWrite
        .then(() => storage.setItem(DATA_KEY, JSON.stringify(data)))
        .then(() => {
          saved = true;
          stored = data;
          if (get().problem === SAVE_PROBLEM) set({ problem: null });
        })
        .catch(() => {
          saved = false;
          set({ problem: SAVE_PROBLEM });
        });
    },

    async flush() {
      await lastWrite;
      // Try again, in case the reason it failed has gone away.
      if (!saved) get().update((data) => data);
      await lastWrite;
      return saved;
    },
  }));
}

export type DataStore = ReturnType<typeof createDataStore>;
