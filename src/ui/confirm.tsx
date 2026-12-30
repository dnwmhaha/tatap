import { Alert, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { create } from 'zustand';

import { Txt } from './kit';
import { font, useTheme } from './theme';

interface Question {
  title: string;
  detail: string;
  action: string;
  onConfirm: () => void;
}

const useQuestion = create<{ question: Question | null }>(() => ({ question: null }));

/** Asks before something that cannot be undone. `action` names the button. */
export function confirm(title: string, detail: string, action: string, onConfirm: () => void): void {
  if (Platform.OS === 'web') {
    // React Native's Alert does nothing on web, and desktop webviews may ignore window.confirm.
    useQuestion.setState({ question: { title, detail, action, onConfirm } });
    return;
  }
  Alert.alert(title, detail, [
    { text: 'Cancel', style: 'cancel' },
    { text: action, style: 'destructive', onPress: onConfirm },
  ]);
}

/** Shows questions on web and desktop. Rendered once, at the root. */
export function ConfirmHost() {
  const theme = useTheme();
  const { question } = useQuestion();
  const close = () => useQuestion.setState({ question: null });
  if (!question) return null;

  return (
    <Modal transparent visible onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={[styles.dialog, { backgroundColor: theme.surface }]}>
          <View style={styles.words}>
            <Txt variant="label" accessibilityRole="header">
              {question.title}
            </Txt>
            <Txt>{question.detail}</Txt>
          </View>
          <View style={[styles.actions, { borderColor: theme.line }]}>
            <Action label="Cancel" color={theme.text} onPress={close} />
            <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: theme.line }} />
            <Action
              label={question.action}
              color={theme.danger}
              onPress={() => {
                close();
                question.onConfirm();
              }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function Action({ label, color, onPress }: { label: string; color: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && { backgroundColor: theme.pressed }]}
    >
      <Text style={[styles.actionText, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0, 0, 0, 0.65)' },
  dialog: { width: '100%', maxWidth: 420, alignSelf: 'center', borderRadius: 10, overflow: 'hidden' },
  words: { padding: 24, gap: 8 },
  actions: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  action: { flex: 1, minHeight: 56, padding: 8, alignItems: 'center', justifyContent: 'center' },
  actionText: { fontFamily: font.medium, fontSize: 17, textAlign: 'center' },
});
