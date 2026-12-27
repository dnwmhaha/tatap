# taTap

Tap who. Tap what. Sent.

taTap is an open-source app for sending the messages you send all the time. The first tap picks a person, the second
picks a message, and the second tap is the one that sends. That is why the second T is a capital.

- **Starter packs** for everyday, family, work and care messages. Edit them, reorder them, or make your own.
- **No account needed** for SMS, WhatsApp and email. taTap opens that app with your message filled in, and you press
  send there.
- **Truly two taps** between taTap users, with an optional account.
- **Runs on** iOS, Android, Windows, macOS, Linux and the web.
- **Stays in sync.** Sign in, and your people and packs are the same on your phone and your computer.

People come first. The aim is for the second tap to reach anything: lights, voice assistants, cars, a local AI.
See [adding a new kind of target](docs/ARCHITECTURE.md#adding-a-new-kind-of-target).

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

Installers are not signed yet, so Windows and macOS warn before opening one.

## Set up accounts and sync

In-app taps and syncing between devices need a [Supabase](https://supabase.com) project.

1. Create the tables and deploy the send function:

   ```sh
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   npx supabase functions deploy send-tap
   ```

2. In the dashboard, under Authentication, put `{{ .Token }}` in both the **Magic Link** and **Confirm signup** email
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

The database tests run the real migration in an in-process Postgres, so you do not need Docker or a Supabase project.
Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). By contributing you agree to license your work under Apache 2.0.

## License

[Apache 2.0](LICENSE)
