import { randomUUID } from 'expo-crypto';
import { router } from 'expo-router';
import { useState } from 'react';

import { curatedPacks } from '@/core/curated';
import { savePack } from '@/core/data';
import { MAX_NAME_LENGTH, type Pack } from '@/core/model';
import { updateData, useData } from '@/state/data';
import { Button, Card, Field, Page, Section, Txt } from '@/ui/kit';

export default function PacksScreen() {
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
        {packs.map((pack) => (
          <PackCard
            key={pack.id}
            pack={pack}
            action="Edit"
            onPress={() => router.push(`/pack/${pack.id}`)}
          />
        ))}
      </Section>

      <Section title="Make your own">
        <Field label="Pack name" value={name} onChangeText={setName} maxLength={MAX_NAME_LENGTH} />
        <Button kind="primary" label="Create pack" disabled={!name.trim()} onPress={create} />
      </Section>

      {available.length > 0 ? (
        <Section title="Starter packs">
          {available.map((pack) => (
            <PackCard
              key={pack.id}
              pack={pack}
              action="Add"
              onPress={() => updateData((data) => savePack(data, pack))}
            />
          ))}
        </Section>
      ) : null}
    </Page>
  );
}

function PackCard({ pack, action, onPress }: { pack: Pack; action: string; onPress: () => void }) {
  const preview = pack.messages.slice(0, 3).map((message) => message.text).join(' · ');
  return (
    <Card>
      <Txt variant="label">{pack.name}</Txt>
      <Txt variant="muted" numberOfLines={2}>
        {preview || 'No messages yet'}
      </Txt>
      <Button label={action} accessibilityLabel={`${action} ${pack.name}`} onPress={onPress} />
    </Card>
  );
}
