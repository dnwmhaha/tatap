import type { Message } from './model';

const MIN_TILE = 110;
/** Longer than this no longer fits a square tile, so the message gets a row to itself. */
export const WIDE_LENGTH = 40;

export function tileColumns(width: number): number {
  return Math.max(2, Math.min(6, Math.floor(width / MIN_TILE)));
}

/** Splits messages into rows of tiles without changing their order. Nothing is ever cut off or hidden. */
export function tileRows(messages: readonly Message[], columns: number): Message[][] {
  const rows: Message[][] = [];
  let open: Message[] | null = null;
  for (const message of messages) {
    if (message.text.length > WIDE_LENGTH) {
      rows.push([message]);
      open = null;
    } else if (open && open.length < columns) {
      open.push(message);
    } else {
      open = [message];
      rows.push(open);
    }
  }
  return rows;
}

/** Up to two characters to stand for a person. */
export function initials(name: string): string {
  const words = name.normalize('NFC').trim().split(/\s+/);
  const ends = words.length > 1 ? [words[0], words.at(-1)] : words;
  // Array.from splits by code point, so an emoji is not cut in half.
  return ends.map((word) => Array.from(word ?? '')[0] ?? '').join('').toUpperCase();
}
