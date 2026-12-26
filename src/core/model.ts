import { z } from 'zod';

import { personColorNames } from './colors';

export const MAX_MESSAGE_LENGTH = 280;
export const MAX_NAME_LENGTH = 40;

const id = z.string().min(1);

/** Where a tap goes. New kinds of target (a light, a local AI) are added here. */
export const routeSchema = z.discriminatedUnion('channel', [
  z.object({ channel: z.literal('tatap'), userId: z.uuid(), handle: z.string() }),
  z.object({ channel: z.literal('sms'), phone: z.string() }),
  z.object({ channel: z.literal('whatsapp'), phone: z.string() }),
  z.object({ channel: z.literal('email'), email: z.string() }),
]);
export type Route = z.infer<typeof routeSchema>;
export type Channel = Route['channel'];

export const messageSchema = z.object({
  id,
  text: z.string().min(1).max(MAX_MESSAGE_LENGTH),
  emoji: z.string().max(16).nullable(),
});
export type Message = z.infer<typeof messageSchema>;

export const packSchema = z.object({
  id,
  name: z.string().min(1).max(MAX_NAME_LENGTH),
  messages: z.array(messageSchema),
});
export type Pack = z.infer<typeof packSchema>;

export const personSchema = z.object({
  id,
  name: z.string().min(1).max(MAX_NAME_LENGTH),
  color: z.enum(personColorNames),
  route: routeSchema,
  /** Packs shown for this person, in display order. */
  packIds: z.array(id),
});
export type Person = z.infer<typeof personSchema>;

export const dataSchema = z.object({
  version: z.literal(1),
  people: z.array(personSchema),
  packs: z.array(packSchema),
});
/** Everything taTap keeps on the device. */
export type Data = z.infer<typeof dataSchema>;

export const channelLabels: Record<Channel, string> = {
  tatap: 'taTap',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
  email: 'Email',
};

/** The message as it is delivered to another app. */
export function messageLine(message: Message): string {
  return message.emoji ? `${message.text} ${message.emoji}` : message.text;
}
