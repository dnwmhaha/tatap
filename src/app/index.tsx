import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect } from 'react';
import { AccessibilityInfo, BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ink, personColors } from '@/core/colors';
import { packsFor } from '@/core/data';
import { channelLabels, type Person } from '@/core/model';
import type { Failure, Notice, Pad } from '@/core/pad';
import { useAccount } from '@/state/account';
import { useData, useDataProblem } from '@/state/data';
import { dispatchPad, pickMessage, pickPerson, usePad } from '@/state/pad';
import { failedFeel, sentFeel, tapFeel } from '@/ui/feedback';
import { Key } from '@/ui/key';
import { KeyGrid, Problem, Txt } from '@/ui/kit';
import { font, useTheme } from '@/ui/theme';

const NOTICE_MS = 5000;

export default function PadScreen() {
  const pad = usePad();
  const { people } = useData();
  const personId = pad.step === 'who' ? null : pad.step === 'what' ? pad.personId : pad.attempt.personId;
  const person = people.find(({ id }) => id === personId);

  return pad.step !== 'who' && person ? <What pad={pad} person={person} /> : <Who pad={pad} />;
}

/** First tap: who is it for? */
function Who({ pad }: { pad: Pad }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { people } = useData();
  const problem = useDataProblem();
  const unread = useAccount((state) => state.inbox.filter((tap) => !tap.read).length);
  const requests = useAccount((state) => state.friends.filter((friend) => friend.state === 'incoming').length);
  const notice = pad.step === 'who' ? pad.notice : null;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}>
        <Txt style={styles.wordmark} accessibilityRole="header" accessibilityLabel="taTap">
          ta<Text style={styles.secondTap}>T</Text>ap
        </Txt>
        <Problem>{problem}</Problem>
        {people.length === 0 ? (
          <Txt style={styles.intro}>
            Add the people you message most. Then it’s two taps: who, and what. The second one sends.
          </Txt>
        ) : null}
        <KeyGrid>
          {[
            ...people.map((person) => (
              <Key
                key={person.id}
                title={person.name}
                detail={channelLabels[person.route.channel]}
                color={personColors[person.color]}
                textColor={ink}
                onPress={() => {
                  tapFeel();
                  pickPerson(person.id);
                }}
                onLongPress={() => router.push(`/person/${person.id}`)}
                accessibilityLabel={`${person.name}, ${channelLabels[person.route.channel]}`}
                accessibilityHint="Shows the messages you can send"
              />
            )),
            <Key
              key="add"
              title="Add person"
              color={theme.surface}
              textColor={theme.text}
              onPress={() => router.push('/person/new')}
              accessibilityLabel="Add person"
            />,
          ]}
        </KeyGrid>
      </ScrollView>
      {notice ? <NoticeBar notice={notice} /> : null}
      <View style={[styles.bar, { borderColor: theme.line, paddingBottom: insets.bottom + 6 }]}>
        <BarLink label="Inbox" count={unread} onPress={() => router.push('/inbox')} />
        <BarLink label="Messages" onPress={() => router.push('/packs')} />
        <BarLink label="Friends" count={requests} onPress={() => router.push('/friends')} />
      </View>
    </View>
  );
}

/** Second tap: what do you want to say? The screen takes the person's colour, so a wrong pick is obvious. */
function What({ pad, person }: { pad: Exclude<Pad, { step: 'who' }>; person: Person }) {
  const insets = useSafeAreaInsets();
  const data = useData();
  const packs = packsFor(data, person).filter((pack) => pack.messages.length > 0);
  const visible = JSON.stringify(packs);
  useEffect(() => dispatchPad({ type: 'messages-changed', now: performance.now() }), [visible]);

  const sendingId = pad.step === 'sending' ? pad.messageId : null;
  const failure = pad.step === 'what' ? pad.failure : null;

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        dispatchPad({ type: 'back' });
        return true;
      });
      return () => subscription.remove();
    }, []),
  );

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'web') return;
      const onKey = (event: KeyboardEvent) => {
        if (event.key === 'Escape') dispatchPad({ type: 'back' });
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, []),
  );

  useEffect(() => {
    if (!failure) return;
    failedFeel();
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(failureText(failure));
  }, [failure]);

  return (
    <View style={{ flex: 1, backgroundColor: personColors[person.color] }}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.topRow}>
          <InkLink label="Back" onPress={() => dispatchPad({ type: 'back' })} />
          <InkLink
            label="Edit"
            accessibilityLabel={`Edit ${person.name}`}
            onPress={() => router.push(`/person/${person.id}`)}
          />
        </View>
        <Text style={styles.toName} accessibilityRole="header">
          To {person.name}
        </Text>
        {failure ? (
          <View style={styles.failure} accessibilityRole="alert" accessibilityLiveRegion="assertive">
            <Text style={styles.failureText}>{failureText(failure)}</Text>
          </View>
        ) : null}
        {packs.length === 0 ? (
          <Text style={styles.empty}>No messages here yet. Tap Edit to choose packs for {person.name}.</Text>
        ) : null}
        {packs.map((pack) => (
          <View key={pack.id} style={styles.pack}>
            <Text style={styles.packName} accessibilityRole="header">
              {pack.name}
            </Text>
            <KeyGrid>
              {pack.messages.map((message) => (
                <Key
                  key={message.id}
                  title={message.text}
                  emoji={message.emoji}
                  detail={sendingId === message.id ? 'Sending…' : undefined}
                  color={ink}
                  textColor="#FFFFFF"
                  dimmed={sendingId !== null && sendingId !== message.id}
                  disabled={sendingId !== null}
                  onPress={() => {
                    tapFeel();
                    void pickMessage(person, message);
                  }}
                  accessibilityLabel={message.text}
                  accessibilityHint={`Sends this to ${person.name} by ${channelLabels[person.route.channel]}`}
                />
              ))}
            </KeyGrid>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function failureText({ reason, unconfirmed }: Failure): string {
  return unconfirmed
    ? `This may not have been sent. ${reason} Tap it again to make sure. It won’t arrive twice.`
    : `Not sent. ${reason}`;
}

function NoticeBar({ notice }: { notice: Notice }) {
  const { people } = useData();
  const person = people.find(({ id }) => id === notice.personId);
  const text = !person
    ? null
    : notice.status === 'sent'
      ? `Sent to ${person.name}`
      : `Opened ${channelLabels[person.route.channel]} for ${person.name}. Finish sending there.`;

  useEffect(() => {
    if (text) {
      sentFeel();
      if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text);
    }
    const timer = setTimeout(() => dispatchPad({ type: 'clear-notice' }), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice, text]);

  if (!person) return null;
  return (
    <View style={[styles.notice, { backgroundColor: personColors[person.color] }]} accessibilityLiveRegion="polite">
      <Text style={styles.noticeText}>{text}</Text>
    </View>
  );
}

function BarLink({ label, count = 0, onPress }: { label: string; count?: number; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `${label}, ${count} new` : label}
      onPress={onPress}
      style={styles.barLink}
    >
      <Text style={[styles.barText, { color: theme.text }]}>{label}</Text>
      {count > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function InkLink({ label, accessibilityLabel, onPress }: { label: string; accessibilityLabel?: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={8}
      onPress={onPress}
      style={styles.inkLink}
    >
      <Text style={styles.inkLinkText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingBottom: 24, gap: 18, width: '100%', maxWidth: 960, alignSelf: 'center' },
  wordmark: { fontFamily: font.medium, fontSize: 34, lineHeight: 42 },
  secondTap: { fontFamily: font.bold, color: '#141A22', backgroundColor: '#FFC23C' },
  intro: { fontSize: 18, lineHeight: 26, maxWidth: 480 },
  bar: { flexDirection: 'row', borderTopWidth: 1, paddingTop: 6 },
  barLink: { flex: 1, minHeight: 48, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  barText: { fontFamily: font.medium, fontSize: 16 },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: '#FFC23C', alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: font.bold, fontSize: 13, color: ink },
  notice: { marginHorizontal: 16, marginBottom: 12, borderRadius: 14, padding: 14 },
  noticeText: { fontFamily: font.bold, fontSize: 17, lineHeight: 23, color: ink },
  topRow: { flexDirection: 'row', justifyContent: 'space-between' },
  inkLink: { minHeight: 44, justifyContent: 'center' },
  inkLinkText: { fontFamily: font.medium, fontSize: 17, color: ink, textDecorationLine: 'underline' },
  toName: { fontFamily: font.bold, fontSize: 38, lineHeight: 44, color: ink },
  failure: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14 },
  failureText: { fontFamily: font.medium, fontSize: 16, lineHeight: 22, color: '#8C1D18' },
  empty: { fontSize: 17, lineHeight: 24, color: ink },
  pack: { gap: 10 },
  packName: { fontFamily: font.medium, fontSize: 17, color: ink },
});
