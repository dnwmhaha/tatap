import { createStore } from 'zustand/vanilla';

import { initialData } from '@/core/curated';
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
  load(): Promise<void>;
  update(change: (data: Data) => Data): void;
}

export const DATA_KEY = 'tatap.data';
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

  return createStore<DataState>()((set, get) => ({
    status: 'loading',
    data: initialData(),
    problem: null,

    async load() {
      try {
        const raw = await storage.getItem(DATA_KEY);
        const data = raw === null ? initialData() : parse(raw);
        if (data) {
          set({ status: 'ready', data, problem: null });
          return;
        }
        // Keep the unreadable copy before anything can overwrite it.
        await storage.setItem(BACKUP_KEY, raw ?? '');
        set({
          status: 'ready',
          data: initialData(),
          problem: 'Your saved people and messages could not be read, so taTap started fresh.',
        });
      } catch {
        set({ status: 'unreadable' });
      }
    },

    update(change) {
      if (get().status !== 'ready') return;
      const data = change(get().data);
      set({ data });
      lastWrite = lastWrite
        .then(() => storage.setItem(DATA_KEY, JSON.stringify(data)))
        .then(() => {
          if (get().problem === SAVE_PROBLEM) set({ problem: null });
        })
        .catch(() => set({ problem: SAVE_PROBLEM }));
    },
  }));
}
