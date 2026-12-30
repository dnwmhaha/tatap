# Architecture

## Layout

| Path | What it holds |
| --- | --- |
| `src/core/` | Pure TypeScript: the data model, the two-tap state machine, and how each channel sends. No React, no network. |
| `src/state/` | What the app remembers: on-device data, the pad, the signed-in account. |
| `src/backend/` | The only code that talks to Supabase or push services. |
| `src/ui/`, `src/app/` | Components, and one file per screen (Expo Router). [DESIGN.md](../DESIGN.md) covers how they look. |
| `src/desktop/` | The bridge to the Rust shell. Does nothing on phones and in browsers. |
| `desktop/` | The Rust shell: tray, shortcut, notifications, encrypted session, opening other apps. |
| `supabase/` | Schema, access rules, and the `send-tap` Edge Function. |

People, packs and messages live on the device. If you sign in, the server also keeps a copy so that your devices can
sync. Without an account, nothing leaves the device until you send it.

## The second tap

`padReducer` in `src/core/pad.ts` decides what a tap means. It is deterministic: time and ids are passed in.

- For 350 ms after a person is picked, message taps are ignored. The messages open under that person, where other people
  were, so a double-tap would otherwise send something by accident. The guard starts again when the messages move, for
  example when the list scrolls to show them.
- While a send is in progress, all other taps are ignored.
- When no reply comes back, the app says the message may not have been sent. Sending the same words to the same person
  within 10 minutes reuses the client id, and the server stores each client id once, so the retry never arrives twice.
- The app says "Sent" only when taTap's server has stored the tap. When it hands over to another app it says so,
  because it cannot see what happens there.

```mermaid
sequenceDiagram
    participant App as taTap app
    participant EF as Supabase Edge Function (send-tap)
    participant PG as Supabase Postgres
    participant RT as Supabase Realtime
    participant Expo as Expo Push

    App->>EF: POST clientId, recipient, text (user JWT)
    EF->>PG: send_tap() as the user
    PG-->>EF: tap id
    EF-->>App: 200, shown as "Sent"
    PG-->>RT: new row, delivered to the recipient if open
    EF->>PG: claim_tap_push() with the secret key
    EF->>Expo: notification to the recipient's devices
```

### Contract

| | |
| --- | --- |
| Input | `clientId` (uuid), `recipientId` (uuid), `body` (1 to 280 characters), `emoji` (optional) |
| Output | `{ id }`, or `{ error }` with 400, 401, 403 (not connected), 429 (over 30 a minute) or 500 |
| Latency target | Pad response under 100 ms, with no network call. "Sent" within 1 second on a normal connection. The app gives up after 15 seconds and offers a retry. These are targets and have not been measured in production. |

The push is best effort. It runs after the reply, is attempted once, and is not retried. The tap itself is already
stored, so it still appears in the inbox.

## Sync

Each account has one pad: a single document with all people and packs. The device does the merging, and the server only
refuses a save based on an outdated revision.

```mermaid
sequenceDiagram
    participant A as Phone
    participant PG as Supabase Postgres
    participant RT as Supabase Realtime
    participant B as Computer

    A->>PG: read pad (revision 4)
    Note over A: merge with local changes
    A->>PG: save_pad(expected 4)
    PG-->>A: revision 5, or null if another device was first
    PG-->>RT: pad changed
    RT-->>B: sync now
    B->>PG: read pad (revision 5), merge
```

| | |
| --- | --- |
| Input | The last pad this device saw, the pad on this device, and the pad on the server |
| Output | One merged pad, on the device and the server |
| When | 1 second after an edit, when another device saves, when the app opens or reconnects, and 30 seconds after a failure |

`mergeData` in `src/core/merge.ts` has the rules. A change made on one device only is always kept. If two devices change
the same field, the one that syncs last wins. An item deleted on one device but edited on the other is kept.

- The last-seen pad is written after the data it describes. If the app stops in between, the next sync repeats work
  instead of mistaking missing data for deletions.
- If a different account signs in on a device, syncing pauses until the user chooses to add or replace what is there.
  Adding never deletes or changes anything the account already has.
- If a device's data is lost or unreadable, the next sync restores it from the server.
- If you change the shape of `dataSchema`, raise its `version`. Older apps then stop syncing and ask for an update,
  instead of dropping the fields they do not know.

## The desktop shell

The window can call five Rust commands (`desktop/src/lib.rs`) and no Tauri plugins. Rust opens only `sms:`, `mailto:` and
`https://wa.me/` links. The content security policy allows connections to `*.supabase.co` only. If you host Supabase
yourself, add your address in `desktop/tauri.conf.json`.

The session is encrypted on disk with a key from the system keychain. If there is no keychain, it is kept in memory and
you sign in again next time.

## Who can see and do what

Clients can only read, and Row-Level Security limits what they read. Every write goes through a Postgres function that
checks the caller. `__tests__/supabase/people.test.ts` covers these rules.

| Table | Readable by |
| --- | --- |
| `profiles` | You, and people you share a request or friendship with |
| `connections` | The two people in it, except requests from someone you blocked |
| `blocks` | The person who blocked |
| `taps` | Sender and recipient |
| `pads` | You |
| `push_tokens` | Nobody. The Edge Function reads them through `claim_tap_push()` |

- Only friends can tap each other. Both have to agree.
- Blocking looks like disconnecting to the other person. Their later requests show as pending to them, and never reach
  you.
- The Supabase secret key is used only inside the Edge Function, for two functions that handle push tokens.
- Anyone signed in can find out whether a handle exists, because that is how you add someone.
- Deleting an account deletes its taps from both people's inboxes.
- On phones and in browsers, the sign-in session is stored unencrypted in the app's private storage, as in Supabase's own Expo guide. Android
  backups are turned off so that it stays on the device.
- Taps are otherwise kept indefinitely. Taps and pads are not end-to-end encrypted: whoever runs the server can read
  them, including the phone numbers and email addresses in a pad.

## Adding a new kind of target

1. Add a variant to `routeSchema` and a label to `channelLabels` in `src/core/model.ts`.
2. Handle it in `send()` in `src/core/send.ts`, returning `sent` only if you have confirmation. Pass anything that
   touches the network in through `SendDeps`, so it can be tested.
3. Add its address field to `src/app/person/[id].tsx`.

The type checker points out the remaining places. Once a target is not a person, `Person` deserves a more general name.
