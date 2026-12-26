import { describe, expect, it } from 'vitest';

import { curatedPacks, initialData } from '@/core/curated';
import { removeMessage, removePack, removePerson, saveMessage, savePack, savePerson } from '@/core/data';
import { applyEdits, mergeData, same } from '@/core/merge';
import type { Data, Pack, Person } from '@/core/model';

const person = (id: string, over: Partial<Person> = {}): Person => ({
  id,
  name: id,
  color: 'mint',
  route: { channel: 'sms', phone: `+1555010${id.charCodeAt(0)}` },
  packIds: ['everyday'],
  ...over,
});
const pack = (ids: string): Pack => ({
  id: 'p',
  name: 'P',
  messages: [...ids].map((id) => ({ id, text: id, emoji: null })),
});
const withPack = (ids: string): Data => ({ version: 1, people: [], packs: [pack(ids)] });
const order = (data: Data) => data.packs[0]!.messages.map((message) => message.id).join('');
const base = savePerson(savePerson(initialData(), person('a')), person('b'));

describe('mergeData', () => {
  it('changes nothing when nothing changed', () => {
    expect(mergeData(base, base, base)).toEqual(base);
  });

  it('takes a change made on either side', () => {
    const changed = savePerson(removePack(base, 'work'), person('c'));
    expect(mergeData(base, changed, base)).toEqual(changed);
    expect(mergeData(base, base, changed)).toEqual(changed);
  });

  it('combines edits to different fields of one person', () => {
    const mine = savePerson(base, person('a', { name: 'Ana' }));
    const theirs = savePerson(base, person('a', { color: 'coral', packIds: ['everyday', 'work'] }));
    expect(mergeData(base, mine, theirs).people[0]).toEqual(
      person('a', { name: 'Ana', color: 'coral', packIds: ['everyday', 'work'] }),
    );
  });

  it('prefers mine when both changed the same field', () => {
    const named = (name: string) => savePerson(base, person('a', { name }));
    expect(mergeData(base, named('Mine'), named('Theirs')).people[0]!.name).toBe('Mine');
  });

  it('keeps an item that was deleted on one side but edited on the other', () => {
    const deleted = removePerson(base, 'a');
    const edited = savePerson(base, person('a', { name: 'Ana' }));
    for (const [mine, theirs] of [[deleted, edited], [edited, deleted]] as const) {
      expect(mergeData(base, mine, theirs).people.map((p) => p.name)).toContain('Ana');
    }
    expect(mergeData(base, deleted, base).people.map((p) => p.id)).toEqual(['b']);
  });

  it('merges messages inside one pack', () => {
    const start = withPack('abc');
    const mine = savePack(start, saveMessage(pack('abc'), { id: 'd', text: 'd', emoji: null }));
    const theirs = savePack(start, removeMessage(pack('abc'), 'b'));
    expect(order(mergeData(start, mine, theirs))).toBe('acd');
  });

  it.each([
    ['abc', 'cab', 'abc', 'cab'],
    ['abc', 'abc', 'cab', 'cab'],
    ['abc', 'cab', 'abcd', 'cdab'],
    ['abc', 'abxc', 'aybc', 'aybxc'],
    ['ab', 'xab', 'yab', 'xyab'],
  ])('orders base %s, mine %s, theirs %s as %s', (b, m, t, expected) => {
    expect(order(mergeData(withPack(b), withPack(m), withPack(t)))).toBe(expected);
  });

  it('keeps one tile for someone added separately on two devices', () => {
    const route = { channel: 'email', email: 'x@y.co' } as const;
    const merged = mergeData(base, savePerson(base, person('m', { route })), savePerson(base, person('t', { route })));
    expect(merged.people.map((p) => p.id)).toEqual(['a', 'b', 't']);
  });

  it("lets a customised starter pack win over another device's untouched copy", () => {
    const care = curatedPacks.find((p) => p.id === 'care')!;
    const custom = { ...removeMessage(care, 'water'), name: 'Mum' };
    for (const [mine, theirs] of [[care, custom], [custom, care]] as const) {
      const merged = mergeData(base, savePack(base, mine), savePack(base, theirs));
      expect(merged.packs.find((p) => p.id === 'care')).toEqual(custom);
    }
  });

  it('never leaves a person pointing at a deleted pack', () => {
    const mine = savePerson(base, person('a', { packIds: ['everyday', 'work'] }));
    expect(mergeData(base, mine, removePack(base, 'work')).people[0]!.packIds).toEqual(['everyday']);
  });

  it('is stable: merging the result again changes nothing', () => {
    const mine = savePerson(removePack(base, 'family'), person('c'));
    const theirs = removePerson(savePerson(base, person('d')), 'b');
    const merged = mergeData(base, mine, theirs);
    expect(mergeData(theirs, merged, theirs)).toEqual(merged);
    expect(mergeData(merged, merged, merged)).toEqual(merged);
  });
});

describe('same', () => {
  it('ignores key order but not array order or missing keys', () => {
    expect(same({ a: 1, b: [1, { c: 2, d: 3 }] }, { b: [1, { d: 3, c: 2 }], a: 1 })).toBe(true);
    expect(same([1, 2], [2, 1])).toBe(false);
    expect(same({ a: undefined }, { b: 1 })).toBe(false);
    expect(same([], {})).toBe(false);
    expect(same(null, {})).toBe(false);
  });
});

describe('applyEdits', () => {
  it("saves the form's changes without undoing a sync that happened meanwhile", () => {
    const opened = { id: 'a', name: 'Mina', phone: '1' };
    expect(applyEdits(opened, { ...opened, name: 'Min' }, { ...opened, phone: '2' })).toEqual({
      id: 'a',
      name: 'Min',
      phone: '2',
    });
  });
});
