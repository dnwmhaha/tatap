import { afterEach, describe, expect, it, vi } from 'vitest';

import { fetchWithTimeout } from '@/backend/fetch';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('fetchWithTimeout', () => {
  it('passes the reply through', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ a: 1 }, { status: 409, headers: { 'x-relay-error': 'true' } }));
    const response = await fetchWithTimeout('https://x.test');
    expect(response.status).toBe(409);
    expect(response.headers.get('x-relay-error')).toBe('true');
    expect(await response.json()).toEqual({ a: 1 });
  });

  it('accepts replies that may not have a body', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 204 }));
    expect((await fetchWithTimeout('https://x.test')).status).toBe(204);
  });

  it('gives up when the body never arrives', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', async () => new Response(new ReadableStream({})));
    const result = expect(fetchWithTimeout('https://x.test')).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(20_000);
    await result;
  });

  it("stops when the caller does, even while reading the body", async () => {
    vi.stubGlobal('fetch', async () => new Response(new ReadableStream({})));
    const controller = new AbortController();
    const result = expect(fetchWithTimeout('https://x.test', { signal: controller.signal })).rejects.toThrow();
    setTimeout(() => controller.abort(), 5);
    await result;
  });
});
