import { randomUUID } from 'expo-crypto';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { sendTap } from '@/backend/api';
import { messageLine, type Message, type Person } from '@/core/model';
import { ARM_GUARD_MS, initialPad, padReducer, type Pad, type PadEvent } from '@/core/pad';
import { send } from '@/core/send';
import { openUrl } from '@/desktop/bridge';

export const usePad = create<Pad>(() => initialPad);

export function dispatchPad(event: PadEvent): void {
  usePad.setState((pad) => padReducer(pad, event), true);
}

export function pickPerson(personId: string): void {
  dispatchPad({ type: 'pick-person', personId, now: performance.now() });
}

/** The first tap. On the person who is already open, it closes them again. */
export function togglePerson(personId: string): void {
  const pad = usePad.getState();
  if (pad.step !== 'what' || pad.personId !== personId) return pickPerson(personId);
  // A double-tap should open, not open and close.
  if (performance.now() - pad.armedAt >= ARM_GUARD_MS) dispatchPad({ type: 'back' });
}

/** The second tap. Does nothing if the pad ignores it (still guarded, or already sending). */
export async function pickMessage(person: Person, message: Message): Promise<void> {
  const before = usePad.getState();
  dispatchPad({
    type: 'pick-message',
    messageId: message.id,
    content: messageLine(message),
    newClientId: randomUUID(),
    now: performance.now(),
  });
  const pad = usePad.getState();
  if (pad === before || pad.step !== 'sending') return;

  const result = await send(person, message, pad.attempt.clientId, {
    smsStyle:
      Platform.OS === 'ios' || (Platform.OS === 'web' && /Mac|iPhone|iPad/.test(navigator.userAgent))
        ? 'apple'
        : 'standard',
    openUrl,
    sendTap,
  });
  dispatchPad({ type: 'finished', clientId: pad.attempt.clientId, result, now: performance.now() });
}
