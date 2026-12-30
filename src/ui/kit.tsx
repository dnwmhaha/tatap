import type { ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from './icon';
import { brand, font, useTheme } from './theme';

export const MAX_WIDTH = 720;

type Variant = 'body' | 'title' | 'label' | 'muted';

export function Txt({ variant = 'body', style, ...props }: TextProps & { variant?: Variant }) {
  const theme = useTheme();
  const color = variant === 'muted' ? theme.muted : theme.text;
  return <Text {...props} style={[styles[variant], { color }, style]} />;
}

/** A scrolling page under the navigation bar. */
export function Page({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + 40 }, style]}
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

/** Items in a list, each closed off by a hairline. */
export function Rows({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <View style={[styles.rows, { borderColor: theme.line }]}>{children}</View>;
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return <View style={[styles.row, { borderColor: theme.line }, style]}>{children}</View>;
}

interface ButtonProps {
  label: string;
  onPress: () => void;
  /** 'brand' is for the one invitation on a navy screen. */
  kind?: 'primary' | 'plain' | 'danger' | 'brand';
  disabled?: boolean;
  /** For when the label alone is ambiguous, such as "Remove" in a list. */
  accessibilityLabel?: string;
}

export function Button({ label, onPress, kind = 'plain', disabled = false, accessibilityLabel }: ButtonProps) {
  const theme = useTheme();
  const [fill, edge, text] = {
    primary: [theme.strong, theme.strong, theme.onStrong],
    brand: [brand.coral, brand.coral, brand.onCoral],
    plain: ['transparent', theme.outline, theme.text],
    danger: ['transparent', theme.outline, theme.danger],
  }[kind] as [string, string, string];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: fill, borderColor: edge, opacity: disabled ? 0.45 : pressed ? 0.7 : 1 },
      ]}
    >
      <Text style={[styles.buttonText, { color: text }]}>{label}</Text>
    </Pressable>
  );
}

interface IconButtonProps {
  icon: IconName;
  /** Icons have no visible label, so this is required. */
  label: string;
  onPress: () => void;
  color?: string;
  disabled?: boolean;
  expanded?: boolean;
}

export function IconButton({ icon, label, onPress, color, disabled = false, expanded }: IconButtonProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, expanded }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, { opacity: disabled ? 0.3 : pressed ? 0.5 : 1 }]}
    >
      <Icon name={icon} color={color ?? theme.text} />
    </Pressable>
  );
}

interface FieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string | null;
}

export function Field({ label, hint, error = null, ...props }: FieldProps) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <Txt variant="muted">{label}</Txt>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        aria-invalid={error !== null}
        placeholderTextColor={theme.muted}
        selectionColor={brand.coral}
        {...props}
        style={[
          styles.input,
          { color: theme.text, borderColor: error ? theme.danger : theme.outline },
          props.multiline && styles.multiline,
          props.style,
        ]}
      />
      {error ? <Problem>{error}</Problem> : hint ? <Txt variant="muted">{hint}</Txt> : null}
    </View>
  );
}

export function Problem({ children }: { children: string | null }) {
  const theme = useTheme();
  if (!children) return null;
  return (
    <View style={styles.problem} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Icon name="error" size={20} color={theme.danger} />
      <Txt style={{ color: theme.danger, flex: 1 }}>{children}</Txt>
    </View>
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
      style={({ pressed }) => [
        styles.button,
        styles.choice,
        selected
          ? { backgroundColor: theme.strong, borderColor: theme.strong }
          : { borderColor: theme.outline },
        pressed && { opacity: 0.7 },
      ]}
    >
      {selected && role === 'checkbox' ? <Icon name="check" size={18} color={theme.onStrong} /> : null}
      <Text style={[styles.buttonText, { color: selected ? theme.onStrong : theme.text }]}>{label}</Text>
    </Pressable>
  );
}

export function Wrap({ children }: { children: ReactNode }) {
  return <View style={styles.wrap}>{children}</View>;
}

const styles = StyleSheet.create({
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 23, maxWidth: 560 },
  title: { fontFamily: font.light, fontSize: 28, lineHeight: 35 },
  label: { fontFamily: font.medium, fontSize: 18, lineHeight: 24 },
  muted: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, maxWidth: 560 },
  page: { padding: 16, paddingTop: 24, gap: 36, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  section: { gap: 14 },
  rows: { borderTopWidth: StyleSheet.hairlineWidth },
  row: {
    minHeight: 64,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  button: {
    minHeight: 48,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choice: { flexDirection: 'row', gap: 6, paddingHorizontal: 18 },
  buttonText: { fontFamily: font.medium, fontSize: 16 },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  field: { gap: 2 },
  input: { fontFamily: font.regular, minHeight: 48, borderBottomWidth: 1, paddingVertical: 10, fontSize: 18 },
  multiline: { minHeight: 76, textAlignVertical: 'top' },
  problem: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
