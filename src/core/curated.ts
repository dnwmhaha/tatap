import type { Data, Message, Pack } from './model';

const m = (id: string, emoji: string, text: string): Message => ({ id, emoji, text });

/**
 * Starter packs. On first launch the default ones are copied into the user's own
 * data, so editing a pack never touches this list and updates never undo edits.
 */
export const curatedPacks: readonly Pack[] = [
  {
    id: 'everyday',
    name: 'Everyday',
    messages: [
      m('on-my-way', '🏃', 'On my way'),
      m('running-late', '⏳', 'Running 10 minutes late'),
      m('here', '📍', "I'm here"),
      m('call-me', '📞', 'Call me when you can'),
      m('cant-talk', '🤫', "Can't talk now, text me"),
      m('yes', '👍', 'Yes'),
      m('no', '👎', 'No'),
      m('thanks', '🙏', 'Thank you'),
    ],
  },
  {
    id: 'family',
    name: 'Family',
    messages: [
      m('love-you', '❤️', 'Love you'),
      m('home-soon', '🏠', 'Home in 20 minutes'),
      m('dinner', '🍽️', "Dinner's ready"),
      m('need-anything', '🛒', 'At the shop. Need anything?'),
      m('pick-up', '🚗', 'Can you pick me up?'),
      m('arrived-safe', '✅', 'Got here safely'),
      m('good-night', '🌙', 'Good night'),
    ],
  },
  {
    id: 'work',
    name: 'Work',
    messages: [
      m('in-a-meeting', '📅', "In a meeting, I'll reply after"),
      m('joining', '🎧', 'Joining in 5 minutes'),
      m('start-without-me', '▶️', 'Please start without me'),
      m('looking-now', '👀', 'Looking at it now'),
      m('done', '✔️', 'Done'),
      m('off-today', '🌴', "I'm off today, back tomorrow"),
    ],
  },
  {
    id: 'care',
    name: 'Care',
    messages: [
      m('im-ok', '🙂', "I'm OK"),
      m('need-help', '🖐️', 'I need help, please come'),
      m('water', '💧', 'Could I have some water?'),
      m('in-pain', '🤕', "I'm in pain"),
      m('tired', '😴', "I'm resting now"),
      m('company', '💬', "I'd like some company"),
      m('took-medicine', '💊', 'I took my medicine'),
    ],
  },
];

const defaultPackIds = ['everyday', 'family', 'work'];

export function initialData(): Data {
  return {
    version: 1,
    people: [],
    packs: curatedPacks.filter((pack) => defaultPackIds.includes(pack.id)),
  };
}
