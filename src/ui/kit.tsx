import type { ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { font, useTheme } from './theme';

const MAX_WIDTH = 720;

type Variant = 'body' | 'title' | 'label' | 'muted';

export function Txt({ variant = 'body', style, ...props }: TextProps & { variant?: Variant }) {
  const theme = useTheme();
  const color = variant === 'muted' ? theme.muted : theme.text;
  return <Text {...props} style={[styles[variant], { color }, style]} />;
}

/** A scrolling page under the navigation header. */
export function Page({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + 32 }]}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      {children}
    </ScrollView>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Txt variant="label" accessibilityRole="header">
        {title}
      </Txt>
      {children}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return <View style={[styles.card, { backgroundColor: theme.surface }, style]}>{children}</View>;
}

interface ButtonProps {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'plain' | 'danger';
  disabled?: boolean;
  /** For when the label alone is ambiguous, such as "Remove" in a list. */
  accessibilityLabel?: string;
}

export function Button({ label, onPress, kind = 'plain', disabled = false, accessibilityLabel }: ButtonProps) {
  const theme = useTheme();
  const color = { primary: theme.onStrong, plain: theme.text, danger: theme.danger }[kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        kind === 'primary'
          ? { backgroundColor: theme.strong, borderColor: theme.strong }
          : { borderColor: theme.line },
        { opacity: disabled ? 0.45 : pressed ? 0.7 : 1 },
      ]}
    >
      <Text style={[styles.buttonText, { color }]}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <Txt variant="muted">{label}</Txt>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.muted}
        {...props}
        style={[
          styles.input,
          { color: theme.text, borderColor: theme.line, backgroundColor: theme.surface },
          props.multiline && styles.multiline,
          props.style,
        ]}
      />
      {hint ? <Txt variant="muted">{hint}</Txt> : null}
    </View>
  );
}

export function Problem({ children }: { children: string | null }) {
  const theme = useTheme();
  if (!children) return null;
  return (
    <Txt accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: theme.danger }}>
      {children}
    </Txt>
  );
}

export function Offline() {
  return <Txt>taTap can’t reach the server. You are still signed in, and it reconnects by itself.</Txt>;
}

interface ChoiceProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** 'radio' when one of a group must be chosen, 'checkbox' when any number can be. */
  role: 'radio' | 'checkbox';
}

export function Choice({ label, selected, onPress, role }: ChoiceProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={{ checked: selected }}
      aria-checked={selected}
      onPress={onPress}
      style={[
        styles.button,
        selected
          ? { backgroundColor: theme.strong, borderColor: theme.strong }
          : { borderColor: theme.line },
      ]}
    >
      <Text style={[styles.buttonText, { color: selected ? theme.onStrong : theme.text }]}>{label}</Text>
    </Pressable>
  );
}

export function Wrap({ children }: { children: ReactNode }) {
  return <View style={styles.wrap}>{children}</View>;
}

/** Lays keys out in equal columns. Keys in one row share the tallest one's height. */
export function KeyGrid({ children }: { children: ReactNode[] }) {
  const { width } = useWindowDimensions();
  const columns = Math.max(2, Math.min(4, Math.floor(width / 190)));
  const rows = Array.from({ length: Math.ceil(children.length / columns) }, (_, row) =>
    children.slice(row * columns, (row + 1) * columns),
  );
  return (
    <View style={styles.grid}>
      {rows.map((row, index) => (
        <View key={index} style={styles.gridRow}>
          {row}
          {Array.from({ length: columns - row.length }, (_, blank) => (
            <View key={`blank-${blank}`} style={styles.blank} />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 16, lineHeight: 22 },
  title: { fontFamily: font.bold, fontSize: 32, lineHeight: 38 },
  label: { fontFamily: font.bold, fontSize: 19, lineHeight: 25 },
  muted: { fontSize: 14, lineHeight: 20 },
  page: { padding: 16, gap: 28, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  section: { gap: 12 },
  card: { borderRadius: 14, padding: 14, gap: 10 },
  button: {
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontFamily: font.medium, fontSize: 16 },
  field: { gap: 6 },
  input: { minHeight: 48, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16 },
  multiline: { minHeight: 76, textAlignVertical: 'top' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  grid: { gap: 10 },
  gridRow: { flexDirection: 'row', gap: 10 },
  // Same padding as a Key, or flex would size this column differently.
  blank: { flex: 1, paddingHorizontal: 14 },
});
