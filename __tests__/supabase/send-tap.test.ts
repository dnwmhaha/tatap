import { describe, expect, it, vi } from 'vitest';

import { handleSendTap, type Deps, type PushRow } from '../../supabase/functions/send-tap/handler';

const uuid = '7f0c2c5e-52f5-4a4f-9d6e-0f6d2f0f1a11';
const valid = { clientId: uuid, recipientId: uuid, body: 'Hi', emoji: null };
const row = (token: string): PushRow => ({ token, sender_name: 'Mina', body: 'Hi', emoji: '👋' });
const post = (body: unknown) =>
  new Request('http://x', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });

function setup(over: Partial<Deps> = {}) {
  const work: Promise<void>[] = [];
  const deps = {
    storeTap: vi.fn(async () => ({ id: 'tap-1' })),
    claimPush: vi.fn(async () => [row('a')]),
    dropTokens: vi.fn(async () => undefined),
    fetch: vi.fn(async () => Response.json({ data: [{ status: 'ok' }] })),
    background: (p: Promise<void>) => void work.push(p),
    log: vi.fn(),
    ...over,
  };
  return { deps, settle: () => Promise.all(work) };
}

describe('handleSendTap', () => {
  it('stores the tap, then pushes it', async () => {
    const { deps, settle } = setup();
    const response = await handleSendTap(post(valid), deps);
    expect([response.status, await response.json()]).toEqual([200, { id: 'tap-1' }]);
    await settle();
    const [, init] = vi.mocked(deps.fetch).mock.calls[0]!;
    expect(JSON.parse(init!.body as string)).toMatchObject([
      { to: 'a', title: 'Mina', body: '👋 Hi', channelId: 'taps', data: { tapId: 'tap-1' } },
    ]);
  });

  it.each([['not json'], [null], [{}], [{ ...valid, clientId: 'x' }], [{ ...valid, body: 5 }], [{ ...valid, emoji: 5 }]])(
    'rejects bad input %j without storing it',
    async (body) => {
      const { deps } = setup();
      expect((await handleSendTap(post(body), deps)).status).toBe(400);
      expect(deps.storeTap).not.toHaveBeenCalled();
    },
  );

  it('maps known errors and hides unknown ones', async () => {
    for (const [error, status, shown] of [
      ['not_connected', 403, 'not_connected'],
      ['rate_limited', 429, 'rate_limited'],
      ['relation "secret" broke', 500, 'server_error'],
    ] as const) {
      const { deps } = setup({ storeTap: async () => ({ error }) });
      const response = await handleSendTap(post(valid), deps);
      expect([response.status, await response.json()]).toEqual([status, { error: shown }]);
    }
  });

  it('still succeeds when the push fails, and logs it', async () => {
    const { deps, settle } = setup({ fetch: async () => new Response('', { status: 503 }) });
    expect((await handleSendTap(post(valid), deps)).status).toBe(200);
    await settle();
    expect(deps.log).toHaveBeenCalledWith(expect.stringContaining('503'));
  });

  it('forgets tokens for devices that no longer have the app', async () => {
    const { deps, settle } = setup({
      claimPush: async () => [row('ok'), row('dead')],
      fetch: async () =>
        Response.json({ data: [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }] }),
    });
    await handleSendTap(post(valid), deps);
    await settle();
    expect(deps.dropTokens).toHaveBeenCalledWith(['dead']);
  });

  it('does not call Expo when there is nothing to push', async () => {
    const { deps, settle } = setup({ claimPush: async () => [] });
    await handleSendTap(post(valid), deps);
    await settle();
    expect(deps.fetch).not.toHaveBeenCalled();
  });
});
