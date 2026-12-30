import { createContext, useContext } from 'react';
import { useColorScheme } from 'react-native';

import { ink } from '@/core/colors';

// The palette and type come from the original taTap design. DESIGN.md explains the choices.

export const font = {
  light: 'Roboto_300Light',
  regular: 'Roboto_400Regular',
  medium: 'Roboto_500Medium',
  /** Message tiles only. */
  tile: 'RobotoCondensed_700Bold',
} as const;

/** The same in light and dark. */
export const brand = {
  shell: '#252F3D',
  shellDeep: '#1F2432',
  onShell: '#FFFFFF',
  onShellMuted: '#A9B2BF',
  /** Fills and icons only. For words use `theme.accentText`, which has enough contrast. */
  coral: '#FF5252',
  onCoral: ink,
  sent: '#03AB49',
  onSent: '#FFFFFF',
} as const;

const light = {
  background: '#F4F4F4',
  surface: '#FFFFFF',
  pressed: '#E4E6E9',
  /** Hairlines between things. */
  line: '#D5D8DC',
  /** Edges of controls, which need more contrast than hairlines. */
  outline: '#78818D',
  text: ink,
  muted: '#5A6370',
  danger: '#B3261E',
  accentText: '#C62F2F',
  /** Primary buttons. */
  strong: '#252F3D',
  onStrong: '#FFFFFF',
};
export type Theme = typeof light;

export const darkTheme: Theme = {
  background: '#1F2432',
  surface: '#252F3D',
  pressed: '#323D4D',
  line: '#3A4553',
  outline: '#8893A1',
  text: '#F4F4F4',
  muted: '#A9B2BF',
  danger: '#FF9A90',
  accentText: '#FF7A70',
  strong: '#F4F4F4',
  onStrong: ink,
};

/** For parts that are navy even in light mode, such as sign-in. */
export const ThemeOverride = createContext<Theme | null>(null);

export function useTheme(): Theme {
  const scheme = useColorScheme();
  return useContext(ThemeOverride) ?? (scheme === 'dark' ? darkTheme : light);
}
