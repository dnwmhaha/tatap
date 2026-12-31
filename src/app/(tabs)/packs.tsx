import { randomUUID } from 'expo-crypto';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { curatedPacks } from '@/core/curated';
import { savePack } from '@/core/data';
import { MAX_NAME_LENGTH, type Pack } from '@/core/model';
import { updateData, useData } from '@/state/data';
import { Icon } from '@/ui/icon';
import { Button, Field, Page, Row, Rows, Section, Txt } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

export default function PacksScreen() {
  const theme = useTheme();
  const { packs } = useData();
  const [name, setName] = useState('');
  const available = curatedPacks.filter((curated) => packs.every((pack) => pack.id !== curated.id));

  function create() {
    const pack: Pack = { id: randomUUID(), name: name.trim(), messages: [] };
    updateData((data) => savePack(data, pack));
    setName('');
    router.push(`/pack/${pack.id}`);
  }

  return (
    <Page>
      <Section title="Your packs">
        {packs.length === 0 ? <Txt>You have no packs. Add a starter pack or make your own.</Txt> : null}
        {packs.length > 0 ? (
          <Rows>
            {packs.map((pack) => (
              <Pressable
                key={pack.id}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${pack.name}`}
                onPress={() => router.push(`/pack/${pack.id}`)}
                style={({ pressed }) => pressed && { backgroundColor: theme.pressed }}
              >
                <Row>
                  <PackWords pack={pack} />
                  <Icon name="chevron" color={theme.muted} />
                </Row>
              </Pressable>
            ))}
          </Rows>
        ) : null}
      </Section>

      <Section title="Make your own">
        <Field label="Pack name" value={name} onChangeText={setName} maxLength={MAX_NAME_LENGTH} />
        <Button kind="primary" label="Create pack" disabled={!name.trim()} onPress={create} />
      </Section>

      {available.length > 0 ? (
        <Section title="Starter packs">
          <Rows>
            {available.map((pack) => (
              <Row key={pack.id}>
                <PackWords pack={pack} />
                <Button
                  label="Add"
                  accessibilityLabel={`Add ${pack.name}`}
                  onPress={() => updateData((data) => savePack(data, pack))}
                />
              </Row>
            ))}
          </Rows>
        </Section>
      ) : null}
    </Page>
  );
}

function PackWords({ pack }: { pack: Pack }) {
  const preview = pack.messages.slice(0, 3).map((message) => message.text).join(' · ');
  return (
    <View style={styles.words}>
      <Txt variant="label">{pack.name}</Txt>
      <Txt variant="muted" numberOfLines={2}>
        {preview || 'No messages yet'}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({ words: { flex: 1, gap: 2, paddingVertical: 4 } });
