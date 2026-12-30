import { describe, expect, it } from 'vitest';

import { ARM_GUARD_MS, initialPad, RETRY_WINDOW_MS, padReducer, type Pad, type PadEvent } from '@/core/pad';

const run = (events: PadEvent[], from: Pad = initialPad) => events.reduce(padReducer, from);
const pickMina: PadEvent = { type: 'pick-person', personId: 'mina', now: 1000 };
const pick = (messageId: string, newClientId: string, now = 5000): PadEvent => ({
  type: 'pick-message',
  messageId,
  content: messageId,
  newClientId,
  now,
});
const fail = (clientId: string, unconfirmed: boolean): PadEvent => ({
  type: 'finished',
  clientId,
  result: { status: 'failed', reason: 'Why', unconfirmed },
  now: 4000,
});
const clientId = (pad: Pad) => (pad.step === 'sending' ? pad.attempt.clientId : null);

describe('padReducer', () => {
  it('sends on the second tap', () => {
    expect(run([pickMina, pick('yes', 'c1')])).toMatchObject({
      step: 'sending',
      messageId: 'yes',
      attempt: { personId: 'mina', clientId: 'c1' },
    });
  });

  it('ignores a message tapped as part of a double-tap on the person', () => {
    const armed = run([pickMina]);
    expect(run([pick('yes', 'c1', 1000 + ARM_GUARD_MS - 1)], armed)).toBe(armed);
    expect(run([pick('yes', 'c1', 1000 + ARM_GUARD_MS)], armed).step).toBe('sending');
  });

  it('guards again when the messages move under the finger', () => {
    const moved = run([pickMina, { type: 'messages-changed', now: 4900 }]);
    expect(run([pick('yes', 'c1', 5000)], moved).step).toBe('what');
    expect(run([pick('yes', 'c1', 4900 + ARM_GUARD_MS)], moved).step).toBe('sending');
  });

  it('guards again when a failure pushes the messages down', () => {
    const failed = run([pickMina, pick('no', 'c1', 2000), fail('c1', false)]);
    expect(run([pick('yes', 'c2', 4100)], failed).step).toBe('what');
    expect(run([pick('yes', 'c2', 4000 + ARM_GUARD_MS)], failed).step).toBe('sending');
  });

  it('ignores further taps while sending, so one tap is one message', () => {
    const sending = run([pickMina, pick('yes', 'c1')]);
    expect(run([pick('yes', 'c2'), pick('no', 'c3'), { type: 'back' }, pickMina], sending)).toBe(sending);
  });

  it('returns to people with a notice that says what really happened', () => {
    for (const status of ['sent', 'handed-off'] as const) {
      const pad = run([pickMina, pick('yes', 'c1'), { type: 'finished', clientId: 'c1', result: { status }, now: 6000 }]);
      expect(pad).toEqual({ step: 'who', notice: { personId: 'mina', messageId: 'yes', status }, unconfirmed: [] });
      expect(run([{ type: 'clear-notice' }], pad)).toEqual(initialPad);
    }
  });

  describe('after an unconfirmed send', () => {
    const lost = run([pickMina, pick('yes', 'c1'), fail('c1', true)]);

    it('reuses the client id for the same words to the same person', () => {
      expect(lost).toMatchObject({ step: 'what', failure: { reason: 'Why', unconfirmed: true } });
      expect(clientId(run([pick('yes', 'c2')], lost))).toBe('c1');
      expect(clientId(run([pick('no', 'c2')], lost))).toBe('c2');
    });

    it('still remembers it after going back, or after another message fails', () => {
      expect(clientId(run([{ type: 'back' }, pickMina, pick('yes', 'c2')], lost))).toBe('c1');
      expect(clientId(run([pick('no', 'c2'), fail('c2', true), pick('yes', 'c3')], lost))).toBe('c1');
    });

    it('does not apply it to someone else', () => {
      const leo: PadEvent = { type: 'pick-person', personId: 'leo', now: 1000 };
      expect(clientId(run([leo, pick('yes', 'c2')], lost))).toBe('c2');
    });

    it('forgets it once confirmed, or once a repeat is more likely a new message', () => {
      const sent: PadEvent = { type: 'finished', clientId: 'c1', result: { status: 'sent' }, now: 6000 };
      expect(clientId(run([pick('yes', 'c2'), sent, pickMina, pick('yes', 'c3')], lost))).toBe('c3');
      expect(clientId(run([pick('yes', 'c2', 5000 + RETRY_WINDOW_MS)], lost))).toBe('c2');
    });
  });

  it('uses a new client id when the server said no', () => {
    expect(clientId(run([pickMina, pick('yes', 'c1'), fail('c1', false), pick('yes', 'c2')]))).toBe('c2');
  });

  it('can move straight to another person, so a removed one never blocks the pad', () => {
    const leo: PadEvent = { type: 'pick-person', personId: 'leo', now: 9000 };
    expect(run([pickMina, pick('yes', 'c1'), fail('c1', true), leo])).toMatchObject({ step: 'what', personId: 'leo' });
  });

  it('ignores a result for a send that is no longer current', () => {
    const sending = run([pickMina, pick('yes', 'c1')]);
    const late: PadEvent = { type: 'finished', clientId: 'old', result: { status: 'sent' }, now: 6000 };
    expect(run([late], sending)).toBe(sending);
  });
});
