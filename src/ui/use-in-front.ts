import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';

const onWeb = Platform.OS === 'web';

function subscribe(listener: () => void): () => void {
  if (onWeb) {
    window.addEventListener('focus', listener);
    window.addEventListener('blur', listener);
    return () => {
      window.removeEventListener('focus', listener);
      window.removeEventListener('blur', listener);
    };
  }
  const subscription = AppState.addEventListener('change', listener);
  return () => subscription.remove();
}

/** Whether the user can be looking at taTap: not in the background, or hidden in the tray. */
export const useInFront = (): boolean =>
  useSyncExternalStore(subscribe, () => (onWeb ? document.hasFocus() : AppState.currentState === 'active'));
