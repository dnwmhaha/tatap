import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/state/account';

import { Icon, type IconName } from './icon';
import { MAX_WIDTH } from './kit';
import { brand, font } from './theme';

const tabs: Record<string, { label: string; icon: IconName }> = {
  index: { label: 'People', icon: 'bubble' },
  inbox: { label: 'Inbox', icon: 'bell' },
  friends: { label: 'Friends', icon: 'friends' },
  packs: { label: 'Messages', icon: 'messages' },
};

export function TabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const unread = useAccount(({ inbox }) => inbox.filter((tap) => !tap.read).length);
  const requests = useAccount(({ friends }) => friends.filter((friend) => friend.state === 'incoming').length);
  const counts: Record<string, number> = { inbox: unread, friends: requests };

  const typing = useAndroidKeyboard();

  if (typing) return null;
  return (
    <View style={[styles.shell, { paddingBottom: insets.bottom }]}>
      <View style={styles.bar} accessibilityRole="tablist">
        {state.routes.map((route, index) => {
          const tab = tabs[route.name];
          if (!tab) return null;
          const active = index === state.index;
          const count = counts[route.name] ?? 0;
          const color = active ? brand.onShell : brand.onShellMuted;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={count > 0 ? `${tab.label}, ${count} new` : tab.label}
              accessibilityState={{ selected: active }}
              aria-selected={active}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!active && !event.defaultPrevented) navigateToTab(route.key);
              }}
              style={({ pressed }) => [
                styles.tab,
                { borderColor: active ? brand.onShell : 'transparent' },
                pressed && styles.pressed,
              ]}
            >
              <View>
                <Icon name={tab.icon} size={26} color={color} />
                {count > 0 ? (
                  <View style={styles.badge}>
                    <Text allowFontScaling={false} style={styles.badgeText}>
                      {count > 99 ? '99+' : count}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={[styles.label, { color }]}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Android lifts the bar on top of the keyboard, where it takes room from the form. iOS covers it. */
function useAndroidKeyboard(): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', () => setShown(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setShown(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return shown;
}

const styles = StyleSheet.create({
  shell: { backgroundColor: brand.shell },
  bar: { flexDirection: 'row', width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  tab: {
    flex: 1,
    minHeight: 62,
    paddingTop: 9,
    paddingBottom: 6,
    gap: 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 3,
  },
  pressed: { backgroundColor: brand.shellDeep },
  label: { fontFamily: font.medium, fontSize: 12, lineHeight: 16 },
  badge: {
    position: 'absolute',
    top: -5,
    left: 15,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: brand.coral,
  },
  badgeText: { fontFamily: font.medium, fontSize: 12, lineHeight: 16, color: brand.onCoral },
});
