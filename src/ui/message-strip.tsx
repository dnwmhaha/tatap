import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { channelLabels, type Message, type Pack, type Person } from '@/core/model';
import type { Failure, Notice } from '@/core/pad';
import { tileColumns, tileRows, WIDE_LENGTH } from '@/core/tiles';
import { dispatchPad, pickMessage } from '@/state/pad';

import { tapFeel } from './feedback';
import { Icon } from './icon';
import { Problem, Txt } from './kit';
import { brand, font, useTheme } from './theme';

interface MessageStripProps {
  person: Person;
  /** Only packs that have messages. */
  packs: Pack[];
  sendingId: string | null;
  /** Set for a moment after the second tap worked, to show it on the tile that was tapped. */
  done: Notice | null;
  failure: Failure | null;
}

/** The messages for one person, opened under their row. */
export function MessageStrip({ person, packs, sendingId, done, failure }: MessageStripProps) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const visible = JSON.stringify(packs);
  useEffect(() => dispatchPad({ type: 'messages-changed', now: performance.now() }), [visible, width]);

  const columns = tileColumns(width);
  const chosenId = sendingId ?? done?.messageId ?? null;
  const lastPack = packs[packs.length - 1];

  return (
    <Animated.View
      entering={FadeIn.duration(140)}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ backgroundColor: theme.surface }}
    >
      {failure ? (
        <View style={styles.note}>
          <Problem>{failureText(failure)}</Problem>
        </View>
      ) : null}
      {packs.map((pack) => (
        <View key={pack.id} style={[styles.pack, { borderColor: theme.line }]}>
          {packs.length > 1 ? (
            <Txt variant="muted" accessibilityRole="header" style={styles.packName}>
              {pack.name}
            </Txt>
          ) : null}
          {tileRows(pack.messages, columns).map((row) => (
            <View key={row[0]?.id} style={[styles.row, { borderColor: theme.line }]}>
              {row.map((message, index) => (
                <Tile
                  key={message.id}
                  message={message}
                  person={person}
                  first={index === 0}
                  state={chosenId === null ? 'ready' : chosenId !== message.id ? 'faded' : (done?.status ?? 'sending')}
                />
              ))}
              {/* Empty places keep the last row's tiles as wide as the others. */}
              {row.length > 1 || (row[0]?.text.length ?? 0) <= WIDE_LENGTH
                ? Array.from({ length: columns - row.length }, (_, blank) => (
                    <View key={blank} style={[styles.blank, { borderColor: theme.line }]} />
                  ))
                : null}
            </View>
          ))}
        </View>
      ))}
      <Pressable
        accessibilityRole="button"
        disabled={chosenId !== null}
        onPress={() => router.push(lastPack ? `/pack/${lastPack.id}` : `/person/${person.id}`)}
        style={({ pressed }) => [
          styles.own,
          { opacity: chosenId === null ? 1 : 0.3 },
          pressed && { backgroundColor: theme.pressed },
        ]}
      >
        <Icon name={lastPack ? 'add' : 'messages'} size={20} color={theme.accentText} />
        <Text style={[styles.ownText, { color: theme.accentText }]}>
          {lastPack ? 'Make your own' : 'Choose messages'}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

interface TileProps {
  message: Message;
  person: Person;
  first: boolean;
  state: 'ready' | 'faded' | 'sending' | Notice['status'];
}

function Tile({ message, person, first, state }: TileProps) {
  const theme = useTheme();
  const channel = person.route.channel;
  const finished = state === 'sent' || state === 'handed-off';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={message.text}
      accessibilityHint={
        channel === 'tatap' ? `Sends this to ${person.name}` : `Opens ${channelLabels[channel]} with this for ${person.name}`
      }
      accessibilityState={{ disabled: state !== 'ready', busy: state === 'sending' }}
      disabled={state !== 'ready'}
      onPress={() => {
        tapFeel();
        void pickMessage(person, message);
      }}
      style={({ pressed }) => [
        styles.tile,
        { borderColor: theme.line, borderLeftWidth: first ? 0 : StyleSheet.hairlineWidth },
        (pressed || state === 'sending') && { backgroundColor: theme.pressed },
      ]}
    >
      <View style={[styles.face, { opacity: finished ? 0 : state === 'faded' ? 0.3 : 1 }]}>
        {message.emoji ? (
          <Text allowFontScaling={false} style={[styles.emoji, { color: theme.text }]}>
            {message.emoji}
          </Text>
        ) : null}
        <Text style={[styles.text, { color: theme.text }]}>{message.text}</Text>
      </View>
      {finished ? (
        <View style={styles.over}>
          <Animated.View
            entering={ZoomIn.duration(200)}
            style={[styles.mark, { backgroundColor: state === 'sent' ? brand.sent : theme.strong }]}
          >
            <Icon
              name={state === 'sent' ? 'check' : 'open'}
              size={state === 'sent' ? 34 : 26}
              color={state === 'sent' ? brand.onSent : theme.onStrong}
            />
          </Animated.View>
        </View>
      ) : null}
    </Pressable>
  );
}

export function failureText({ reason, unconfirmed }: Failure): string {
  return unconfirmed
    ? `This may not have been sent. ${reason} Tap it again to make sure. It won’t arrive twice.`
    : `Not sent. ${reason}`;
}

const styles = StyleSheet.create({
  note: { padding: 16 },
  // Closes the last row of tiles.
  pack: { borderBottomWidth: StyleSheet.hairlineWidth },
  packName: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 },
  row: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  tile: { flex: 1, minHeight: 88, justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 10 },
  blank: { flex: 1, paddingHorizontal: 8, borderLeftWidth: StyleSheet.hairlineWidth },
  face: { alignItems: 'center', gap: 4 },
  emoji: { fontSize: 22, lineHeight: 28 },
  text: { fontFamily: font.tile, fontSize: 16, lineHeight: 19, textAlign: 'center' },
  over: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  mark: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  own: {
    minHeight: 52,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownText: { fontFamily: font.tile, fontSize: 16 },
});
