import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ink, personColors } from '@/core/colors';
import { packsFor } from '@/core/data';
import { channelLabels, type Person } from '@/core/model';
import type { Failure, Notice } from '@/core/pad';
import { useAccount } from '@/state/account';
import { useData, useDataProblem } from '@/state/data';
import { dispatchPad, togglePerson, usePad } from '@/state/pad';
import { Avatar } from '@/ui/avatar';
import { failedFeel, sentFeel, tapFeel } from '@/ui/feedback';
import { Hero } from '@/ui/hero';
import { Icon } from '@/ui/icon';
import { Button, IconButton, MAX_WIDTH, Problem, Txt } from '@/ui/kit';
import { failureText, MessageStrip } from '@/ui/message-strip';
import { brand, font, useTheme } from '@/ui/theme';

const NOTICE_MS = 5000;
/** How long the tapped tile shows its check before the messages fold away. */
const CHECK_MS = 1000;

export default function PadScreen() {
  const { people } = useData();
  return people.length === 0 ? <Welcome /> : <People />;
}

function Welcome() {
  const signedOut = useAccount((state) => state.phase === 'signed-out');
  const problem = useDataProblem();
  return (
    <Hero title="Two taps and done!">
      <Problem>{problem}</Problem>
      <Txt style={styles.center}>Tap who it’s for. Tap what to say. The second tap sends it.</Txt>
      <Button kind="brand" label="Add your first person" onPress={() => router.push('/person/new')} />
      {signedOut ? <Button label="Sign in" onPress={() => router.navigate('/friends')} /> : null}
    </Hero>
  );
}

/** First tap: who is it for? Their messages open under their row for the second. */
function People() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const pad = usePad();
  const data = useData();
  const problem = useDataProblem();
  const inbox = useAccount((state) => state.inbox);

  const openId = pad.step === 'who' ? null : pad.step === 'what' ? pad.personId : pad.attempt.personId;
  const failure = pad.step === 'what' ? pad.failure : null;
  const notice = pad.step === 'who' ? pad.notice : null;
  const checked = useCheck(notice);
  const announcement = useOutcome(notice, failure, data.people);
  usePadBack(pad.step === 'what');

  const scroll = useRef<ScrollViewInstance>(null);
  const seen = useRef({ top: 0, height: 0 });

  /** Brings the open row and as many of its messages as fit into view. */
  function reveal({ nativeEvent: { layout } }: LayoutChangeEvent) {
    const { top, height } = seen.current;
    if (height === 0 || layout.height === 0) return;
    const past = layout.y + layout.height - (top + height);
    const target = layout.y < top ? layout.y : past > 0 ? Math.min(layout.y, top + past) : top;
    if (Math.abs(target - top) < 1) return;
    scroll.current?.scrollTo({ y: target, animated: true });
    // The messages are moving, so the next tap may not be where the finger was aimed.
    dispatchPad({ type: 'messages-changed', now: performance.now() });
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <ScrollView
        ref={scroll}
        scrollEventThrottle={32}
        onScroll={({ nativeEvent }) => {
          seen.current.top = nativeEvent.contentOffset.y;
        }}
        onLayout={({ nativeEvent }) => {
          seen.current.height = nativeEvent.layout.height;
        }}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}
      >
        {problem ? (
          <View style={styles.problem}>
            <Problem>{problem}</Problem>
          </View>
        ) : null}
        {data.people.map((person) => {
          const isOpen = person.id === openId;
          const done = checked?.personId === person.id ? checked : null;
          const showing = isOpen || done !== null;
          const { route } = person;
          const tap =
            route.channel === 'tatap' ? inbox.find(({ read, senderId }) => !read && senderId === route.userId) : undefined;
          return (
            <View
              key={person.id}
              onLayout={(event) => {
                if (isOpen) reveal(event);
              }}
            >
              <PersonRow
                person={person}
                open={showing}
                status={
                  notice?.personId === person.id ? notice.status : isOpen && pad.step === 'sending' ? 'sending' : null
                }
                unread={tap?.body ?? null}
              />
              {showing ? (
                <MessageStrip
                  person={person}
                  packs={packsFor(data, person).filter((pack) => pack.messages.length > 0)}
                  sendingId={isOpen && pad.step === 'sending' ? pad.messageId : null}
                  done={done}
                  failure={isOpen ? failure : null}
                />
              ) : null}
            </View>
          );
        })}
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/person/new')}
          style={({ pressed }) => [styles.add, pressed && { backgroundColor: theme.pressed }]}
        >
          <View style={[styles.addMark, { borderColor: theme.outline }]}>
            <Icon name="add" size={28} color={theme.accentText} />
          </View>
          <Text style={[styles.name, { color: theme.text }]}>Add person</Text>
        </Pressable>
      </ScrollView>
      {/* Always mounted, because a live region that appears along with its text is often not read out. */}
      <Text accessibilityLiveRegion="polite" style={styles.announcement}>
        {announcement}
      </Text>
    </View>
  );
}

interface PersonRowProps {
  person: Person;
  open: boolean;
  status: 'sending' | Notice['status'] | null;
  /** The latest message from them that has not been read. */
  unread: string | null;
}

function PersonRow({ person, open, status, unread }: PersonRowProps) {
  const theme = useTheme();
  const channel = channelLabels[person.route.channel];
  const direct = person.route.channel === 'tatap';
  // The open row takes the person's colour, so a wrong pick is obvious before the second tap.
  const text = open ? ink : theme.text;
  const detail =
    status === 'sending'
      ? 'Sending…'
      : status === 'sent'
        ? 'Sent'
        : status === 'handed-off'
          ? `Opened ${channel}. Finish sending there.`
          : open
            ? direct
              ? 'Tap a message to send it'
              : `Tap a message to open it in ${channel}`
            : unread
              ? `“${unread}”`
              : channel;

  return (
    <View
      style={[
        styles.row,
        { borderColor: theme.line },
        open && { backgroundColor: personColors[person.color], borderColor: personColors[person.color] },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${person.name}, ${channel}${unread ? `, new message: ${unread}` : ''}`}
        accessibilityHint={open ? 'Hides the messages' : 'Shows the messages you can send'}
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        onPress={() => {
          tapFeel();
          togglePerson(person.id);
        }}
        onLongPress={() => router.push(`/person/${person.id}`)}
        style={({ pressed }) => [styles.person, pressed && !open && { backgroundColor: theme.pressed }]}
      >
        <Avatar name={person.name} color={person.color} inverted={open} />
        <View style={styles.words}>
          <Text numberOfLines={2} style={[styles.name, { color: text }]}>
            {person.name}
          </Text>
          <Txt
            variant="muted"
            numberOfLines={2}
            style={[open && { color: ink }, unread !== null && !open && { color: theme.text }]}
          >
            {detail}
          </Txt>
        </View>
        {status === 'sent' && !open ? (
          <View style={[styles.mark, { backgroundColor: brand.sent }]}>
            <Icon name="check" color={brand.onSent} />
          </View>
        ) : unread && !open ? (
          <View style={[styles.mark, { backgroundColor: brand.coral }]}>
            <Icon name="quote" color={brand.onCoral} />
          </View>
        ) : null}
      </Pressable>
      {open ? (
        <View style={styles.edit}>
          <IconButton
            icon="edit"
            label={`Edit ${person.name}`}
            color={ink}
            onPress={() => router.push(`/person/${person.id}`)}
          />
        </View>
      ) : null}
    </View>
  );
}

/** The notice, for as long as the tapped tile should still show its check. */
function useCheck(notice: Notice | null): Notice | null {
  const [over, setOver] = useState<Notice | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setOver(notice), CHECK_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  return over === notice ? null : notice;
}

/** Feels and announces how a send ended, and clears the notice later. Returns the words for screen readers. */
function useOutcome(notice: Notice | null, failure: Failure | null, people: Person[]): string {
  const person = people.find(({ id }) => id === notice?.personId);
  const text = failure
    ? failureText(failure)
    : !person
      ? ''
      : notice?.status === 'sent'
        ? `Sent to ${person.name}`
        : `Opened ${channelLabels[person.route.channel]} for ${person.name}. Finish sending there.`;

  useEffect(() => {
    if (failure) failedFeel();
  }, [failure]);
  useEffect(() => {
    if (!notice) return;
    sentFeel();
    const timer = setTimeout(() => dispatchPad({ type: 'clear-notice' }), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    // Live regions do not exist on iOS.
    if (text && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text);
  }, [text, notice, failure]);

  // A failure is already shown as an alert, which reads itself out.
  return failure ? '' : text;
}

/** Lets Android's back button and Escape close the open person. */
function usePadBack(active: boolean): void {
  useFocusEffect(
    useCallback(() => {
      if (!active) return;
      const back = () => dispatchPad({ type: 'back' });
      if (Platform.OS === 'web') {
        const onKey = (event: KeyboardEvent) => {
          if (event.key === 'Escape') back();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        back();
        return true;
      });
      return () => subscription.remove();
    }, [active]),
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  list: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  problem: { padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  person: {
    flex: 1,
    minHeight: 78,
    paddingVertical: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  words: { flex: 1 },
  name: { fontFamily: font.light, fontSize: 22, lineHeight: 28 },
  mark: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  edit: { paddingRight: 8 },
  add: { minHeight: 78, paddingVertical: 10, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 16 },
  addMark: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  announcement: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
});
