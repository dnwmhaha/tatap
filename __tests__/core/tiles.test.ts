import { describe, expect, it } from 'vitest';

import type { Message } from '@/core/model';
import { initials, tileColumns, tileRows, WIDE_LENGTH } from '@/core/tiles';

const message = (id: string, text = id): Message => ({ id, text, emoji: null });
const long = message('long', 'x'.repeat(WIDE_LENGTH + 1));
const layout = (messages: Message[], columns: number) => tileRows(messages, columns).map((row) => row.map(({ id }) => id));

describe('tileRows', () => {
  it('fills rows in order', () => {
    expect(layout(['a', 'b', 'c', 'd'].map((id) => message(id)), 3)).toEqual([['a', 'b', 'c'], ['d']]);
    expect(layout([], 3)).toEqual([]);
  });

  it('gives a long message its own row without moving it', () => {
    expect(layout([message('a'), long, message('b'), message('c')], 3)).toEqual([['a'], ['long'], ['b', 'c']]);
    expect(layout([message('edge', 'x'.repeat(WIDE_LENGTH)), message('b')], 3)).toEqual([['edge', 'b']]);
  });
});

describe('tileColumns', () => {
  it('stays between two and six, also before the width is known', () => {
    expect([0, 320, 390, 720, 2000].map(tileColumns)).toEqual([2, 2, 3, 6, 6]);
  });
});

describe('initials', () => {
  it('takes the first and last word', () => {
    expect(['Mina', 'Leo Park', 'Priya from work', ' élodie ', '🐶 Rex', ''].map(initials)).toEqual([
      'M', 'LP', 'PW', 'É', '🐶R', '',
    ]);
  });
});
