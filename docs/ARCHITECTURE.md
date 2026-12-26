# Architecture

## Layout

| Path | What it holds |
| --- | --- |
| `src/core/` | Pure TypeScript: the data model, the two-tap state machine, and how each channel sends. No React, no network. |
| `src/state/` | What the app remembers: on-device data, the pad, the signed-in account. |
| `src/backend/` | The only code that talks to Supabase or push services. |
| `src/ui/`, `src/app/` | Components, and one file per screen (Expo Router). |
| `supabase/` | Schema, access rules, and the `send-tap` Edge Function. |

People, packs and messages live on the device only. The server knows about accounts, friendships and taps sent
between taTap users.

## The second tap

`padReducer` in `src/core/pad.ts` decides what a tap means. It is deterministic: time and ids are passed in.

- For 350 ms after a person is picked, message taps are ignored. The messages appear where the people were, so a
  double-tap would otherwise send something by accident.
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

## Who can see and do what

Clients can only read, and Row-Level Security limits what they read. Every write goes through a Postgres function that
checks the caller. `__tests__/supabase/people.test.ts` covers these rules.

| Table | Readable by |
| --- | --- |
| `profiles` | You, and people you share a request or friendship with |
| `connections` | The two people in it, except requests from someone you blocked |
| `blocks` | The person who blocked |
| `taps` | Sender and recipient |
| `push_tokens` | Nobody. The Edge Function reads them through `claim_tap_push()` |

- Only friends can tap each other. Both have to agree.
- Blocking looks like disconnecting to the other person. Their later requests show as pending to them, and never reach
  you.
- The Supabase secret key is used only inside the Edge Function, for two functions that handle push tokens.
- Anyone signed in can find out whether a handle exists, because that is how you add someone.
- Deleting an account deletes its taps from both people's inboxes.
- The sign-in session is stored unencrypted in the app's private storage, as in Supabase's own Expo guide. Android
  backups are turned off so that it stays on the device.
- Taps are otherwise kept indefinitely, and are not end-to-end encrypted: whoever runs the server can read them.

## Adding a new kind of target

1. Add a variant to `routeSchema` and a label to `channelLabels` in `src/core/model.ts`.
2. Handle it in `send()` in `src/core/send.ts`, returning `sent` only if you have confirmation. Pass anything that
   touches the network in through `SendDeps`, so it can be tested.
3. Add its address field to `src/app/person/[id].tsx`.

The type checker points out the remaining places. Once a target is not a person, `Person` deserves a more general name.
