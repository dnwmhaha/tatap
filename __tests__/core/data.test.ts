import { describe, expect, it } from 'vitest';

import { ink, nextColor, personColorNames, personColors } from '@/core/colors';
import { curatedPacks, initialData } from '@/core/curated';
import { moveMessage, packsFor, removeMessage, removePack, removePerson, saveMessage, savePack, savePerson } from '@/core/data';
import { dataSchema, packSchema, type Pack, type Person } from '@/core/model';

const mina: Person = {
  id: 'mina',
  name: 'Mina',
  color: 'mint',
  route: { channel: 'sms', phone: '+15550100' },
  packIds: ['work', 'gone', 'everyday'],
};
const pack = (...ids: string[]): Pack => ({
  id: 'p',
  name: 'P',
  messages: ids.map((id) => ({ id, text: id, emoji: null })),
});
const order = (p: Pack) => p.messages.map((message) => message.id).join('');

describe('data', () => {
  it('starts valid and empty of people', () => {
    expect(dataSchema.parse(initialData())).toEqual(initialData());
    expect(initialData().people).toEqual([]);
  });

  it('adds, replaces in place, and removes people', () => {
    const one = savePerson(initialData(), mina);
    const two = savePerson(savePerson(one, { ...mina, id: 'leo' }), { ...mina, name: 'Mina K' });
    expect(two.people.map((p) => p.name)).toEqual(['Mina K', 'Mina']);
    expect(removePerson(two, 'mina').people.map((p) => p.id)).toEqual(['leo']);
  });

  it("shows packs in the person's order and skips missing ones", () => {
    expect(packsFor(initialData(), mina).map((p) => p.id)).toEqual(['work', 'everyday']);
  });

  it('removes a deleted pack from everyone who used it', () => {
    const data = removePack(savePerson(initialData(), mina), 'work');
    expect(data.people[0]?.packIds).toEqual(['gone', 'everyday']);
  });

  it('edits a copy, never the curated list', () => {
    const before = JSON.stringify(curatedPacks);
    const everyday = initialData().packs[0]!;
    savePack(initialData(), saveMessage(everyday, { id: 'yes', text: 'Yep', emoji: null }));
    expect(JSON.stringify(curatedPacks)).toBe(before);
  });

  it('reorders within bounds', () => {
    expect(order(moveMessage(pack('a', 'b', 'c'), 'c', -1))).toBe('acb');
    expect(order(moveMessage(pack('a', 'b', 'c'), 'a', -1))).toBe('abc');
    expect(order(moveMessage(pack('a', 'b', 'c'), 'c', 1))).toBe('abc');
    expect(order(moveMessage(pack('a', 'b'), 'missing', 1))).toBe('ab');
    expect(order(removeMessage(pack('a', 'b'), 'a'))).toBe('b');
  });
});

describe('curated packs', () => {
  it('are valid, with unique ids', () => {
    for (const p of curatedPacks) {
      packSchema.parse(p);
      expect(new Set(p.messages.map((message) => message.id)).size).toBe(p.messages.length);
    }
    expect(new Set(curatedPacks.map((p) => p.id)).size).toBe(curatedPacks.length);
  });
});

describe('colours', () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  it.each(personColorNames)('%s is readable with ink text', (name) => {
    const ratio = (luminance(personColors[name]) + 0.05) / (luminance(ink) + 0.05);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it('hands out unused colours before repeating', () => {
    const used = personColorNames.slice(0, -1);
    expect(nextColor([])).toBe(personColorNames[0]);
    expect(nextColor(used)).toBe(personColorNames.at(-1));
    expect(nextColor([...personColorNames, personColorNames[0]])).toBe(personColorNames[1]);
  });
});
