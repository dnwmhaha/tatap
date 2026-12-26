# taTap

Tap who. Tap what. Sent.

taTap is an open-source app for sending the messages you send all the time. The first tap picks a person, the second
picks a message, and the second tap is the one that sends. That is why the second T is a capital.

- **Starter packs** for everyday, family, work and care messages. Edit them, reorder them, or make your own.
- **No account needed** for SMS, WhatsApp and email. taTap opens that app with your message filled in, and you press
  send there.
- **Truly two taps** between taTap users, with an optional account.
- **Runs on** iOS, Android and the web.

People come first. The aim is for the second tap to reach anything: lights, voice assistants, cars, a local AI.
See [adding a new kind of target](docs/ARCHITECTURE.md#adding-a-new-kind-of-target).

## Run it

You need Node 22 or later.

```sh
npm install
npm start
```

Press `w` for the web, or open it on a phone. Everything except in-app taps works without further setup.

## Set up in-app taps

In-app taps need a [Supabase](https://supabase.com) project.

1. Create the tables and deploy the send function:

   ```sh
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   npx supabase functions deploy send-tap
   ```

2. In the dashboard, under Authentication, put `{{ .Token }}` in both the **Magic Link** and **Confirm signup** email
   templates, and set the code length to 6. taTap signs people in with a typed code.
   [`supabase/templates/code.html`](supabase/templates/code.html) is ready to paste. For more than a handful of
   users, also set up your own SMTP server, because the built-in one is heavily rate limited.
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
npm run check   # types, lint and tests
```

The database tests run the real migration in an in-process Postgres, so you do not need Docker or a Supabase project.
Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). By contributing you agree to license your work under Apache 2.0.

## License

[Apache 2.0](LICENSE)
