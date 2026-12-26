import { randomUUID } from 'expo-crypto';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { moveMessage, removeMessage, removePack, saveMessage, savePack } from '@/core/data';
import { MAX_MESSAGE_LENGTH, MAX_NAME_LENGTH, messageLine, type Message, type Pack } from '@/core/model';
import { updateData, useData } from '@/state/data';
import { confirm } from '@/ui/confirm';
import { Button, Card, Field, Page, Section, Txt, Wrap } from '@/ui/kit';

export default function PackScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { packs } = useData();
  const pack = packs.find((candidate) => candidate.id === id);

  if (!pack) {
    return (
      <Page>
        <Txt>This pack has been deleted.</Txt>
        <Button label="Back to messages" onPress={() => router.dismissTo('/packs')} />
      </Page>
    );
  }
  return <PackEditor key={pack.id} pack={pack} />;
}

function PackEditor({ pack }: { pack: Pack }) {
  const [name, setName] = useState(pack.name);
  const [editing, setEditing] = useState<string | null>(null);

  // Applies to the stored pack, not the rendered one, so quick taps never undo each other.
  const change = (edit: (current: Pack) => Pack) =>
    updateData((data) => {
      const current = data.packs.find(({ id }) => id === pack.id);
      return current ? savePack(data, edit(current)) : data;
    });

  function remove() {
    confirm(`Delete ${pack.name}?`, 'Its messages disappear for everyone who uses this pack.', 'Delete', () => {
      router.back();
      updateData((data) => removePack(data, pack.id));
    });
  }

  return (
    <Page>
      <Stack.Screen options={{ title: pack.name }} />
      <Section title="Messages">
        {pack.messages.length === 0 ? <Txt>No messages yet. Add the first one below.</Txt> : null}
        {pack.messages.map((message, index) => (
          <Card key={message.id}>
            {editing === message.id ? (
              <MessageForm
                message={message}
                action="Save"
                onSave={(saved) => {
                  change((current) => saveMessage(current, saved));
                  setEditing(null);
                }}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <>
                <Txt>{messageLine(message)}</Txt>
                <Wrap>
                  <Button label="Edit" accessibilityLabel={`Edit ${message.text}`} onPress={() => setEditing(message.id)} />
                  <Button
                    label="Up"
                    accessibilityLabel={`Move ${message.text} up`}
                    disabled={index === 0}
                    onPress={() => change((current) => moveMessage(current, message.id, -1))}
                  />
                  <Button
                    label="Down"
                    accessibilityLabel={`Move ${message.text} down`}
                    disabled={index === pack.messages.length - 1}
                    onPress={() => change((current) => moveMessage(current, message.id, 1))}
                  />
                  <Button
                    kind="danger"
                    label="Delete"
                    accessibilityLabel={`Delete ${message.text}`}
                    onPress={() =>
                      confirm('Delete this message?', message.text, 'Delete', () =>
                        change((current) => removeMessage(current, message.id)),
                      )
                    }
                  />
                </Wrap>
              </>
            )}
          </Card>
        ))}
      </Section>

      <Section title="Add a message">
        <MessageForm
          // A new key after each addition clears the form.
          key={pack.messages.length}
          action="Add message"
          onSave={(added) => change((current) => saveMessage(current, added))}
        />
      </Section>

      <Section title="Pack">
        <Field label="Pack name" value={name} onChangeText={setName} maxLength={MAX_NAME_LENGTH} />
        <Button
          label="Rename"
          disabled={!name.trim() || name.trim() === pack.name}
          onPress={() => change((current) => ({ ...current, name: name.trim() }))}
        />
        <Button kind="danger" label="Delete pack" onPress={remove} />
      </Section>
    </Page>
  );
}

interface MessageFormProps {
  message?: Message;
  action: string;
  onSave: (message: Message) => void;
  onCancel?: () => void;
}

function MessageForm({ message, action, onSave, onCancel }: MessageFormProps) {
  const [text, setText] = useState(message?.text ?? '');
  const [emoji, setEmoji] = useState(message?.emoji ?? '');

  return (
    <>
      <Field label="Message" value={text} onChangeText={setText} maxLength={MAX_MESSAGE_LENGTH} multiline />
      <Field label="Emoji (optional)" value={emoji} onChangeText={setEmoji} maxLength={16} />
      <Wrap>
        <Button
          kind="primary"
          label={action}
          disabled={!text.trim()}
          onPress={() => onSave({ id: message?.id ?? randomUUID(), text: text.trim(), emoji: emoji.trim() || null })}
        />
        {onCancel ? <Button label="Cancel" onPress={onCancel} /> : null}
      </Wrap>
    </>
  );
}
