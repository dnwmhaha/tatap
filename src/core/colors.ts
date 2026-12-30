/** Every colour is light enough for `ink` text at WCAG AA (checked in tests). */
export const personColors = {
  marigold: '#FAA62A',
  coral: '#FF7A70',
  mint: '#3FCF8E',
  sky: '#6DB8F2',
  lilac: '#B79FDD',
  lime: '#9CCD66',
  pink: '#F79AC0',
  aqua: '#5CCFD6',
} as const;

export type PersonColor = keyof typeof personColors;
export const personColorNames = Object.keys(personColors) as [PersonColor, ...PersonColor[]];

export const ink = '#1F2432';

/** The first unused colour, then the least used, so neighbours are easy to tell apart. */
export function nextColor(used: readonly PersonColor[]): PersonColor {
  const count = (name: PersonColor) => used.filter((color) => color === name).length;
  return personColorNames.reduce((best, name) => (count(name) < count(best) ? name : best));
}
