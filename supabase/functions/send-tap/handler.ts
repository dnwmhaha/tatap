// Pure request logic for the send-tap Edge Function. index.ts supplies the
// Supabase clients, so this file runs unchanged under Deno and Vitest.

export interface TapInput {
  clientId: string;
  recipientId: string;
  body: string;
  emoji: string | null;
}

export interface PushRow {
  token: string;
  sender_name: string;
  body: string;
  emoji: string | null;
}

export interface Deps {
  /** Runs send_tap() as the signed-in user. */
  storeTap(input: TapInput): Promise<{ id: string } | { error: string }>;
  /** Runs claim_tap_push() with the secret key. Empty when already claimed. */
  claimPush(tapId: string): Promise<PushRow[]>;
  dropTokens(tokens: string[]): Promise<void>;
  fetch: typeof fetch;
  /** Lets work continue after the response has been returned. */
  background(work: Promise<void>): void;
  log(message: string): void;
}

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_PUSH_BATCH = 100;
const PUSH_TIMEOUT_MS = 10_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Errors send_tap() raises on purpose. Anything else is reported as 'server_error'. */
const STATUS_BY_ERROR: Record<string, number> = {
  not_signed_in: 401,
  not_connected: 403,
  invalid_message: 400,
  rate_limited: 429,
};

export function parseInput(value: unknown): TapInput | null {
  if (typeof value !== 'object' || value === null) return null;
  const { clientId, recipientId, body, emoji } = value as Record<string, unknown>;
  if (typeof clientId !== 'string' || !UUID.test(clientId)) return null;
  if (typeof recipientId !== 'string' || !UUID.test(recipientId)) return null;
  if (typeof body !== 'string') return null;
  if (emoji !== undefined && emoji !== null && typeof emoji !== 'string') return null;
  return { clientId, recipientId, body, emoji: emoji ?? null };
}

export async function handleSendTap(req: Request, deps: Deps): Promise<Response> {
  if (req.method !== 'POST') return Response.json({ error: 'method_not_allowed' }, { status: 405 });

  const input = parseInput(await req.json().catch(() => null));
  if (!input) return Response.json({ error: 'invalid_message' }, { status: 400 });

  const stored = await deps.storeTap(input);
  if ('error' in stored) {
    const status = STATUS_BY_ERROR[stored.error];
    if (status === undefined) deps.log(`send_tap failed: ${stored.error}`);
    return Response.json({ error: status ? stored.error : 'server_error' }, { status: status ?? 500 });
  }

  // The tap is stored, so it is sent. The push is a best-effort nudge on top.
  deps.background(
    pushTap(stored.id, deps).catch((error: unknown) => deps.log(`push failed: ${String(error)}`)),
  );
  return Response.json({ id: stored.id });
}

export async function pushTap(tapId: string, deps: Deps): Promise<void> {
  const rows = await deps.claimPush(tapId);
  for (let i = 0; i < rows.length; i += EXPO_PUSH_BATCH) {
    const batch = rows.slice(i, i + EXPO_PUSH_BATCH);
    const response = await deps.fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(
        batch.map((row) => ({
          to: row.token,
          title: row.sender_name,
          body: row.emoji ? `${row.emoji} ${row.body}` : row.body,
          sound: 'default',
          priority: 'high',
          channelId: 'taps',
          data: { tapId },
        })),
      ),
      signal: AbortSignal.timeout(PUSH_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Expo push returned ${response.status}`);

    // Tickets come back in request order.
    const { data } = (await response.json()) as {
      data?: { status: string; details?: { error?: string } }[];
    };
    const dead = batch
      .filter((_, index) => data?.[index]?.details?.error === 'DeviceNotRegistered')
      .map((row) => row.token);
    if (dead.length > 0) await deps.dropTokens(dead);
  }
}
