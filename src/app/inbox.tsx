import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect } from 'react';

import type { ReceivedTap } from '@/backend/rows';
import { markInboxRead, refreshAccount, useAccount } from '@/state/account';
import { useData } from '@/state/data';
import { pickPerson, usePad } from '@/state/pad';
import { useInFront } from '@/ui/use-in-front';
import { Button, Card, Offline, Page, Problem, Txt } from '@/ui/kit';

export default function InboxScreen() {
  const { phase, inbox, loaded, problem } = useAccount();
  const inFront = useInFront();

  useFocusEffect(useCallback(() => void refreshAccount(), []));

  useEffect(() => {
    if (!inFront) return;
    // If this fails the taps stay marked as new, and the next visit tries again.
    markInboxRead().catch(() => undefined);
  }, [inbox, inFront]);

  if (phase === 'offline') {
    return (
      <Page>
        <Offline />
      </Page>
    );
  }
  if (phase === 'unavailable' || phase === 'signed-out') {
    return (
      <Page>
        <Txt variant="title">Taps from friends land here</Txt>
        <Txt>You need a taTap account to receive them. Sending by SMS, WhatsApp or email works without one.</Txt>
        <Button kind="primary" label="Go to Friends" onPress={() => router.replace('/friends')} />
      </Page>
    );
  }
  return (
    <Page>
      <Problem>{problem}</Problem>
      {!loaded && !problem ? <Txt variant="muted">Loading…</Txt> : null}
      {loaded && inbox.length === 0 ? <Txt>Nothing yet. When a friend taps you, it shows up here.</Txt> : null}
      {inbox.map((tap) => (
        <TapCard key={tap.id} tap={tap} />
      ))}
    </Page>
  );
}

function TapCard({ tap }: { tap: ReceivedTap }) {
  const { people } = useData();
  const sending = usePad((pad) => pad.step === 'sending');
  const person = people.find(({ route }) => route.channel === 'tatap' && route.userId === tap.senderId);

  return (
    <Card>
      <Txt variant="label">{tap.emoji ? `${tap.emoji} ${tap.body}` : tap.body}</Txt>
      <Txt variant="muted">
        {tap.senderName},{' '}
        {new Date(tap.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
      </Txt>
      {person ? (
        <Button
          label="Reply"
          // The pad finishes one send before it starts another.
          disabled={sending}
          accessibilityLabel={`Reply to ${tap.senderName}`}
          onPress={() => {
            pickPerson(person.id);
            router.dismissTo('/');
          }}
        />
      ) : null}
    </Card>
  );
}
