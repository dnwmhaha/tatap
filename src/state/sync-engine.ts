import { z } from 'zod';

import { initialData } from '@/core/curated';
import { addData, mergeData, same } from '@/core/merge';
import { dataSchema, type Data } from '@/core/model';

import { SYNC_KEY, type DataStore, type KeyValueStorage } from './data-store';

export interface RemotePad {
  revision: number;
  data: unknown;
}

export interface Remote {
  load(): Promise<RemotePad | null>;
  /** Resolves to the new revision, or null if the pad is no longer at `expected`. */
  save(expected: number, data: Data): Promise<number | null>;
}

const syncStateSchema = z.object({ userId: z.string(), base: dataSchema });
type SyncState = z.infer<typeof syncStateSchema>;

const MAX_CONFLICTS = 5;

/** Thrown when what is on this device was last synced with a different account. */
export class OtherAccountError extends Error {}

/** 'add' puts what is on this device into the account. 'replace' discards it. */
export type OtherAccountChoice = 'add' | 'replace';

async function readState(storage: KeyValueStorage): Promise<SyncState | null> {
  const raw = await storage.getItem(SYNC_KEY);
  if (raw === null) return null;
  try {
    return syncStateSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** Merges this device with the server once. Rejects with a readable message on failure. */
export async function syncOnce(
  userId: string,
  { storage, store, remote, stillSignedIn, otherAccount }: {
    storage: KeyValueStorage;
    store: DataStore;
    remote: Remote;
    stillSignedIn: () => boolean;
    /** The user's answer to an earlier OtherAccountError. */
    otherAccount?: OtherAccountChoice | null;
  },
): Promise<void> {
  // The base must never be newer than the data it is compared with, or the
  // difference would look like deletions. So read it first, and save it last.
  let saved = await readState(storage);
  if (!(await store.getState().flush())) throw new Error('This device could not save your changes, so they are not synced.');
  if (!(await store.getState().load())) throw new Error("This device's storage could not be read.");
  // Loading clears it if the data had to start fresh.
  if (!(await readState(storage))) saved = null;

  // On a first sync, untouched starter packs count as unchanged, so the server's edits win.
  let base = saved?.userId === userId ? saved.base : initialData();

  async function keep(newBase: Data): Promise<void> {
    if (!(await store.getState().flush())) throw new Error('This device could not save the synced changes.');
    base = newBase;
    await storage.setItem(SYNC_KEY, JSON.stringify({ userId, base } satisfies SyncState));
  }

  let adding = false;
  if (saved && saved.userId !== userId) {
    // Never mix or discard someone's people without asking.
    if (!otherAccount) throw new OtherAccountError();
    if (otherAccount === 'replace') {
      store.getState().update(() => initialData());
      // Settle this before going online, so that it cannot run twice and wipe new edits.
      await keep(base);
    }
    adding = otherAccount === 'add';
  }

  for (let attempt = 0; attempt < MAX_CONFLICTS; attempt++) {
    const pad = await remote.load();
    if (!stillSignedIn()) return;

    let merged: Data;
    if (pad) {
      const theirs = dataSchema.safeParse(pad.data);
      // Saving now would erase what a newer version of the app stored.
      if (!theirs.success) throw new Error('Update taTap on this device to keep syncing.');
      const mine = store.getState().data;
      merged = adding ? addData(mine, theirs.data) : mergeData(base, mine, theirs.data);
      adding = false;
      if (!same(merged, store.getState().data)) store.getState().update(() => merged);
      await keep(theirs.data);
      if (same(merged, theirs.data)) return;
    } else {
      merged = store.getState().data;
    }

    if (!stillSignedIn()) return;
    if ((await remote.save(pad?.revision ?? 0, merged)) !== null) {
      await keep(merged);
      return;
    }
  }
  throw new Error('Another device keeps changing your pad. taTap will try again shortly.');
}

/** After deleting an account: what it left on this device now belongs to no account. */
export async function forgetAccount(userId: string, storage: KeyValueStorage): Promise<void> {
  // The device may still hold someone else's people. They must stay marked as theirs.
  if ((await readState(storage))?.userId === userId) await storage.setItem(SYNC_KEY, '');
}
