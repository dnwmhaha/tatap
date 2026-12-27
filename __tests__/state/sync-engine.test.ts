import { describe, expect, it } from 'vitest';

import { initialData } from '@/core/curated';
import { removePack, removePerson, savePerson } from '@/core/data';
import type { Data, Person } from '@/core/model';
import { createDataStore, DATA_KEY, type KeyValueStorage } from '@/state/data-store';
import { forgetAccount, OtherAccountError, syncOnce, type OtherAccountChoice, type Remote } from '@/state/sync-engine';

const person = (id: string, name = id): Person => ({
  id,
  name,
  color: 'mint',
  route: { channel: 'email', email: `${id}@x.co` },
  packIds: [],
});

/** Behaves like save_pad() and the pads table for one account. */
function server() {
  const state = {
    pad: null as { revision: number; data: unknown } | null,
    beforeSave: null as (() => void) | null,
  };
  const remote: Remote = {
    load: async () => structuredClone(state.pad),
    save: async (expected, data) => {
      state.beforeSave?.();
      if ((state.pad?.revision ?? 0) !== expected) return null;
      state.pad = { revision: expected + 1, data: structuredClone(data) };
      return state.pad.revision;
    },
  };
  return { state, remote };
}

async function device() {
  const items = new Map<string, string>();
  const storage: KeyValueStorage = {
    getItem: async (key) => items.get(key) ?? null,
    setItem: async (key, value) => void items.set(key, value),
  };
  const store = createDataStore(storage);
  await store.getState().load();
  return {
    items,
    store,
    storage,
    names: () => store.getState().data.people.map((p) => p.name),
    edit: (change: (data: Data) => Data) => store.getState().update(change),
    sync: (remote: Remote, userId = 'mina', stillSignedIn = () => true, otherAccount: OtherAccountChoice | null = null) =>
      syncOnce(userId, { storage, store, remote, stillSignedIn, otherAccount }),
  };
}

describe('syncOnce', () => {
  it('brings a phone and a computer to the same pad', async () => {
    const { remote } = server();
    const [phone, computer] = [await device(), await device()];
    phone.edit((data) => savePerson(removePack(data, 'work'), person('leo')));
    computer.edit((data) => savePerson(data, person('ann')));
    await phone.sync(remote);
    await computer.sync(remote);
    await phone.sync(remote);
    expect(phone.names().sort()).toEqual(['ann', 'leo']);
    expect(phone.store.getState().data).toEqual(computer.store.getState().data);
    expect(phone.store.getState().data.packs.map((p) => p.id)).toEqual(['everyday', 'family']);
  });

  it('carries deletions across, and does not resurrect them', async () => {
    const { remote } = server();
    const [phone, computer] = [await device(), await device()];
    phone.edit((data) => savePerson(data, person('leo')));
    await phone.sync(remote);
    await computer.sync(remote);
    computer.edit((data) => removePerson(data, 'leo'));
    await computer.sync(remote);
    await phone.sync(remote);
    await computer.sync(remote);
    expect([phone.names(), computer.names()]).toEqual([[], []]);
  });

  it('merges again when another device saves first', async () => {
    const { state, remote } = server();
    const [phone, computer] = [await device(), await device()];
    await phone.sync(remote);
    await computer.sync(remote);
    phone.edit((data) => savePerson(data, person('leo')));
    state.beforeSave = () => {
      state.beforeSave = null;
      state.pad = { revision: 2, data: savePerson(initialData(), person('ann')) };
    };
    await phone.sync(remote);
    expect(phone.names().sort()).toEqual(['ann', 'leo']);
    expect(state.pad?.revision).toBe(3);
  });

  it('does not undo a newer change after a save failed halfway', async () => {
    const { state, remote } = server();
    const [phone, computer] = [await device(), await device()];
    phone.edit((data) => savePerson(data, person('leo', 'X')));
    await phone.sync(remote);
    await computer.sync(remote);

    phone.edit((data) => savePerson(data, person('leo', 'Y')));
    await phone.sync(remote);
    // The computer receives Y, but its own addition does not get through.
    computer.edit((data) => savePerson(data, person('ann')));
    state.beforeSave = () => {
      throw new Error('offline');
    };
    await expect(computer.sync(remote)).rejects.toThrow('offline');
    state.beforeSave = null;

    phone.edit((data) => savePerson(data, person('leo', 'Z')));
    await phone.sync(remote);
    await computer.sync(remote);
    expect(computer.names()).toEqual(expect.arrayContaining(['Z', 'ann']));
  });

  it('keeps an edit made while syncing, and sends it next time', async () => {
    const { state, remote } = server();
    const phone = await device();
    state.beforeSave = () => {
      state.beforeSave = null;
      phone.edit((data) => savePerson(data, person('leo')));
    };
    await phone.sync(remote);
    expect(phone.names()).toEqual(['leo']);
    await phone.sync(remote);
    expect((state.pad?.data as Data).people).toHaveLength(1);
  });

  describe('when another account signs in', () => {
    async function shared() {
      const both = { mina: server(), leo: server(), device: await device() };
      both.device.edit((data) => savePerson(data, person('hers')));
      await both.device.sync(both.mina.remote, 'mina');
      both.device.edit((data) => savePerson(data, person('unsynced')));
      return both;
    }
    const signedIn = () => true;

    it('changes nothing anywhere until the user chooses', async () => {
      const { leo, device } = await shared();
      await expect(device.sync(leo.remote, 'leo')).rejects.toThrow(OtherAccountError);
      expect(device.names()).toEqual(['hers', 'unsynced']);
      expect(leo.state.pad).toBeNull();
    });

    it('can add what is here to the new account', async () => {
      const { leo, device } = await shared();
      await device.sync(leo.remote, 'leo', signedIn, 'add');
      expect((leo.state.pad?.data as Data).people).toHaveLength(2);
    });

    it('adds without deleting what the new account has, even after a failed try', async () => {
      const { leo, device } = await shared();
      leo.state.pad = { revision: 1, data: savePerson(initialData(), { ...person('his'), packIds: ['work'] }) };
      device.edit((data) => removePack(data, 'work'));
      const offline: Remote = { ...leo.remote, load: () => Promise.reject(new Error('offline')) };
      await expect(device.sync(offline, 'leo', signedIn, 'add')).rejects.toThrow('offline');
      await device.sync(leo.remote, 'leo', signedIn, 'add');
      const pad = leo.state.pad?.data as Data;
      expect(pad.packs.map((p) => p.id)).toContain('work');
      expect(pad.people.find((p) => p.id === 'his')?.packIds).toEqual(['work']);
      expect(pad.people).toHaveLength(3);
    });

    it('still asks the next person after the new account is deleted instead', async () => {
      const { leo, device } = await shared();
      await expect(device.sync(leo.remote, 'leo')).rejects.toThrow(OtherAccountError);
      await forgetAccount('leo', device.storage);
      await expect(device.sync(server().remote, 'ann')).rejects.toThrow(OtherAccountError);
      await forgetAccount('mina', device.storage);
      await device.sync(server().remote, 'ann');
    });

    it('can replace it, and a failed first try does not wipe later edits', async () => {
      const { leo, device } = await shared();
      const offline: Remote = { ...leo.remote, load: () => Promise.reject(new Error('offline')) };
      await expect(device.sync(offline, 'leo', signedIn, 'replace')).rejects.toThrow('offline');
      device.edit((data) => savePerson(data, person('ann')));
      await device.sync(leo.remote, 'leo', signedIn, 'replace');
      expect(device.names()).toEqual(['ann']);
      expect(JSON.stringify(leo.state.pad)).not.toContain('hers');
    });
  });

  it.each(['{broken', null])('restores from the server when local data is lost (%j)', async (lost) => {
    const { state, remote } = server();
    const phone = await device();
    phone.edit((data) => savePerson(data, person('leo')));
    await phone.sync(remote);
    if (lost === null) phone.items.delete(DATA_KEY);
    else phone.items.set(DATA_KEY, lost);
    await phone.sync(remote);
    expect(phone.names()).toEqual(['leo']);
    expect((state.pad?.data as Data).people).toHaveLength(1);
  });

  it('refuses to save over data from a newer app version', async () => {
    const { state, remote } = server();
    const phone = await device();
    state.pad = { revision: 7, data: { version: 2 } };
    phone.edit((data) => savePerson(data, person('leo')));
    await expect(phone.sync(remote)).rejects.toThrow(/Update taTap/);
    expect(state.pad).toEqual({ revision: 7, data: { version: 2 } });
    expect(phone.names()).toEqual(['leo']);
  });

  it('does not touch the data when there is nothing new, so a sync never triggers another', async () => {
    const { remote } = server();
    const phone = await device();
    phone.edit((data) => savePerson(data, person('leo')));
    await phone.sync(remote);
    const before = phone.store.getState().data;
    await phone.sync(remote);
    expect(phone.store.getState().data).toBe(before);
  });

  it('stops without touching the pad after signing out', async () => {
    const { state, remote } = server();
    const phone = await device();
    await phone.sync(remote, 'mina', () => false);
    expect(state.pad).toBeNull();
  });
});
