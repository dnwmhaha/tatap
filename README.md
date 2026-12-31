# taTap

**Tap who. Tap what. Sent.**

taTap is an open-source app for the messages you send all the time. The first tap picks a person, the second picks a
message, and the second tap is the one that sends. That is why the second T is a capital.

Tap a person and their messages open right under their name, so you never leave the list.

<p>
  <img src="docs/images/who.png" width="260" alt="The People tab: a list of people, each with a coloured circle, and a row to add a person">
  <img src="docs/images/what.png" width="260" alt="After tapping Leo: his row fills with his colour and his messages open under it">
  <img src="docs/images/packs.png" width="260" alt="The Messages tab: your packs, a form to make your own, and starter packs to add">
</p>

## What it does

| | |
| --- | --- |
| **Ready messages** | Starter packs for everyday, family, work and care. Edit them, reorder them, or make your own. |
| **No account needed** | For SMS, WhatsApp and email, taTap opens that app with your message filled in, and you press send there. |
| **Truly two taps** | Between taTap users, with an optional account. New taps show up in an inbox. |
| **Phone and computer** | Android, iOS, Windows, macOS, Linux and the web. |
| **In sync** | Sign in, and your people and packs are the same on every device. |
| **Accidental taps** | Messages ignore taps for a moment after they appear or move, so a double-tap sends nothing. |

People come first. The aim is for the second tap to reach anything: lights, voice assistants, cars, a local AI.
See [adding a new kind of target](docs/ARCHITECTURE.md#adding-a-new-kind-of-target).

## How it fits together

```mermaid
flowchart LR
    subgraph devices [Your devices]
        phone["Phone app<br/>(Expo, React Native)"]
        computer["Computer app<br/>(Rust shell, same screens)"]
    end
    subgraph supabase [Supabase]
        fn["Edge Function<br/>send-tap"]
        db[("Postgres<br/>row-level security")]
        rt["Realtime"]
    end
    other["SMS, WhatsApp,<br/>email apps"]
    push["Expo Push"]

    phone -- no account needed --> other
    computer -- no account needed --> other
    phone <-- sync --> db
    computer <-- sync --> db
    phone -- tap --> fn
    computer -- tap --> fn
    fn --> db
    fn --> push
    db --> rt
    rt -- live updates --> devices
```

Your people and messages stay on your device unless you sign in. Signing in stores a copy, including their names,
numbers and email addresses, so your devices can sync. It is protected by access rules, but not end-to-end encrypted.

## Try a test build

Every push builds apps for Android, Windows, macOS (Apple silicon) and Linux. Open the
[latest run](https://github.com/dnwmhaha/tatap/actions/workflows/check.yml), and download the one for your device under
**Artifacts**. You need to be signed in to GitHub, and downloads expire after 14 days.

These are unsigned test builds, so your device will warn you before installing. They connect to the project's own
server, where sign-in is not open to the public yet. SMS, WhatsApp and email work without it.

## Run it

You need Node 22 or later.

```sh
npm install
npm start
```

Press `w` for the web, or open it on a phone. Everything except in-app taps and sync works without further setup.

## Computer app

The desktop app is a [Tauri](https://tauri.app) app: a Rust shell in `desktop/` around the same screens as mobile. You
need [Rust](https://rustup.rs) and
[Tauri's system libraries](https://v2.tauri.app/start/prerequisites/).

```sh
npm run desktop         # run it while developing
npm run desktop:build   # make an installer for the computer you are on
```

`Alt+Shift+T` shows or hides taTap from anywhere. This does not work on Linux with Wayland. Closing the window keeps
taTap in the tray so that taps can still reach you. Quit from the tray menu.

Installers are not signed with a publisher certificate yet, so Windows and macOS warn before opening one.

## Set up accounts and sync

In-app taps and syncing between devices need a [Supabase](https://supabase.com) project.

1. Create the tables and deploy the send function:

   ```sh
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   npx supabase functions deploy send-tap
   ```

2. In the dashboard, under Authentication, put `{{ .Token }}` in both the **Magic link or OTP** and **Confirm sign up** email
   templates. taTap signs people in with a typed code.
   [`supabase/templates/code.html`](supabase/templates/code.html) is ready to paste. Before anyone outside your Supabase
   organization can sign in, also set up your own SMTP server: the built-in one emails only its members, and only a few
   times an hour.
3. Copy `.env.example` to `.env`, fill in the project URL and **publishable** key, and restart `npm start`.

### Push notifications

Taps arrive live while the app is open. To notify people when it is closed, you need a build of your own:

```sh
npx eas-cli@latest init
npx eas-cli@latest build --profile development
```

`init` adds your project ID to `app.json`. Android also needs
[FCM credentials](https://docs.expo.dev/push-notifications/push-notifications-setup/). The text of a tap passes through
Expo, and then Apple or Google, to reach a phone.

## Contribute

```sh
npm run check                                   # types, lint and tests
cargo test --manifest-path desktop/Cargo.toml   # the desktop shell
```

The database tests run the real migrations in an in-process Postgres, so you do not need Docker or a Supabase project.
Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), and
[DESIGN.md](DESIGN.md) for how it should look. By contributing you agree to license your work under Apache 2.0.

## License

[Apache 2.0](LICENSE)
