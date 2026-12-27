import { Pressable, StyleSheet, Text, View } from 'react-native';

import { font } from './theme';

interface KeyProps {
  title: string;
  /** Small line under the title. */
  detail?: string | undefined;
  emoji?: string | null;
  color: string;
  textColor: string;
  dimmed?: boolean;
  disabled?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
}

/** The big tappable key used for both taps. It sinks when pressed, like a real one. */
export function Key({
  title,
  detail,
  emoji,
  color,
  textColor,
  dimmed = false,
  disabled = false,
  onPress,
  onLongPress,
  accessibilityLabel,
  accessibilityHint,
}: KeyProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.key,
        { backgroundColor: color, opacity: dimmed ? 0.4 : 1 },
        pressed && styles.pressed,
      ]}
    >
      {emoji ? <Text style={styles.emoji}>{emoji}</Text> : null}
      <View style={styles.words}>
        <Text style={[styles.title, { color: textColor }]}>{title}</Text>
        {detail ? <Text style={[styles.detail, { color: textColor }]}>{detail}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  key: { flex: 1, minHeight: 112, borderRadius: 18, padding: 14, justifyContent: 'space-between', gap: 8 },
  pressed: { transform: [{ scale: 0.96 }] },
  emoji: { fontSize: 24, lineHeight: 30 },
  words: { marginTop: 'auto', gap: 2 },
  title: { fontFamily: font.bold, fontSize: 19, lineHeight: 23 },
  detail: { fontSize: 14, lineHeight: 19 },
});
