# Notesino relay

One small Cloudflare Worker that does the server-side work for Notesino, so
there is only one thing to deploy.

## What it does

1. **EduPage sync, once per device.** EduPage has no public API and its login
   can't be done from a browser (no CORS, multi-step cookie flow). In the app
   you log in **once per device**; the relay verifies the login with EduPage,
   keeps the password **encrypted** (AES-GCM) and gives that device a random
   token. From then on the relay syncs this week and next week on its own
   (every 10 minutes via the Cron Trigger) into a cache, and every device
   just reads the ready result with one request. The password is never
   stored in the browser.
2. **Period-aware timetable.** Lessons are shaped with EduPage's own period
   numbers (0, 1, 2 ...) and times, multi-period lessons are one entry with a
   `span`, and cancelled lessons are flagged. If EduPage doesn't expose its
   period list the rows are inferred from the lesson times (the sync details
   in the app say which was used).
3. **Push notifications.** Reminders and dated subject notes can send real
   Web Push notifications to every device logged in to the same account, even
   when the app is closed; a changed timetable also triggers one.

This is an **unofficial** integration, reverse-engineered from the community
project [EdupageAPI/edupage-api](https://github.com/EdupageAPI/edupage-api)
(GPL-3.0). EduPage can change its site at any time and break it; the app shows
the failing step (e.g. `bad-credentials`, `captcha-required`) so it can be
fixed.

## API (all JSON)

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `POST /auth/login` `{subdomain, username, password, tz}` | none | verify login, create account + device token |
| `GET /auth/me` | `Authorization: Bearer <token>` | check the token |
| `POST /auth/logout` | token | remove this device (last device deletes the account) |
| `GET /timetable` | token | cached `{periods, days, weeks, updatedAt, diag}` |
| `POST /timetable/refresh` | token | sync now (30 s cooldown) |
| `POST /push/subscribe`, `/push/sync`, `/push/test` | token | Web Push (legacy `syncCode` still accepted) |
| `POST /` | none | **deprecated** v1 one-shot sync, kept for old widgets |

## Deploy it (free)

The website and this relay both deploy themselves from GitHub Actions, so there
are no commands to run on your computer after the one-time setup:

1. Create a free Cloudflare account and a KV namespace named `PUSH_KV`
   (dashboard -> Workers & Pages -> KV). Put its id into `wrangler.toml`.
2. Create a Cloudflare API token with the **Edit Cloudflare Workers** template
   and add it to the GitHub repository as the secret `CLOUDFLARE_API_TOKEN`.
3. Push. `.github/workflows/deploy-relay.yml` deploys the Worker **and creates
   the credential-encryption key (`CRED_KEY_V2`) the first time**, straight
   into Cloudflare. You never see or paste it.
4. Open the Worker URL printed by the workflow (`https://notesino-edupage-relay.<you>.workers.dev`),
   enter it as the relay in the app's **Timetable -> EduPage account** sheet
   and log in.

### Push notifications (optional)

Needs your own VAPID key pair (never reuse an example one):

```
node -e "
const { webcrypto } = require('node:crypto');
(async () => {
  const { publicKey, privateKey } = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign','verify']);
  const pub = await webcrypto.subtle.exportKey('raw', publicKey);
  const priv = await webcrypto.subtle.exportKey('jwk', privateKey);
  const b64url = b => Buffer.from(b).toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  console.log('PUBLIC:\n' + b64url(pub));
  console.log('\nPRIVATE JWK:\n' + JSON.stringify(priv));
})();
"
```

Paste the **public** key over `REPLACE_WITH_YOUR_VAPID_PUBLIC_KEY` in both
`worker.js` and `index.html`, and set the **private** JWK once with
`wrangler secret put VAPID_PRIVATE_KEY_JWK`.

## Privacy / trust notes

- You run this Worker under your own Cloudflare account; nobody else sees your
  EduPage login, timetable, reminders or push subscriptions.
- The password lives only encrypted in your KV namespace (key `CRED_KEY_V2`,
  held only by your Worker). Disconnecting the last device deletes it.
- Device tokens are random; only their SHA-256 is stored. A forged or revoked
  token gets a 401 and the app signs itself out.
- CORS currently allows any origin (`ALLOWED_ORIGIN` at the top of `worker.js`);
  set it to your site's origin to lock it down.

## Tests

```
node edupage-relay/test/timetable-model.test.mjs
node edupage-relay/test/relay.test.mjs      # end-to-end against a stubbed EduPage
```

## School messages → reminders

Every sync also reads the account's recent EduPage messages (`POST /timeline/?module=todo&akcia=getData&filterTab=messages`, falling back to the list embedded in the login page). The shaped, tag-stripped messages are stored per account under `msgs:<id>` and served to the signed-in device at `GET /messages`. The app (not the relay) finds Slovak dates, times and lesson numbers in the text and creates reminders. The "Sync details" box shows `Messages: <n> via history|items` so a screenshot tells whether EduPage's response matched.

## Google sign-in, profile pictures and Calendar

"Continue with Google" runs in the browser and asks for profile + Google Calendar in one consent. The relay only checks that the sign-in belongs to your OAuth client and keeps a small record per person (name, e-mail, picture URL, hashed device tokens) in KV under `user:<id>`. Calendar access tokens stay on the device.

One-time setup (you do this; Claude cannot create Google credentials for you):
1. <https://console.cloud.google.com> → new project → **APIs & Services → Library** → enable **Google Calendar API**.
2. **OAuth consent screen** → External → app name "Notesino" → add scopes `openid`, `email`, `profile`, `.../auth/calendar.events` → under **Test users** add your own Google address and every friend's. (While the app is in "Testing", only listed users can sign in and Google shows an "unverified app" warning; **Advanced → Continue** gets past it. Publishing to everyone needs Google's verification.)
3. **Credentials → Create credentials → OAuth client ID → Web application**. Authorized JavaScript origins: `https://<your-github-user>.github.io` (and `http://localhost:8793` for local testing). Copy the **Client ID** (it is not a secret).
4. In GitHub: **Settings → Secrets and variables → Actions → Variables → New repository variable** named `GOOGLE_CLIENT_ID`, value = the Client ID. Then run the **Deploy EduPage Relay** workflow once (Actions tab → Run workflow).

Endpoints: `GET /config`, `POST /profile/google`, `GET /me`, `POST /me/logout`, `GET /users?ids=…` (public name + picture only).

## Shared boards (live editing with friends)

A board can be shared from the app (Share button, or More → Share board on a phone; needs Google sign-in). Each shared board is one Durable Object (`Room`, SQLite-backed, created by the migration in `wrangler.toml` on the next deploy). Clients connect to `wss://<relay>/rooms/<id>/ws`, send `hello` with their sign-in token, receive the whole board once and then exchange per-item operations (last write wins). Anyone signed in who has the link can edit; only the person who created it can stop sharing for everyone. Items sent: notes, sticky boards, text lines, tables, checklists and the connections between them (images, videos, voice memos and files stay local in this version).

## Account sync

Signed in with Google, a device keeps your boards (including the timetable), reminders, settings and the EduPage link in step with your other devices. The relay stores them as small versioned documents (`ud:<user>:<name>` in KV, index in `udx:<user>`); a write must quote the version it was based on, so an out-of-date device is told about the conflict instead of overwriting newer work. On the very first sync of a device that already holds its own data while the account holds data too, the app asks which side wins (choosing the cloud keeps a local backup under `notesino_precloud_backup_v1`). The EduPage password and tokens are never copied between devices: `POST /me/edupage/link` ties the EduPage account to the Google account, and a new device calls `POST /me/edupage/device` to get its own token. Limits: 6 MB per document, 24 MB and 80 documents per account; a board with too many images can exceed that and then stays on its device. Live-shared boards take their content from the room, not from account sync.
