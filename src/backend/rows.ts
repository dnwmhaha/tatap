import { z } from 'zod';

// Shapes of what the backend returns, and the readable form the app uses.

const profileRow = z.object({ id: z.uuid(), handle: z.string(), display_name: z.string() });

export const connectionRow = z.object({
  status: z.enum(['pending', 'accepted']),
  requester: profileRow,
  addressee: profileRow,
});

export const blockRow = z.object({ blocked: profileRow });

export const tapRow = z.object({
  id: z.uuid(),
  sender_id: z.uuid(),
  body: z.string(),
  emoji: z.string().nullable(),
  created_at: z.string(),
  read_at: z.string().nullable(),
  // Null once you no longer share a connection with the sender.
  sender: z.object({ display_name: z.string() }).nullable(),
});

export interface Profile {
  handle: string;
  displayName: string;
}

export interface Friend extends Profile {
  userId: string;
  state: 'friend' | 'incoming' | 'outgoing' | 'blocked';
}

export interface ReceivedTap {
  id: string;
  senderId: string;
  senderName: string;
  body: string;
  emoji: string | null;
  createdAt: string;
  read: boolean;
}

export function toFriend(row: z.infer<typeof connectionRow>, myId: string): Friend {
  const iAsked = row.requester.id === myId;
  const other = iAsked ? row.addressee : row.requester;
  return friend(other, row.status === 'accepted' ? 'friend' : iAsked ? 'outgoing' : 'incoming');
}

export function toBlocked(row: z.infer<typeof blockRow>): Friend {
  return friend(row.blocked, 'blocked');
}

function friend(profile: z.infer<typeof profileRow>, state: Friend['state']): Friend {
  return { userId: profile.id, handle: profile.handle, displayName: profile.display_name, state };
}

export function toReceivedTap(row: z.infer<typeof tapRow>): ReceivedTap {
  return {
    id: row.id,
    senderId: row.sender_id,
    senderName: row.sender?.display_name ?? 'Someone you removed',
    body: row.body,
    emoji: row.emoji,
    createdAt: row.created_at,
    read: row.read_at !== null,
  };
}

/** Unread taps in `after` that were not in `before`, oldest first. */
export function newTaps(before: readonly ReceivedTap[], after: readonly ReceivedTap[]): ReceivedTap[] {
  const seen = new Set(before.map((tap) => tap.id));
  return after.filter((tap) => !tap.read && !seen.has(tap.id)).reverse();
}

const errorText: Record<string, string> = {
  not_signed_in: 'Sign in again to continue.',
  not_connected: 'You are not connected yet. They need to accept your request first.',
  invalid_message: 'That message is empty or too long.',
  rate_limited: 'You are sending too quickly. Wait a minute and try again.',
  handle_taken: 'That handle is taken. Try another.',
  invalid_profile: 'Use 3 to 20 letters, numbers or underscores for your handle.',
  handle_not_found: 'Nobody uses that handle. Check the spelling.',
  cannot_add_self: "That's your own handle.",
  profile_required: 'Choose your handle first.',
  too_many_requests: 'You have 50 requests waiting. Cancel some before sending more.',
  unblock_first: 'You blocked this person. Unblock them first.',
  request_not_found: 'That request was withdrawn.',
  pad_rejected: 'Your pad is too large to sync. Delete some messages or packs.',
  otp_expired: 'That code is wrong or has expired. Ask for a new one.',
  over_email_send_rate_limit: 'Too many codes sent. Wait a few minutes and try again.',
  email_address_invalid: 'That email address does not look right.',
};

/** True for errors our own SQL raised, which means nothing was stored. */
export function isKnownError(code: string | undefined): boolean {
  return code !== undefined && code in errorText;
}

/** Turns a backend error code into something a person can act on. */
export function readableError(code: string | undefined): string {
  return (code && errorText[code]) || "taTap couldn't reach the server. Check your connection and try again.";
}
