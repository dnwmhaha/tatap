import { useColorScheme } from 'react-native';

import { ink } from '@/core/colors';

export const font = {
  bold: 'BricolageGrotesque_700Bold',
  medium: 'BricolageGrotesque_500Medium',
} as const;

const light = {
  background: '#EDF0F3',
  surface: '#FFFFFF',
  line: '#CBD2DA',
  text: ink,
  muted: '#55606E',
  danger: '#B3261E',
  /** Primary buttons. */
  strong: ink,
  onStrong: '#FFFFFF',
};
export type Theme = typeof light;

const dark: Theme = {
  background: ink,
  surface: '#202833',
  line: '#3A4553',
  text: '#F2F5F8',
  muted: '#A3AEBB',
  danger: '#FF9A90',
  strong: '#F2F5F8',
  onStrong: ink,
};

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}
