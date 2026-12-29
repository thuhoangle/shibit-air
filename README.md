# Shibit Air

https://github.com/user-attachments/assets/6f438c33-dbf7-4965-9aa7-1260e877ef73

A personal health app for iPhone. It reads a Fitbit Air band through Google Health and busy times and today's event names from Google Calendar, and compares each number with your own usual range.

This is a personal project. It is not made by, affiliated with or endorsed by Fitbit or Google. It does not give medical advice.

The app's text is in Vietnamese. Every number in the video is made up.

## Run it on your machine

You need Node 22.19 or newer and [gitleaks](https://github.com/gitleaks/gitleaks) (`brew install gitleaks`).

```bash
npm ci
```

```bash
npm run setup
```

```bash
cp .dev.vars.example .dev.vars
```

```bash
npm run dev
```

The app opens at http://localhost:8797. With `DATA_SOURCE=sample` in `.dev.vars` it shows made-up numbers, marked "Số liệu mẫu" (sample data) on every screen. No key is needed for that.

`npm run setup` turns on two git hooks. Run it once in every clone, because git does not turn hooks on by itself.

### Settings in `.dev.vars`

| Name                                       | What it is                                                   |
| ------------------------------------------ | ------------------------------------------------------------ |
| `DATA_SOURCE`                              | `sample` for made-up numbers, `real` for Google              |
| `DEV_USER`                                 | who you are on your own machine, where there is no sign-in   |
| `ALLOWED_EMAILS`                           | the people who may use the app                               |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | the Google sign-in client                                    |
| `TOKEN_KEY`                                | encrypts the stored Google tokens, 32 random bytes in base64 |
| `PUSH_KEY`                                 | signs notifications, a private P-256 key as a JWK            |
| `ANTHROPIC_API_KEY`                        | lets the chat ask Claude; without it the rest still works    |

Git ignores `.dev.vars`. A deployed app keeps these values as Cloudflare secrets.

### Putting it online

These steps create a database and a public address in your own Cloudflare account.

**The first time**

1. Sign in and create the database. Put the `database_id` it prints into `wrangler.jsonc`.

   ```bash
   npx wrangler login
   ```

   ```bash
   npx wrangler d1 create shibit-air
   ```

2. In Google Cloud, turn on the Google Health API and the Google Calendar API, and create a sign-in client of the type "Web application". While the Google project is in "Testing", add each person as a test user. Google then ends health and calendar access after seven days, and the person links them again.

3. Create `.dev.vars.production`, which git ignores, and make its two app keys. The commands write the keys to the file without showing them. Run them once: a new `TOKEN_KEY` makes the stored Google tokens unreadable, and a new `PUSH_KEY` stops notifications on phones that already have them.

   ```bash
   (umask 077 && touch .dev.vars.production)
   ```

   ```bash
   node -e 'console.log("TOKEN_KEY=" + require("crypto").randomBytes(32).toString("base64"))' >> .dev.vars.production
   ```

   ```bash
   node -e 'const { privateKey } = require("crypto").generateKeyPairSync("ec", { namedCurve: "P-256" }); console.log(`PUSH_KEY=\x27${JSON.stringify(privateKey.export({ format: "jwk" }))}\x27`)' >> .dev.vars.production
   ```

   Then open the file and add `ALLOWED_EMAILS`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `ANTHROPIC_API_KEY` by hand. The last one comes from the Claude Console, where you can also set a monthly spend limit. Everyone in `ALLOWED_EMAILS` can use the chat, and it is all charged to this key.

4. Follow "Every time" below. The deploy prints the app's address.

5. Add two redirect addresses to the Google client: `https://<app address>/api/login/callback` and `https://<app address>/api/connect/callback`. Signing in works after that.

**Every time**

Deploy a clean checkout of `master` after `npm ci`. Update the database right before the deploy, because a migration can remove a column the old version still uses.

```bash
npm run check
```

```bash
npx wrangler d1 migrations apply DB --remote
```

```bash
npx wrangler deploy --secrets-file .dev.vars.production
```

Then check that someone who is not signed in gets no data. This must print `401`:

```bash
curl -s -o /dev/null -w '%{http_code}\n' 'https://<app address>/api/snapshot'
```

## Structure

One Cloudflare Worker serves the app and its API, with a D1 database.

| Folder                   | What is inside                                                                    |
| ------------------------ | --------------------------------------------------------------------------------- |
| `src`                    | the React app: `derive` turns records into what a screen says, `screens` draws it |
| `worker`                 | the API: sign-in check, Google Health and Calendar, notifications, chat                 |
| `shared`                 | the data contract and the sample, used by both                                    |
| `packages/tinh-toan`     | the rules for sleep, usual ranges, cycles and bedtime                             |
| `packages/google-health` | reads Google Health's format                                                      |
| `migrations`             | the database tables                                                               |

## What is stored

- Each person sees only their own data, and only invited people get in.
- People sign in with Google, which tells the app only their email address. Anyone may load the empty app, but the API gives data only to a signed-in person whose address is in `ALLOWED_EMAILS`, checked on every request.
- A sign-in lasts thirty days. The browser holds a random key in a cookie scripts cannot read, and the database holds only its hash. Signing out deletes it, and removing an address from `ALLOWED_EMAILS` ends its sign-ins at once.
- From the calendar only the start and end of busy times are stored, never a name, place or guest.
- The names of today's events are read from Google when you open the app and shown to you. They are never stored, logged or put in a notification. Google asks for this separately (`calendar.events.owned.readonly`); without it the app shows busy times only (`calendar.freebusy`). Places, descriptions and guest names are never asked for.
- The chat sends the conversation to Anthropic, which makes Claude. When a question needs it, Claude also gets up to 31 days of sleep, heart, breathing, skin temperature, blood oxygen and step numbers. It never gets the calendar, the cycle, logged feelings or an email address. Conversations are saved only in the browser, the newest 200, and never in the database. Signing out deletes them, but a sign-in that runs out does not. Anthropic keeps them for a time under its own terms.
- Logs hold no tokens, health numbers, conversations or email addresses.

## Checks

```bash
npm run check
```

```bash
npm run test:guard
```

## Safety rules

Treat every commit, branch name, PR description and picture as public.

- **Before each commit and push**, `scripts/guard.sh` looks for keys, tokens, email addresses, home folder paths, data files and private settings. CI repeats this on the whole history, the branch name and the PR description.
- Commits must use GitHub's noreply address. Set it for this repo with `git config user.email`. You find yours in GitHub under Settings, Emails.
- Nothing is pushed straight to `master`. Every change goes through a pull request.
- Numbers in the sample, the tests and PR pictures are made up. Never use real ones from a band, a calendar or a workplace.
- Keys live only in Cloudflare secrets or in `.dev.vars` on your machine.

The guard cannot read pictures, so look at each one before attaching it to a PR.

## Contributing

- PR titles, PR descriptions, commit messages and docs are in English. The app's own text is in Vietnamese.
- One purpose per PR. The description uses these headings: "What this PR does", "Checked", "Not checked" and "Screenshots (sample data)". When nothing on screen changes, write "No visual changes" instead of screenshots.
- A PR with a visible change includes screenshots made with the sample data.
- When a description quotes the app, keep the Vietnamese and add the English meaning in brackets the first time.
- `master` takes changes only through PRs that pass the `guard` and `check` jobs.
- Delete a branch once it is merged.

## Before making the repository public

Scan the whole history and every branch again, look through the pictures in the PRs, then ask the owner.
