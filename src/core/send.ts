import { messageLine, type Channel, type Message, type Person, type Route } from './model';

export type SendResult =
  /** taTap delivered it. */
  | { status: 'sent' }
  /** Another app opened with the text filled in. taTap cannot see what happens next. */
  | { status: 'handed-off' }
  /** `unconfirmed` means it may have arrived anyway, because no answer came back. */
  | { status: 'failed'; reason: string; unconfirmed: boolean };

/** Thrown by `sendTap` when the server's answer never arrived. */
export class UnconfirmedError extends Error {}

export interface TapRequest {
  /** Stays the same across retries, so the server can drop duplicates. */
  clientId: string;
  recipientId: string;
  body: string;
  emoji: string | null;
}

export interface SendDeps {
  /** Apple's Messages separates the body with '&' instead of the standard '?'. */
  smsStyle: 'apple' | 'standard';
  openUrl(url: string): Promise<unknown>;
  /** Null when this build has no backend. Rejects with a readable message on failure. */
  sendTap: ((request: TapRequest) => Promise<void>) | null;
}

type HandOffRoute = Exclude<Route, { channel: 'tatap' }>;

const appNames: Record<Exclude<Channel, 'tatap'>, string> = {
  sms: 'a messaging app',
  whatsapp: 'WhatsApp',
  email: 'an email app',
};

export function handOffUrl(route: HandOffRoute, text: string, smsStyle: SendDeps['smsStyle']): string {
  const body = encodeURIComponent(text);
  switch (route.channel) {
    case 'sms':
      return `sms:${route.phone}${smsStyle === 'apple' ? '&' : '?'}body=${body}`;
    case 'whatsapp':
      return `https://wa.me/${route.phone.slice(1)}?text=${body}`;
    case 'email':
      return `mailto:${encodeURIComponent(route.email).replace('%40', '@')}?subject=${body}&body=${body}`;
  }
}

/** Performs the second tap. Never rejects: every failure becomes a result to show. */
export async function send(
  person: Person,
  message: Message,
  clientId: string,
  deps: SendDeps,
): Promise<SendResult> {
  const { route } = person;
  if (route.channel === 'tatap') {
    if (!deps.sendTap) {
      return { status: 'failed', reason: 'This build of taTap has no server set up.', unconfirmed: false };
    }
    try {
      await deps.sendTap({
        clientId,
        recipientId: route.userId,
        body: message.text,
        emoji: message.emoji,
      });
      return { status: 'sent' };
    } catch (error) {
      return {
        status: 'failed',
        reason: error instanceof Error ? error.message : 'Something went wrong.',
        unconfirmed: error instanceof UnconfirmedError,
      };
    }
  }
  try {
    await deps.openUrl(handOffUrl(route, messageLine(message), deps.smsStyle));
    return { status: 'handed-off' };
  } catch {
    return {
      status: 'failed',
      reason: `Could not open ${appNames[route.channel]} on this device.`,
      unconfirmed: false,
    };
  }
}
