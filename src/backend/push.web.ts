// The web build shows taps live while it is open, and has no push notifications.
export const pushSupported = false;
export const enablePush = async (_options: { ask: boolean }): Promise<boolean> => false;
export const disablePush = async (): Promise<void> => undefined;
export const forgetPush = async (): Promise<void> => undefined;
export const useOpenedNotification = (_open: () => void): void => undefined;
