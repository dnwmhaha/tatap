import type { Data, Message, Pack, Person } from './model';

// Pure updates to the on-device data. Each returns a new object.

function upsert<T extends { id: string }>(items: readonly T[], item: T): T[] {
  return items.some((existing) => existing.id === item.id)
    ? items.map((existing) => (existing.id === item.id ? item : existing))
    : [...items, item];
}

export function savePerson(data: Data, person: Person): Data {
  return { ...data, people: upsert(data.people, person) };
}

export function removePerson(data: Data, id: string): Data {
  return { ...data, people: data.people.filter((person) => person.id !== id) };
}

export function savePack(data: Data, pack: Pack): Data {
  return { ...data, packs: upsert(data.packs, pack) };
}

export function removePack(data: Data, id: string): Data {
  return {
    ...data,
    packs: data.packs.filter((pack) => pack.id !== id),
    people: data.people.map((person) => ({
      ...person,
      packIds: person.packIds.filter((packId) => packId !== id),
    })),
  };
}

export function saveMessage(pack: Pack, message: Message): Pack {
  return { ...pack, messages: upsert(pack.messages, message) };
}

export function removeMessage(pack: Pack, id: string): Pack {
  return { ...pack, messages: pack.messages.filter((message) => message.id !== id) };
}

/** Moves a message one place up (-1) or down (1). Out-of-range moves do nothing. */
export function moveMessage(pack: Pack, id: string, offset: -1 | 1): Pack {
  const from = pack.messages.findIndex((message) => message.id === id);
  const to = from + offset;
  const moving = pack.messages[from];
  const other = pack.messages[to];
  if (!moving || !other) return pack;
  const messages = [...pack.messages];
  messages[from] = other;
  messages[to] = moving;
  return { ...pack, messages };
}

/** The packs to show for a person, in their chosen order. */
export function packsFor(data: Data, person: Person): Pack[] {
  return person.packIds.flatMap((id) => data.packs.find((pack) => pack.id === id) ?? []);
}
