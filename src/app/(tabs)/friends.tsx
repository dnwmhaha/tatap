import { randomUUID } from 'expo-crypto';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import * as api from '@/backend/api';
import { pushSupported } from '@/backend/push';
import type { Friend, Profile } from '@/backend/rows';
import { useSessionProblem } from '@/backend/session-storage';
import { parseEmail, parseHandle } from '@/core/address';
import { nextColor } from '@/core/colors';
import { savePerson } from '@/core/data';
import { MAX_NAME_LENGTH } from '@/core/model';
import { deleteAccount, refreshAccount, signOut, turnOnPush, useAccount } from '@/state/account';
import { updateData, useData } from '@/state/data';
import { chooseForOtherAccount, useSync } from '@/state/sync';
import { Avatar } from '@/ui/avatar';
import { confirm } from '@/ui/confirm';
import { Hero } from '@/ui/hero';
import { Button, Field, IconButton, Offline, Page, Problem, Row, Rows, Section, Txt, Wrap } from '@/ui/kit';
import { useTask } from '@/ui/use-task';

export default function FriendsScreen() {
  const { phase, profile, loaded, problem } = useAccount();
  // A choice the user has to make goes to the top.
  const mustChoose = useSync((state) => state.mustChoose);
  useFocusEffect(useCallback(() => void refreshAccount(), []));

  if (phase === 'unavailable') {
    return (
      <Hero title="In-app taps are not set up">
        <Txt>
          This build has no taTap server. You can still send by SMS, WhatsApp and email. The README explains how to
          connect one.
        </Txt>
        <Button label="Add a person" onPress={() => router.push('/person/new')} />
      </Hero>
    );
  }
  if (phase === 'signed-out') return <SignIn />;
  return (
    <Page>
      {phase === 'offline' ? (
        <Offline />
      ) : !loaded ? (
        <>
          {problem ? <Problem>{problem}</Problem> : <Txt variant="muted">Loading…</Txt>}
          {problem ? <Button label="Try again" onPress={() => void refreshAccount()} /> : null}
          {phase === 'signed-in' ? <SignOutButton /> : null}
        </>
      ) : (
        <>
          <Problem>{problem}</Problem>
          {mustChoose ? <SyncStatus /> : null}
          {profile ? <FriendList /> : null}
          <ProfileForm key={profile?.handle ?? 'new'} profile={profile} />
          {profile ? <Notifications /> : null}
          {mustChoose ? null : <SyncStatus />}
          <AccountActions />
        </>
      )}
    </Page>
  );
}

function SignIn() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { busy, error, run } = useTask();
  const validEmail = parseEmail(email);

  const sendCode = (to: string) =>
    run(async () => {
      await api.requestCode(to);
      setCode('');
      setSentTo(to);
    });

  if (!sentTo) {
    return (
      <Hero title="Tap friends, and sync your devices">
        <KeychainProblem />
        <Txt>
          Sign in to send straight to other taTap users, and to keep your people and messages the same on your phone and
          computer. Their names, numbers and email addresses are then stored on taTap’s server.
        </Txt>
        <Txt>We email you a code, so there is no password.</Txt>
        <Field
          label="Email address"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Problem>{error}</Problem>
        <Button
          kind="brand"
          label={busy ? 'Sending code…' : 'Email me a code'}
          disabled={busy || !validEmail}
          onPress={() => validEmail && void sendCode(validEmail)}
        />
      </Hero>
    );
  }
  return (
    <Hero title="Enter your code">
      <KeychainProblem />
      <Txt>We sent it to {sentTo}.</Txt>
      <Field
        label="Code"
        value={code}
        onChangeText={setCode}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
      />
      <Problem>{error}</Problem>
      <Button
        kind="brand"
        label={busy ? 'Checking…' : 'Sign in'}
        disabled={busy || !code.trim()}
        onPress={() => void run(() => api.verifyCode(sentTo, code.trim()))}
      />
      <Wrap>
        <Button label="Send a new code" disabled={busy} onPress={() => void sendCode(sentTo)} />
        <Button label="Use another email" disabled={busy} onPress={() => setSentTo(null)} />
      </Wrap>
    </Hero>
  );
}

function ProfileForm({ profile }: { profile: Profile | null }) {
  const [name, setName] = useState(profile?.displayName ?? '');
  const [handle, setHandle] = useState(profile?.handle ?? '');
  const { busy, error, run } = useTask();
  const validHandle = parseHandle(handle);
  const unchanged = profile?.displayName === name.trim() && profile.handle === validHandle;

  const save = (newHandle: string) =>
    run(async () => {
      await api.saveProfile({ handle: newHandle, displayName: name.trim() });
      await refreshAccount();
    });

  return (
    <Section title={profile ? 'You' : 'How friends find you'}>
      <Field label="Your name" value={name} onChangeText={setName} maxLength={MAX_NAME_LENGTH} autoComplete="name" />
      <Field
        label="Your handle"
        hint="3 to 20 letters, numbers or underscores."
        value={handle}
        onChangeText={setHandle}
        maxLength={21}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
      />
      <Problem>{error}</Problem>
      <Button
        kind={profile ? 'plain' : 'primary'}
        label={busy ? 'Saving…' : 'Save'}
        disabled={busy || !name.trim() || !validHandle || unchanged}
        onPress={() => validHandle && void save(validHandle)}
      />
    </Section>
  );
}

function addToPad(friend: Friend): void {
  updateData((data) =>
    data.people.some(({ route }) => route.channel === 'tatap' && route.userId === friend.userId)
      ? data
      : savePerson(data, {
          id: randomUUID(),
          name: friend.displayName,
          color: nextColor(data.people.map((person) => person.color)),
          route: { channel: 'tatap', userId: friend.userId, handle: friend.handle },
          packIds: data.packs.slice(0, 1).map((pack) => pack.id),
        }),
  );
}

function FriendList() {
  const { friends } = useAccount();
  const [handle, setHandle] = useState('');
  const [outcome, setOutcome] = useState<string | null>(null);
  const { busy, error, run } = useTask();
  const validHandle = parseHandle(handle);

  const request = (to: string) =>
    run(async () => {
      setOutcome(null);
      const status = await api.requestConnection(to);
      setHandle('');
      setOutcome(
        status === 'accepted'
          ? `You and @${to} are connected.`
          : `Request sent to @${to}. You can tap them once they accept.`,
      );
      await refreshAccount();
    });

  return (
    <>
      <Section title="Add a friend">
        <Field
          label="Their handle"
          value={handle}
          onChangeText={setHandle}
          maxLength={21}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
        />
        <Problem>{error}</Problem>
        {outcome ? <Txt accessibilityLiveRegion="polite">{outcome}</Txt> : null}
        <Button
          kind="primary"
          label={busy ? 'Sending request…' : 'Send request'}
          disabled={busy || !validHandle}
          onPress={() => validHandle && void request(validHandle)}
        />
      </Section>
      {friends.length > 0 ? (
        <Section title="Friends and requests">
          <Rows>
            {friends.map((friend) => (
              <FriendRow key={friend.userId} friend={friend} />
            ))}
          </Rows>
        </Section>
      ) : null}
    </>
  );
}

const stateText: Record<Friend['state'], string> = {
  friend: 'Connected',
  incoming: 'Wants to connect',
  outgoing: 'Waiting for them to accept',
  blocked: 'Blocked',
};
const removeText: Record<Friend['state'], string> = {
  friend: 'Disconnect',
  incoming: 'Decline',
  outgoing: 'Cancel request',
  blocked: 'Unblock',
};

function FriendRow({ friend }: { friend: Friend }) {
  const { people } = useData();
  const { busy, error, run } = useTask();
  const [more, setMore] = useState(false);
  const { state, userId, displayName: name } = friend;
  const person = people.find(({ route }) => route.channel === 'tatap' && route.userId === userId);

  const act = (action: () => Promise<unknown>) =>
    void run(async () => {
      await action();
      await refreshAccount();
    });

  function remove() {
    const removal = () => act(() => (state === 'blocked' ? api.unblockUser(userId) : api.removeConnection(userId)));
    if (state !== 'friend') return removal();
    confirm(`Disconnect from ${name}?`, 'Neither of you can tap the other until you reconnect.', 'Disconnect', removal);
  }

  const main =
    state === 'incoming' ? (
      <Button
        kind="primary"
        label="Accept"
        accessibilityLabel={`Accept ${name}`}
        disabled={busy}
        onPress={() =>
          act(async () => {
            await api.acceptConnection(userId);
            addToPad(friend);
          })
        }
      />
    ) : state === 'friend' && !person ? (
      <Button label="Add to pad" accessibilityLabel={`Add ${name} to your pad`} onPress={() => addToPad(friend)} />
    ) : null;

  return (
    <View>
      <Row style={more && styles.openRow}>
        <Avatar name={name} color={person?.color ?? null} size={44} />
        <View style={styles.words}>
          <Txt numberOfLines={2}>{name}</Txt>
          <Txt variant="muted">
            @{friend.handle}, {stateText[state].toLowerCase()}
          </Txt>
        </View>
        {main}
        <IconButton
          icon="more"
          label={`More for ${name}`}
          expanded={more}
          onPress={() => setMore((shown) => !shown)}
        />
      </Row>
      {more || error ? (
        <Row style={styles.actions}>
          <Problem>{error}</Problem>
          <Wrap>
            <Button
              label={removeText[state]}
              accessibilityLabel={`${removeText[state]} ${name}`}
              disabled={busy}
              onPress={remove}
            />
            {state === 'friend' || state === 'incoming' ? (
              <Button
                kind="danger"
                label="Block"
                accessibilityLabel={`Block ${name}`}
                disabled={busy}
                onPress={() =>
                  confirm(
                    `Block ${name}?`,
                    'They can no longer tap you or ask to connect. They are not told.',
                    'Block',
                    () => act(() => api.blockUser(userId)),
                  )
                }
              />
            ) : null}
          </Wrap>
        </Row>
      ) : null}
    </View>
  );
}

function Notifications() {
  const { pushOn } = useAccount();
  const { busy, error, run } = useTask();

  if (!pushSupported || pushOn) return null;
  return (
    <Section title="Notifications">
      <Txt>
        Get notified when a friend taps you. The message passes through Expo and{' '}
        {Platform.OS === 'ios' ? 'Apple' : 'Google'} to reach your phone.
      </Txt>
      <Problem>{error}</Problem>
      <Button
        label={busy ? 'Turning on…' : 'Turn on notifications'}
        disabled={busy}
        onPress={() =>
          void run(() => turnOnPush({ ask: true }))
        }
      />
    </Section>
  );
}

function KeychainProblem() {
  const problem = useSessionProblem();
  if (!problem) return null;
  return (
    <>
      <Problem>{problem}</Problem>
      <Button label="Try the keychain again" onPress={() => window.location.reload()} />
    </>
  );
}

function SyncStatus() {
  const { problem, mustChoose } = useSync();
  const sessionProblem = useSessionProblem();
  return (
    <Section title="Sync">
      <Txt>Your people and message packs stay the same on every phone and computer you sign in to.</Txt>
      <Problem>{problem}</Problem>
      <Problem>{sessionProblem}</Problem>
      {mustChoose ? (
        <>
          <Txt variant="label">This device has another account’s people</Txt>
          <Txt>Syncing is paused until you choose what happens to the people and packs on this device.</Txt>
          <Wrap>
            <Button label="Add them to this account" onPress={() => void chooseForOtherAccount('add')} />
            <Button
              kind="danger"
              label="Replace them"
              onPress={() =>
                confirm(
                  'Replace what is on this device?',
                  'The people and packs here now are removed from this device, and this account’s are shown instead.',
                  'Replace',
                  () => void chooseForOtherAccount('replace'),
                )
              }
            />
          </Wrap>
        </>
      ) : null}
    </Section>
  );
}

function SignOutButton() {
  const { busy, error, run } = useTask();
  return (
    <>
      <Problem>{error}</Problem>
      <Button label={busy ? 'Signing out…' : 'Sign out'} disabled={busy} onPress={() => void run(signOut)} />
    </>
  );
}

function AccountActions() {
  const { busy, error, run } = useTask();
  return (
    <Section title="Account">
      <SignOutButton />
      <Problem>{error}</Problem>
      <Button
        kind="danger"
        label={busy ? 'Deleting…' : 'Delete account'}
        disabled={busy}
        onPress={() =>
          confirm(
            'Delete your account?',
            'This erases your profile, friends, synced copy, and every tap you sent or received. The people and messages on this device stay.',
            'Delete account',
            () => void run(deleteAccount),
          )
        }
      />
    </Section>
  );
}

const styles = StyleSheet.create({
  words: { flex: 1 },
  openRow: { borderBottomWidth: 0 },
  actions: { flexDirection: 'column', alignItems: 'flex-start', paddingLeft: 56, paddingBottom: 16 },
});
