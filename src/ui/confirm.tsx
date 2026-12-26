import { Alert, Modal, Platform, StyleSheet, View } from 'react-native';
import { create } from 'zustand';

import { Button, Txt } from './kit';
import { useTheme } from './theme';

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
          <Txt variant="label">{question.title}</Txt>
          <Txt>{question.detail}</Txt>
          <View style={styles.actions}>
            <Button label="Cancel" onPress={close} />
            <Button
              kind="danger"
              label={question.action}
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

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(10, 14, 20, 0.6)' },
  dialog: { width: '100%', maxWidth: 420, alignSelf: 'center', borderRadius: 18, padding: 20, gap: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, marginTop: 8 },
});
