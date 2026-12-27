import { readdirSync, readFileSync } from 'node:fs';

import { PGlite, type Transaction } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// Runs the real migrations in Postgres (PGlite). The stubs below stand in for the
// parts Supabase provides, including its default of granting everything on new
// tables and functions, so that the migration has to revoke it.
const supabaseStubs = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key);
  create table auth.sessions (id uuid primary key, user_id uuid references auth.users on delete cascade);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
  -- In these tests each user has one session, with the same id as the user.
  create function auth.jwt() returns jsonb language sql stable as
    $$ select jsonb_build_object('sub', auth.uid(), 'session_id', auth.uid()) $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  create publication supabase_realtime;
`;

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const mina = id(1);
const leo = id(2);
const eve = id(3);

let db: PGlite;

async function as<T = Record<string, unknown>>(
  user: string | 'anon' | 'service_role',
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return db.transaction(async (tx: Transaction) => {
    const isRole = user === 'anon' || user === 'service_role';
    await tx.exec(`set local role ${isRole ? user : 'authenticated'}`);
    await tx.query(`select set_config('request.uid', $1, true)`, [isRole ? '' : user]);
    return (await tx.query<T>(sql, params)).rows;
  });
}

const connect = async () => {
  await as(mina, `select request_connection('leo')`);
  await as(leo, `select accept_connection($1)`, [mina]);
};
const tap = async (from: string, to: string, client: number, body = 'On my way') =>
  (await as<{ id: string }>(from, `select send_tap($1, $2, $3, '🏃') as id`, [id(client), to, body]))[0]!.id;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(supabaseStubs);
  const migrations = new URL('../../supabase/migrations/', import.meta.url);
  for (const file of readdirSync(migrations).sort()) {
    await db.exec(readFileSync(new URL(file, migrations), 'utf8'));
  }
});
afterAll(() => db.close());

beforeEach(async () => {
  await db.exec('delete from auth.users');
  await db.query('insert into auth.users values ($1), ($2), ($3)', [mina, leo, eve]);
  await db.exec('insert into auth.sessions select id, id from auth.users');
  await as(mina, `select save_profile('Mina', 'Mina')`);
  await as(leo, `select save_profile('leo', 'Leo')`);
  await as(eve, `select save_profile('eve', 'Eve')`);
});

describe('access', () => {
  it('gives signed-out visitors nothing', async () => {
    await expect(as('anon', 'select * from profiles')).rejects.toThrow(/permission denied/);
    await expect(as('anon', `select request_connection('leo')`)).rejects.toThrow(/permission denied/);
  });

  it('allows no direct writes, even to your own rows', async () => {
    await expect(as(mina, `update profiles set handle = 'x_x' where id = $1`, [mina])).rejects.toThrow(/permission denied/);
    await expect(
      as(mina, `insert into taps (client_id, sender_id, recipient_id, body) values ($1, $2, $3, 'hi')`, [id(9), mina, leo]),
    ).rejects.toThrow(/permission denied/);
    await expect(as(mina, `insert into connections (requester, addressee, status) values ($1, $2, 'accepted')`, [mina, leo])).rejects.toThrow(/permission denied/);
  });

  it('hides push tokens and the service-only functions from clients', async () => {
    await expect(as(mina, 'select * from push_tokens')).rejects.toThrow(/permission denied/);
    await expect(as(mina, 'select * from claim_tap_push($1)', [id(9)])).rejects.toThrow(/permission denied/);
    await expect(as(mina, `select drop_push_tokens('{x}')`)).rejects.toThrow(/permission denied/);
  });

  it('shows a profile only to people who share a connection', async () => {
    const handles = async (user: string) =>
      (await as<{ handle: string }>(user, 'select handle from profiles order by handle')).map((r) => r.handle);
    expect(await handles(mina)).toEqual(['mina']);
    await as(mina, `select request_connection('leo')`);
    expect(await handles(mina)).toEqual(['leo', 'mina']);
    expect(await handles(leo)).toEqual(['leo', 'mina']);
    expect(await handles(eve)).toEqual(['eve']);
  });
});

describe('profiles', () => {
  it('normalises handles and rejects taken or invalid ones', async () => {
    await expect(as(eve, `select save_profile(' LEO ', 'Eve')`)).rejects.toThrow('handle_taken');
    await expect(as(eve, `select save_profile('no', 'Eve')`)).rejects.toThrow('invalid_profile');
    await expect(as(eve, `select save_profile('eve', '  ')`)).rejects.toThrow('invalid_profile');
  });

  it('deletes everything with the account', async () => {
    await connect();
    await tap(mina, leo, 10);
    await as(mina, `select register_push_token('t')`);
    await as(mina, 'select delete_account()');
    const left = await db.query(`select (select count(*) from taps) + (select count(*) from connections)
      + (select count(*) from push_tokens) as n, (select count(*) from auth.users) as users`);
    expect(left.rows).toEqual([{ n: 0, users: 2 }]);
  });
});

describe('connections', () => {
  it('connects at once when both people ask', async () => {
    expect(await as(mina, `select request_connection('@leo') as s`).catch((e: Error) => e.message)).toBe('handle_not_found');
    expect(await as(mina, `select request_connection('Leo') as s`)).toEqual([{ s: 'pending' }]);
    expect(await as(mina, `select request_connection('leo') as s`)).toEqual([{ s: 'pending' }]);
    expect(await as(leo, `select request_connection('mina') as s`)).toEqual([{ s: 'accepted' }]);
  });

  it('cannot be accepted by the person who asked, or by a stranger', async () => {
    await as(mina, `select request_connection('leo')`);
    await expect(as(mina, 'select accept_connection($1)', [leo])).rejects.toThrow('request_not_found');
    await expect(as(eve, 'select accept_connection($1)', [mina])).rejects.toThrow('request_not_found');
  });

  it('looks like an ordinary unanswered request to someone who is blocked', async () => {
    await connect();
    await as(leo, 'select block_user($1)', [mina]);
    expect(await as(mina, 'select * from connections')).toEqual([]);
    expect(await as(mina, 'select * from blocks')).toEqual([]);
    expect(await as(mina, `select request_connection('leo') as s`)).toEqual([{ s: 'pending' }]);
    expect(await as(mina, 'select status from connections')).toEqual([{ status: 'pending' }]);
    expect(await as(mina, `select handle from profiles where handle = 'leo'`)).toHaveLength(1);
    await expect(tap(mina, leo, 11)).rejects.toThrow('not_connected');
  });

  it('hides a blocked person from the blocker until they are unblocked', async () => {
    await connect();
    await as(leo, 'select block_user($1)', [mina]);
    await as(mina, `select request_connection('leo')`);
    expect(await as(leo, 'select * from connections')).toEqual([]);
    expect(await as(leo, 'select p.handle from blocks b join profiles p on p.id = b.blocked')).toEqual([{ handle: 'mina' }]);
    await expect(as(leo, 'select accept_connection($1)', [mina])).rejects.toThrow('request_not_found');
    await expect(as(leo, `select request_connection('mina')`)).rejects.toThrow('unblock_first');
    await as(leo, 'select unblock_user($1)', [mina]);
    expect(await as(leo, 'select status from connections')).toEqual([{ status: 'pending' }]);
  });

  it('blocks someone who has just disconnected', async () => {
    await connect();
    await as(mina, 'select remove_connection($1)', [leo]);
    await as(leo, 'select block_user($1)', [mina]);
    await as(mina, `select request_connection('leo')`);
    expect(await as(leo, 'select * from connections')).toEqual([]);
  });

  it('cannot be unblocked by the person who is blocked', async () => {
    await as(leo, 'select block_user($1)', [mina]);
    await as(mina, 'select unblock_user($1)', [leo]);
    expect(await as(leo, 'select blocked from blocks')).toEqual([{ blocked: mina }]);
  });

  it('refuses yourself, and people without a profile', async () => {
    await expect(as(mina, `select request_connection('mina')`)).rejects.toThrow('cannot_add_self');
    await db.query('insert into auth.users values ($1)', [id(4)]);
    await expect(as(id(4), `select request_connection('leo')`)).rejects.toThrow('profile_required');
  });
});

describe('send_tap', () => {
  it('requires an accepted connection', async () => {
    await expect(tap(mina, leo, 10)).rejects.toThrow('not_connected');
    await as(mina, `select request_connection('leo')`);
    await expect(tap(mina, leo, 10)).rejects.toThrow('not_connected');
    await as(leo, 'select accept_connection($1)', [mina]);
    await tap(mina, leo, 10);
    await tap(leo, mina, 10);
  });

  it('stores a retried tap once', async () => {
    await connect();
    expect(await tap(mina, leo, 10)).toBe(await tap(mina, leo, 10));
    expect((await db.query('select count(*) from taps')).rows).toEqual([{ count: 1 }]);
  });

  it('is visible to its two people only', async () => {
    await connect();
    await tap(mina, leo, 10);
    expect(await as(leo, 'select body, emoji from taps')).toEqual([{ body: 'On my way', emoji: '🏃' }]);
    expect(await as(mina, 'select body from taps')).toHaveLength(1);
    expect(await as(eve, 'select body from taps')).toEqual([]);
  });

  it('rejects empty and oversized messages', async () => {
    await connect();
    await expect(tap(mina, leo, 10, '  ')).rejects.toThrow('invalid_message');
    await expect(tap(mina, leo, 10, 'x'.repeat(281))).rejects.toThrow('invalid_message');
    await tap(mina, leo, 10, 'x'.repeat(280));
  });

  it('limits each sender to 30 a minute', async () => {
    await connect();
    for (let n = 0; n < 30; n++) await tap(mina, leo, 100 + n);
    await expect(tap(mina, leo, 200)).rejects.toThrow('rate_limited');
    await tap(mina, leo, 100); // A retry of a stored tap is still answered.
    await tap(leo, mina, 100);
  });

  it('can be marked read only by its recipient', async () => {
    await connect();
    const tapId = await tap(mina, leo, 10);
    await as(mina, 'select mark_taps_read(array[$1]::uuid[])', [tapId]);
    expect(await as(mina, 'select read_at from taps')).toEqual([{ read_at: null }]);
    await as(leo, 'select mark_taps_read(array[$1]::uuid[])', [tapId]);
    expect((await as(leo, 'select read_at from taps'))[0]?.read_at).toBeInstanceOf(Date);
  });
});

describe('push', () => {
  it("is claimed once, for the recipient's devices", async () => {
    await connect();
    await as(leo, `select register_push_token('leo-phone')`);
    await as(mina, `select register_push_token('mina-phone')`);
    const tapId = await tap(mina, leo, 10);
    const claim = () => as('service_role', 'select * from claim_tap_push($1)', [tapId]);
    expect(await claim()).toEqual([{ token: 'leo-phone', sender_name: 'Mina', body: 'On my way', emoji: '🏃' }]);
    expect(await claim()).toEqual([]);
  });

  it('stops for a device whose session is revoked', async () => {
    await as(leo, `select register_push_token('lost-phone')`);
    await as(mina, `select register_push_token('mina-phone')`);
    await db.query('delete from auth.sessions where user_id = $1', [leo]);
    expect((await db.query('select token from push_tokens')).rows).toEqual([{ token: 'mina-phone' }]);
    await expect(as(leo, `select register_push_token('lost-phone')`)).rejects.toThrow(/foreign key/);
  });

  it('follows the device to whoever signed in last', async () => {
    await as(mina, `select register_push_token('shared')`);
    await as(leo, `select register_push_token('shared')`);
    await as(mina, `select unregister_push_token('shared')`);
    expect((await db.query('select user_id from push_tokens')).rows).toEqual([{ user_id: leo }]);
  });
});

describe('pads', () => {
  const save = async (user: string, expected: number, data: unknown = { version: 1 }) =>
    (await as<{ r: number | null }>(user, 'select save_pad($1, $2) as r', [expected, JSON.stringify(data)]))[0]!.r;

  it('are private to their owner', async () => {
    await save(mina, 0);
    expect(await as(mina, 'select revision from pads')).toEqual([{ revision: 1 }]);
    expect(await as(leo, 'select * from pads')).toEqual([]);
    await expect(as('anon', 'select * from pads')).rejects.toThrow(/permission denied/);
    await expect(as(mina, `update pads set data = '{}'`)).rejects.toThrow(/permission denied/);
  });

  it('are saved only over the revision the device has seen', async () => {
    expect(await save(mina, 0)).toBe(1);
    expect(await save(mina, 0)).toBeNull();
    expect(await save(mina, 1, { version: 1, n: 2 })).toBe(2);
    expect(await save(mina, 1, { version: 1, n: 3 })).toBeNull();
    expect(await as(mina, 'select data from pads')).toEqual([{ data: { version: 1, n: 2 } }]);
    expect(await save(leo, 0)).toBe(1);
  });

  it('reject anything that is not an object, or is too large', async () => {
    await expect(save(mina, 0, [])).rejects.toThrow('pad_rejected');
    await expect(save(mina, 0, { x: 'x'.repeat(1_000_001) })).rejects.toThrow('pad_rejected');
  });

  it('go with the account', async () => {
    await save(mina, 0);
    await as(mina, 'select delete_account()');
    expect((await db.query('select * from pads')).rows).toEqual([]);
  });
});
