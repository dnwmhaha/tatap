/** Every colour is light enough for `ink` text at WCAG AA (checked in tests). */
export const personColors = {
  marigold: '#FFC23C',
  coral: '#FF8566',
  mint: '#5AD6AC',
  sky: '#74BCFF',
  lilac: '#BBA3FF',
  lime: '#C3E04F',
  pink: '#FF9FCB',
  aqua: '#6FDDE8',
} as const;

export type PersonColor = keyof typeof personColors;
export const personColorNames = Object.keys(personColors) as [PersonColor, ...PersonColor[]];

export const ink = '#141A22';

/** The first unused colour, then the least used, so neighbours are easy to tell apart. */
export function nextColor(used: readonly PersonColor[]): PersonColor {
  const count = (name: PersonColor) => used.filter((color) => color === name).length;
  return personColorNames.reduce((best, name) => (count(name) < count(best) ? name : best));
}
