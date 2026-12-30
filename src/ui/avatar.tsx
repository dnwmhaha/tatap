import { StyleSheet, Text, View } from 'react-native';

import { ink, personColors, type PersonColor } from '@/core/colors';
import { initials } from '@/core/tiles';

import { font, useTheme } from './theme';

interface AvatarProps {
  name: string;
  /** Null for someone who is not on the pad, so has no colour yet. */
  color: PersonColor | null;
  size?: number;
  /** For use on top of the person's own colour. */
  inverted?: boolean;
}

/** Decorative: the person's name is always next to it. */
export function Avatar({ name, color, size = 56, inverted = false }: AvatarProps) {
  const theme = useTheme();
  const fill = color ? personColors[color] : theme.pressed;
  const text = color ? ink : theme.text;
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: inverted ? text : fill },
      ]}
    >
      <Text
        allowFontScaling={false}
        style={[styles.text, { fontSize: size * 0.38, lineHeight: size * 0.5, color: inverted ? fill : text }]}
      >
        {initials(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center' },
  text: { fontFamily: font.medium },
});
