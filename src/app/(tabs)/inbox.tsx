import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { ReceivedTap } from '@/backend/rows';
import { markInboxRead, refreshAccount, useAccount } from '@/state/account';
import { useData } from '@/state/data';
import { pickPerson, usePad } from '@/state/pad';
import { Avatar } from '@/ui/avatar';
import { Hero } from '@/ui/hero';
import { Button, Offline, Page, Problem, Txt } from '@/ui/kit';
import { font, useTheme } from '@/ui/theme';
import { useInFront } from '@/ui/use-in-front';

export default function InboxScreen() {
  const { phase, inbox, loaded, problem } = useAccount();
  const inFront = useInFront();
  // Tabs stay mounted, so being rendered does not mean being seen.
  const focused = useIsFocused();

  useFocusEffect(useCallback(() => void refreshAccount(), []));

  useEffect(() => {
    if (!inFront || !focused) return;
    // If this fails the taps stay marked as new, and the next visit tries again.
    markInboxRead().catch(() => undefined);
  }, [inbox, inFront, focused]);

  if (phase === 'offline') {
    return (
      <Page>
        <Offline />
      </Page>
    );
  }
  if (phase === 'unavailable' || phase === 'signed-out') {
    return (
      <Hero title="Taps from friends land here">
        <Txt style={styles.center}>
          You need a taTap account to receive them. Sending by SMS, WhatsApp or email works without one.
        </Txt>
        <Button kind="brand" label="Go to Friends" onPress={() => router.navigate('/friends')} />
      </Hero>
    );
  }
  return (
    <Page style={styles.page}>
      <Problem>{problem}</Problem>
      {!loaded && !problem ? <Txt variant="muted">Loading…</Txt> : null}
      {loaded && inbox.length === 0 ? <Txt>Nothing yet. When a friend taps you, it shows up here.</Txt> : null}
      {inbox.map((tap) => (
        <TapBubble key={tap.id} tap={tap} />
      ))}
    </Page>
  );
}

function TapBubble({ tap }: { tap: ReceivedTap }) {
  const theme = useTheme();
  const { people } = useData();
  const sending = usePad((pad) => pad.step === 'sending');
  const person = people.find(({ route }) => route.channel === 'tatap' && route.userId === tap.senderId);

  return (
    <View style={styles.tap}>
      <Avatar name={tap.senderName} color={person?.color ?? null} size={48} />
      <View style={styles.words}>
        <Txt variant="muted" style={{ color: theme.text }}>
          {tap.senderName}
        </Txt>
        <View style={[styles.bubble, { backgroundColor: theme.surface, borderColor: theme.line }]}>
          <Text style={[styles.body, { color: theme.text }]}>{tap.emoji ? `${tap.emoji} ${tap.body}` : tap.body}</Text>
        </View>
        <Txt variant="muted">
          {new Date(tap.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
        </Txt>
      </View>
      {person ? (
        <Button
          label="Reply"
          // The pad finishes one send before it starts another.
          disabled={sending}
          accessibilityLabel={`Reply to ${tap.senderName}`}
          onPress={() => {
            pickPerson(person.id);
            router.navigate('/');
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  page: { gap: 24 },
  tap: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  words: { flex: 1, alignItems: 'flex-start', gap: 4 },
  // The square corner points at the sender.
  bubble: { borderRadius: 12, borderTopLeftRadius: 0, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, paddingVertical: 10 },
  body: { fontFamily: font.regular, fontSize: 18, lineHeight: 24 },
});
