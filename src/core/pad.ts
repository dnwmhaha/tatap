import type { SendResult } from './send';

/**
 * The two-tap state machine. Time and ids are passed in, so the same events
 * always give the same state.
 */
export type Pad = { unconfirmed: readonly Attempt[] } & (
  | { step: 'who'; notice: Notice | null }
  | { step: 'what'; personId: string; armedAt: number; failure: Failure | null }
  | { step: 'sending'; messageId: string; attempt: Attempt }
);

/** One try at sending `content` to a person. */
export interface Attempt {
  personId: string;
  content: string;
  clientId: string;
  startedAt: number;
}

export interface Notice {
  personId: string;
  messageId: string;
  status: 'sent' | 'handed-off';
}

export interface Failure {
  reason: string;
  /** True when the message may have arrived even though no confirmation did. */
  unconfirmed: boolean;
}

export type PadEvent =
  | { type: 'pick-person'; personId: string; now: number }
  | { type: 'pick-message'; messageId: string; content: string; newClientId: string; now: number }
  | { type: 'finished'; clientId: string; result: SendResult; now: number }
  /** The messages on screen moved or changed, for example because another device synced. */
  | { type: 'messages-changed'; now: number }
  | { type: 'back' }
  | { type: 'clear-notice' };

/**
 * Messages appear where the people just were. Someone who double-taps a person
 * would otherwise send whatever message landed under their finger.
 */
export const ARM_GUARD_MS = 350;

/**
 * Sending the same words to the same person this soon after an unconfirmed try
 * is a retry, so it reuses the client id and the server drops the duplicate.
 * Later than this it is a new message that happens to say the same thing.
 */
export const RETRY_WINDOW_MS = 10 * 60_000;

export const initialPad: Pad = { step: 'who', notice: null, unconfirmed: [] };

export function padReducer(pad: Pad, event: PadEvent): Pad {
  const { unconfirmed } = pad;
  switch (event.type) {
    case 'pick-person':
      // Also allowed from 'what': the inbox can start a reply while someone else is picked.
      if (pad.step === 'sending') return pad;
      return { step: 'what', personId: event.personId, armedAt: event.now, failure: null, unconfirmed };

    case 'pick-message': {
      if (pad.step !== 'what' || event.now - pad.armedAt < ARM_GUARD_MS) return pad;
      const recent = unconfirmed.filter(({ startedAt }) => event.now - startedAt < RETRY_WINDOW_MS);
      const attempt = recent.find(
        ({ personId, content }) => personId === pad.personId && content === event.content,
      ) ?? {
        personId: pad.personId,
        content: event.content,
        clientId: event.newClientId,
        startedAt: event.now,
      };
      return { step: 'sending', messageId: event.messageId, attempt, unconfirmed: recent };
    }

    case 'messages-changed':
      // The finger may already be on its way down, so guard again.
      return pad.step === 'what' ? { ...pad, armedAt: event.now } : pad;

    case 'finished': {
      if (pad.step !== 'sending' || pad.attempt.clientId !== event.clientId) return pad;
      const { attempt } = pad;
      const { result } = event;
      const others = unconfirmed.filter(({ clientId }) => clientId !== attempt.clientId);
      if (result.status !== 'failed') {
        return {
          step: 'who',
          notice: { personId: attempt.personId, messageId: pad.messageId, status: result.status },
          unconfirmed: others,
        };
      }
      return {
        step: 'what',
        personId: attempt.personId,
        // The failure appears above the messages and pushes them down.
        armedAt: event.now,
        failure: { reason: result.reason, unconfirmed: result.unconfirmed },
        unconfirmed: result.unconfirmed ? [...others, attempt] : others,
      };
    }

    case 'back':
      return pad.step === 'what' ? { step: 'who', notice: null, unconfirmed } : pad;

    case 'clear-notice':
      return pad.step === 'who' && pad.notice ? { ...pad, notice: null } : pad;
  }
}
