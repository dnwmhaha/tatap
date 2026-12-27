import { curatedPacks } from './curated';
import type { Data, Message, Pack, Person } from './model';

// Three-way merge for syncing. `base` is the last version this device saw on the
// server, `mine` is this device now, `theirs` is the server now.
//
// A change made on one side only is kept. If both sides changed the same field,
// mine wins, because it is what the user is looking at. An item deleted on one
// side but edited on the other is kept.
//
// Forms use the same rules when saving, because a sync may have changed the item since
// the form opened: `base` is the item then, `mine` the form, `theirs` the item now.

/** Structural equality that ignores key order, which Postgres jsonb does not keep. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => key in right && same(left[key], right[key]));
}

function pick<T>(base: T | undefined, mine: T, theirs: T): T {
  return same(mine, base) ? theirs : mine;
}

/** Merges an ordered list of ids: who is in it, then in which order. */
function mergeIds(base: string[], mine: string[], theirs: string[], keep: (id: string) => boolean): string[] {
  const inBase = new Set(base);
  const inMine = new Set(mine);
  const inTheirs = new Set(theirs);
  const survives = (id: string) => (inMine.has(id) && inTheirs.has(id)) || !inBase.has(id) || keep(id);

  // Compare order over shared ids only, so an addition alone does not count as reordering.
  const shared = (ids: string[]) => ids.filter((id) => inBase.has(id) && inMine.has(id) && inTheirs.has(id));
  const reordered = !same(shared(mine), shared(base));
  const [lead, other] = reordered ? [mine, theirs] : [theirs, mine];

  const result = lead.filter(survives);
  const present = new Set(result);
  other.forEach((id, index) => {
    if (present.has(id) || !survives(id)) return;
    // Keep it after the neighbour it followed on its own side.
    const before = other.slice(0, index).findLast((candidate) => present.has(candidate));
    result.splice(before === undefined ? 0 : result.indexOf(before) + 1, 0, id);
    present.add(id);
  });
  return result;
}

function mergeItems<T extends { id: string }>(
  base: readonly T[],
  mine: readonly T[],
  theirs: readonly T[],
  mergeItem: (base: T | undefined, mine: T, theirs: T) => T,
): T[] {
  const byId = (items: readonly T[]) => new Map(items.map((item) => [item.id, item]));
  const [b, m, t] = [byId(base), byId(mine), byId(theirs)];
  // An item missing on one side was deleted there. Keep it only if the other side edited it.
  const edited = (id: string) => !same(m.get(id) ?? t.get(id), b.get(id));

  return mergeIds([...b.keys()], [...m.keys()], [...t.keys()], edited).map((id) => {
    const [my, their] = [m.get(id), t.get(id)];
    return my && their ? mergeItem(b.get(id), my, their) : (my ?? their)!;
  });
}

export const mergeMessage = (base: Message | undefined, mine: Message, theirs: Message): Message => ({
  id: mine.id,
  text: pick(base?.text, mine.text, theirs.text),
  emoji: pick(base?.emoji, mine.emoji, theirs.emoji),
});

function mergePack(known: Pack | undefined, mine: Pack, theirs: Pack): Pack {
  // A starter pack added on both sides: the untouched copy must not undo the other's edits.
  const base = known ?? curatedPacks.find((pack) => pack.id === mine.id);
  return {
    id: mine.id,
    name: pick(base?.name, mine.name, theirs.name),
    messages: mergeItems(base?.messages ?? [], mine.messages, theirs.messages, mergeMessage),
  };
}

export const mergePerson = (base: Person | undefined, mine: Person, theirs: Person): Person => ({
  id: mine.id,
  name: pick(base?.name, mine.name, theirs.name),
  color: pick(base?.color, mine.color, theirs.color),
  route: pick(base?.route, mine.route, theirs.route),
  packIds: mergeIds(base?.packIds ?? [], mine.packIds, theirs.packIds, () => false),
});

export function mergeData(base: Data, mine: Data, theirs: Data): Data {
  // Someone added separately on two devices has two ids. Keep the server's. Families can
  // share a phone or email, so an address alone is not enough, but a friend's account is.
  const nameOf = (person: Person) => person.name.trim().toLowerCase();
  const samePerson = (a: Person, b: Person) =>
    a.route.channel === 'tatap' && b.route.channel === 'tatap'
      ? a.route.userId === b.route.userId
      : same(a.route, b.route) && nameOf(a) === nameOf(b);
  const known = new Set(base.people.map((person) => person.id));
  const isDuplicate = (person: Person) =>
    !known.has(person.id) &&
    theirs.people.some((other) => other.id !== person.id && !known.has(other.id) && samePerson(other, person));

  const packs = mergeItems(base.packs, mine.packs, theirs.packs, mergePack);
  const packIds = new Set(packs.map((pack) => pack.id));
  return {
    version: 1,
    people: mergeItems(
      base.people,
      mine.people.filter((person) => !isDuplicate(person)),
      theirs.people,
      mergePerson,
    ).map((person) => ({ ...person, packIds: person.packIds.filter((id) => packIds.has(id)) })),
    packs,
  };
}

/**
 * Adds `mine` to `theirs`, for data that comes from a different account. Nothing in
 * `theirs` is deleted or changed, whatever is missing or different in `mine`.
 */
export function addData(mine: Data, theirs: Data): Data {
  // A base with only what both sides have, as `mine` has it: then nothing looks deleted,
  // and every difference looks like an edit by `theirs`.
  const shared = <T extends { id: string }>(ours: readonly T[], others: readonly T[]) =>
    ours.flatMap((item) => {
      const other = others.find(({ id }) => id === item.id);
      return other ? [[item, other] as const] : [];
    });
  const base: Data = {
    version: 1,
    people: shared(mine.people, theirs.people).map(([person, other]) => ({
      ...person,
      packIds: person.packIds.filter((id) => other.packIds.includes(id)),
    })),
    packs: shared(mine.packs, theirs.packs).map(([pack, other]) => ({
      ...pack,
      messages: shared(pack.messages, other.messages).map(([message]) => message),
    })),
  };
  return mergeData(base, mine, theirs);
}
