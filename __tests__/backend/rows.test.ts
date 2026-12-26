import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { readableError, toFriend, toReceivedTap } from '@/backend/rows';

const mina = { id: 'a', handle: 'mina', display_name: 'Mina' };
const leo = { id: 'b', handle: 'leo', display_name: 'Leo' };

describe('rows', () => {
  it.each([
    ['pending', 'a', 'Leo', 'outgoing'],
    ['pending', 'b', 'Mina', 'incoming'],
    ['accepted', 'a', 'Leo', 'friend'],
  ] as const)('a %s connection seen by %s is %s, %s', (status, myId, displayName, state) => {
    expect(toFriend({ status, requester: mina, addressee: leo }, myId)).toMatchObject({ displayName, state });
  });

  it('copes with a sender whose profile is no longer visible', () => {
    const row = { id: 't', sender_id: 'a', body: 'Hi', emoji: null, created_at: '2026-01-01', read_at: null, sender: null };
    expect(toReceivedTap(row)).toMatchObject({ senderName: 'Someone you removed', read: false });
  });
});

describe('readableError', () => {
  const generic = readableError(undefined);

  it('explains every error the database raises on purpose', () => {
    const sql = readFileSync(new URL('../../supabase/migrations/20261226000000_people.sql', import.meta.url), 'utf8');
    const codes = [...sql.matchAll(/raise exception '(\w+)'/g)].map((match) => match[1]!);
    expect(codes.length).toBeGreaterThan(5);
    for (const code of codes) expect(readableError(code), code).not.toBe(generic);
  });

  it('never shows a raw error', () => {
    expect(readableError('relation "x" does not exist')).toBe(generic);
  });
});
