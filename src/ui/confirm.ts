import { Alert, Platform } from 'react-native';

/** Asks before something that cannot be undone. `action` names the button. */
export function confirm(title: string, detail: string, action: string, onConfirm: () => void): void {
  if (Platform.OS === 'web') {
    // React Native's Alert does nothing on web.
    if (window.confirm(`${title}\n\n${detail}`)) onConfirm();
    return;
  }
  Alert.alert(title, detail, [
    { text: 'Cancel', style: 'cancel' },
    { text: action, style: 'destructive', onPress: onConfirm },
  ]);
}
