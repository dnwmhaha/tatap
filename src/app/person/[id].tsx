import { randomUUID } from 'expo-crypto';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { parseEmail, parsePhone } from '@/core/address';
import { ink, nextColor, personColorNames, personColors } from '@/core/colors';
import { removePerson, savePerson } from '@/core/data';
import { mergePerson } from '@/core/merge';
import { MAX_NAME_LENGTH, type Person, type Route } from '@/core/model';
import { useAccount } from '@/state/account';
import { updateData, useData } from '@/state/data';
import { dispatchPad } from '@/state/pad';
import { Avatar } from '@/ui/avatar';
import { confirm } from '@/ui/confirm';
import { Icon } from '@/ui/icon';
import { Button, Choice, Field, Page, Section, Txt, Wrap } from '@/ui/kit';
import { brand, font, useTheme } from '@/ui/theme';

const typedChannels = [
  { channel: 'sms', label: 'SMS' },
  { channel: 'whatsapp', label: 'WhatsApp' },
  { channel: 'email', label: 'Email' },
] as const;
type TypedChannel = (typeof typedChannels)[number]['channel'];

export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useData();
  const person = data.people.find((candidate) => candidate.id === id);

  if (!person && id !== 'new') {
    return (
      <Page>
        <Txt>This person is no longer on your pad.</Txt>
        <Button label="Back to people" onPress={() => router.dismissTo('/')} />
      </Page>
    );
  }
  return <PersonForm key={id} person={person} />;
}

function parseRoute(channel: TypedChannel, address: string): Route | string {
  if (channel === 'email') {
    const email = parseEmail(address);
    return email ? { channel, email } : 'Enter an email address like name@example.com.';
  }
  const phone = parsePhone(address);
  return phone ? { channel, phone } : 'Enter the number with its country code, like +1 555 010 0199.';
}

function addressOf(route: Route): string {
  switch (route.channel) {
    case 'tatap':
      return '';
    case 'email':
      return route.email;
    default:
      return route.phone;
  }
}

function PersonForm({ person }: { person: Person | undefined }) {
  const theme = useTheme();
  const { people, packs } = useData();
  const friendRoute = person?.route.channel === 'tatap' ? person.route : null;

  const [opened] = useState(person);
  const signedIn = useAccount((state) => state.phase === 'signed-in');

  const [name, setName] = useState(person?.name ?? '');
  const [color, setColor] = useState(person?.color ?? nextColor(people.map((other) => other.color)));
  const [channel, setChannel] = useState<TypedChannel>(
    person && person.route.channel !== 'tatap' ? person.route.channel : 'sms',
  );
  const [address, setAddress] = useState(person ? addressOf(person.route) : '');
  const [packIds, setPackIds] = useState(person?.packIds ?? packs.slice(0, 1).map((pack) => pack.id));
  const [nameError, setNameError] = useState<string | null>(null);
  const [addressError, setAddressError] = useState<string | null>(null);

  // Editing a field clears the last complaint about it.
  function editName(value: string) {
    setNameError(null);
    setName(value);
  }
  function editAddress(value: string) {
    setAddressError(null);
    setAddress(value);
  }

  function save() {
    const route = friendRoute ?? parseRoute(channel, address);
    setNameError(name.trim() ? null : 'Enter a name.');
    setAddressError(typeof route === 'string' ? route : null);
    if (!name.trim() || typeof route === 'string') return;
    const edited: Person = { id: opened?.id ?? randomUUID(), name: name.trim(), color, route, packIds };
    updateData((data) => {
      const current = data.people.find((other) => other.id === edited.id);
      return savePerson(data, opened && current ? mergePerson(opened, edited, current) : edited);
    });
    router.back();
  }

  function remove({ id, name: savedName }: Person) {
    const detail = signedIn
      ? 'This removes them from your pad on all your devices.'
      : 'This removes them from your pad.';
    confirm(`Remove ${savedName}?`, detail, 'Remove', () => {
      dispatchPad({ type: 'back' });
      updateData((data) => removePerson(data, id));
      router.dismissTo('/');
    });
  }

  return (
    <Page>
      <Stack.Screen
        options={{
          title: person ? `Edit ${person.name}` : 'Add person',
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              onPress={save}
              style={({ pressed }) => [styles.save, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Text style={styles.saveText}>Save</Text>
            </Pressable>
          ),
        }}
      />
      <View style={styles.avatar}>
        <Avatar name={name || '?'} color={color} size={104} />
      </View>
      <Section title="Who">
        <Field label="Name" value={name} onChangeText={editName} error={nameError} maxLength={MAX_NAME_LENGTH} autoCapitalize="words" />
        <View accessibilityRole="radiogroup" accessibilityLabel="Colour" style={styles.colors}>
          {personColorNames.map((option) => (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityLabel={option}
              accessibilityState={{ checked: option === color }}
              aria-checked={option === color}
              onPress={() => setColor(option)}
              style={[styles.color, { borderColor: option === color ? theme.text : 'transparent' }]}
            >
              <View style={[styles.swatch, { backgroundColor: personColors[option] }]}>
                {option === color ? <Icon name="check" color={ink} /> : null}
              </View>
            </Pressable>
          ))}
        </View>
      </Section>

      <Section title="How to reach them">
        {friendRoute ? (
          <Txt>In taTap, as @{friendRoute.handle}. The second tap sends straight away.</Txt>
        ) : (
          <>
            <Wrap>
              {typedChannels.map((option) => (
                <Choice
                  key={option.channel}
                  role="radio"
                  label={option.label}
                  selected={channel === option.channel}
                  onPress={() => {
                    // A phone number carries over between SMS and WhatsApp, but not to email.
                    if ((channel === 'email') !== (option.channel === 'email')) setAddress('');
                    setAddressError(null);
                    setChannel(option.channel);
                  }}
                />
              ))}
            </Wrap>
            {channel === 'email' ? (
              <Field
                key="email"
                label="Email address"
                value={address}
                onChangeText={editAddress}
                error={addressError}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
              />
            ) : (
              <Field
                key="phone"
                label="Phone number"
                hint="Start with + and the country code."
                value={address}
                onChangeText={editAddress}
                error={addressError}
                keyboardType="phone-pad"
                autoComplete="off"
              />
            )}
            <Txt variant="muted">
              The second tap opens that app with your message filled in. You press send there.
            </Txt>
            {person ? null : (
              <>
                <Txt variant="muted">If they use taTap too, the second tap can send straight away.</Txt>
                <Button label="Add a taTap friend instead" onPress={() => router.dismissTo('/friends')} />
              </>
            )}
          </>
        )}
      </Section>

      <Section title="Message packs">
        <Wrap>
          {packs.map((pack) => (
            <Choice
              key={pack.id}
              role="checkbox"
              label={pack.name}
              selected={packIds.includes(pack.id)}
              onPress={() =>
                setPackIds((ids) =>
                  ids.includes(pack.id) ? ids.filter((packId) => packId !== pack.id) : [...ids, pack.id],
                )
              }
            />
          ))}
        </Wrap>
        <Txt variant="muted">Packs appear in the order you choose them.</Txt>
      </Section>

      {person ? <Button kind="danger" label="Remove person" onPress={() => remove(person)} /> : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  // Two even rows of four.
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, maxWidth: 216 },
  color: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, padding: 4 },
  swatch: { flex: 1, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatar: { alignItems: 'center' },
  save: { minHeight: 48, minWidth: 64, paddingHorizontal: 16, justifyContent: 'center', alignItems: 'center' },
  saveText: { fontFamily: font.medium, fontSize: 17, color: brand.onShell },
});
