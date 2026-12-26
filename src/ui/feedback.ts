import * as Haptics from 'expo-haptics';

// Haptics are a bonus: a device without them must not turn a sent tap into an error.
const quietly = (work: Promise<void>) => void work.catch(() => undefined);

export const tapFeel = () => quietly(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
export const sentFeel = () => quietly(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
export const failedFeel = () => quietly(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
