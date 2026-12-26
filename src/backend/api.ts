import { FunctionsHttpError, REALTIME_SUBSCRIBE_STATES } from '@supabase/supabase-js';

import { UnconfirmedError, type TapRequest } from '@/core/send';

import { supabase } from './client';
import {
  blockRow,
  connectionRow,
  isKnownError,
  readableError,
  tapRow,
  toBlocked,
  toFriend,
  toReceivedTap,
  type Friend,
  type Profile,
  type ReceivedTap,
} from './rows';

const SEND_TIMEOUT_MS = 15_000;
const INBOX_LIMIT = 100;

function client() {
  if (!supabase) throw new Error('This build of taTap has no server set up.');
  return supabase;
}

/** `message` is where our SQL functions put their code; `code` is where Supabase Auth does. */
function check(error: { message: string; code?: string | undefined } | null, from: 'auth' | 'database'): void {
  if (error) throw new Error(readableError(from === 'auth' ? error.code : error.message));
}

async function call(fn: string, args?: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await client().rpc(fn, args);
  check(error, 'database');
  return data;
}

// Account

export async function requestCode(email: string): Promise<void> {
  check((await client().auth.signInWithOtp({ email })).error, 'auth');
}

export async function verifyCode(email: string, token: string): Promise<void> {
  check((await client().auth.verifyOtp({ email, token, type: 'email' })).error, 'auth');
}

export async function signOut(): Promise<void> {
  check((await client().auth.signOut({ scope: 'local' })).error, 'auth');
}

export async function deleteAccount(): Promise<void> {
  await call('delete_account');
  // The account is gone, so only the copy of the session on this device is left to clear.
  await client().auth.signOut({ scope: 'local' });
}

export async function loadProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await client()
    .from('profiles')
    .select('handle, display_name')
    .eq('id', userId)
    .maybeSingle<{ handle: string; display_name: string }>();
  check(error, 'database');
  return data && { handle: data.handle, displayName: data.display_name };
}

export async function saveProfile(profile: Profile): Promise<void> {
  await call('save_profile', { p_handle: profile.handle, p_display_name: profile.displayName });
}

// Friends

export async function loadFriends(myId: string): Promise<Friend[]> {
  const [connections, blocks] = await Promise.all([
    client()
      .from('connections')
      .select(
        `status,
         requester:profiles!connections_requester_fkey(id, handle, display_name),
         addressee:profiles!connections_addressee_fkey(id, handle, display_name)`,
      )
      .order('created_at'),
    client()
      .from('blocks')
      .select('blocked:profiles!blocks_blocked_fkey(id, handle, display_name)')
      .order('created_at'),
  ]);
  check(connections.error, 'database');
  check(blocks.error, 'database');
  return [
    ...connectionRow.array().parse(connections.data).map((row) => toFriend(row, myId)),
    ...blockRow.array().parse(blocks.data).map(toBlocked),
  ];
}

export async function requestConnection(handle: string): Promise<'pending' | 'accepted'> {
  return (await call('request_connection', { p_handle: handle })) === 'accepted' ? 'accepted' : 'pending';
}

export const acceptConnection = (userId: string) => call('accept_connection', { p_other: userId });
export const removeConnection = (userId: string) => call('remove_connection', { p_other: userId });
export const blockUser = (userId: string) => call('block_user', { p_other: userId });
export const unblockUser = (userId: string) => call('unblock_user', { p_other: userId });

// Taps

async function invokeSendTap(request: TapRequest): Promise<void> {
  const { error } = await client().functions.invoke('send-tap', {
    body: request,
    timeout: SEND_TIMEOUT_MS,
  });
  if (!error) return;
  if (error instanceof FunctionsHttpError) {
    const body = (await (error.context as Response).json().catch(() => null)) as { error?: string } | null;
    if (isKnownError(body?.error)) throw new Error(readableError(body?.error));
  }
  throw new UnconfirmedError('No answer came back from the server.');
}

export const sendTap = supabase ? invokeSendTap : null;

export async function loadInbox(myId: string): Promise<ReceivedTap[]> {
  const { data, error } = await client()
    .from('taps')
    .select('id, sender_id, body, emoji, created_at, read_at, sender:profiles!taps_sender_id_fkey(display_name)')
    .eq('recipient_id', myId)
    .order('created_at', { ascending: false })
    .limit(INBOX_LIMIT);
  check(error, 'database');
  return tapRow.array().parse(data).map(toReceivedTap);
}

export const markTapsRead = (ids: string[]) => call('mark_taps_read', { p_ids: ids });

/**
 * Calls back when a tap arrives, and each time the live connection is made, since
 * taps may have arrived while it was down. Returns a function that stops listening.
 */
export function onInboxChanged(myId: string, listener: () => void): () => void {
  const channel = client()
    // `wait` holds SUBSCRIBED until the server is really listening, so nothing slips between.
    .channel(`inbox:${myId}`, { config: { postgres_changes_options: { wait: true } } })
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'taps', filter: `recipient_id=eq.${myId}` },
      listener,
    )
    .subscribe((status) => {
      if (status === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) listener();
    });
  return () => void client().removeChannel(channel);
}

export const registerPushToken = (token: string) => call('register_push_token', { p_token: token });
export const unregisterPushToken = (token: string) => call('unregister_push_token', { p_token: token });
