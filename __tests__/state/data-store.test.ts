import { describe, expect, it } from 'vitest';

import { initialData } from '@/core/curated';
import { removePack } from '@/core/data';
import { BACKUP_KEY, createDataStore, DATA_KEY, type KeyValueStorage } from '@/state/data-store';

function memory(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  const storage: KeyValueStorage = {
    getItem: async (key) => items.get(key) ?? null,
    setItem: async (key, value) => void items.set(key, value),
  };
  return { items, storage };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('data store', () => {
  it('starts with the curated packs and restores later changes', async () => {
    const { storage } = memory();
    const first = createDataStore(storage);
    await first.getState().load();
    expect(first.getState().data).toEqual(initialData());
    first.getState().update((data) => removePack(data, 'work'));
    await settle();

    const second = createDataStore(storage);
    await second.getState().load();
    expect(second.getState().data.packs.map((pack) => pack.id)).toEqual(['everyday', 'family']);
  });

  it.each(['{broken', '{"version":2}', '{"version":1,"people":[{}],"packs":[]}'])(
    'keeps a copy of unreadable data %j and says so',
    async (raw) => {
      const { items, storage } = memory({ [DATA_KEY]: raw });
      const store = createDataStore(storage);
      await store.getState().load();
      expect(items.get(BACKUP_KEY)).toBe(raw);
      expect(store.getState()).toMatchObject({ status: 'ready', data: initialData() });
      expect(store.getState().problem).toMatch(/could not be read/);
    },
  );

  it('never writes before a load, or after storage failed to load', async () => {
    const { items, storage } = memory();
    const store = createDataStore({ ...storage, getItem: () => Promise.reject(new Error('disk')) });
    store.getState().update((data) => removePack(data, 'work'));
    await store.getState().load();
    expect(store.getState().status).toBe('unreadable');
    store.getState().update((data) => removePack(data, 'work'));
    await settle();
    expect(items.size).toBe(0);
  });

  it('writes in order, even when an earlier write is slower', async () => {
    const { items, storage } = memory();
    let delay = 15;
    const store = createDataStore({
      ...storage,
      setItem: async (key, value) => {
        const wait = delay;
        delay = 0;
        await new Promise((resolve) => setTimeout(resolve, wait));
        items.set(key, value);
      },
    });
    await store.getState().load();
    store.getState().update((data) => removePack(data, 'work'));
    store.getState().update((data) => removePack(data, 'family'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(JSON.parse(items.get(DATA_KEY)!)).toEqual(store.getState().data);
  });

  it('reports a failed save and recovers for the next one', async () => {
    const { items, storage } = memory();
    let fail = true;
    const store = createDataStore({
      ...storage,
      setItem: (key, value) => (fail ? Promise.reject(new Error('full')) : storage.setItem(key, value)),
    });
    await store.getState().load();
    store.getState().update((data) => removePack(data, 'work'));
    await settle();
    expect(store.getState().problem).toMatch(/could not be saved/);
    fail = false;
    store.getState().update((data) => removePack(data, 'family'));
    await settle();
    expect(items.has(DATA_KEY)).toBe(true);
    expect(store.getState().problem).toBeNull();
  });

  it('stays usable when a later reload fails', async () => {
    const { storage } = memory();
    let fail = false;
    const store = createDataStore({
      ...storage,
      getItem: (key) => (fail ? Promise.reject(new Error('busy')) : storage.getItem(key)),
    });
    expect(await store.getState().load()).toBe(true);
    fail = true;
    expect(await store.getState().load()).toBe(false);
    expect(store.getState().status).toBe('ready');
  });

  it('flush retries a save that failed', async () => {
    const { items, storage } = memory();
    let fail = true;
    const store = createDataStore({
      ...storage,
      setItem: (key, value) => (fail ? Promise.reject(new Error('full')) : storage.setItem(key, value)),
    });
    await store.getState().load();
    fail = true;
    store.getState().update((data) => removePack(data, 'work'));
    expect(await store.getState().flush()).toBe(false);
    fail = false;
    expect(await store.getState().flush()).toBe(true);
    expect(items.get(DATA_KEY)).not.toContain('"work"');
  });

  it("keeps an unsaved change when another tab saves, and that tab's change too", async () => {
    const { items, storage } = memory();
    let fail = false;
    const tab = createDataStore({
      ...storage,
      setItem: (key, value) => (fail ? Promise.reject(new Error('full')) : storage.setItem(key, value)),
    });
    const other = createDataStore(storage);
    await tab.getState().load();
    await other.getState().load();
    fail = true;
    tab.getState().update((data) => removePack(data, 'work'));
    await tab.getState().flush();
    other.getState().update((data) => removePack(data, 'family'));
    await other.getState().flush();

    await tab.getState().load();
    await tab.getState().flush();
    expect(tab.getState().problem).toMatch(/could not be saved/);
    fail = false;
    expect(await tab.getState().flush()).toBe(true);
    expect(tab.getState().problem).toBeNull();
    expect(tab.getState().data.packs.map((p) => p.id)).toEqual(['everyday']);
    expect(items.get(DATA_KEY)).not.toMatch(/"(work|family)"/);
  });
});
