# Orbit

Orbit (formerly Notesino) is a study companion for school, in Slovak and English: your timetable, notes,
reminders, homework, grades, tests and school lunch in one app. It runs in
any browser, installs to the home screen as a PWA, and also ships as an
Android app and an iOS project.

**Live app:** <https://tomas217chriastel-cyber.github.io/Notesino/>

## What it does

- **Dashboard.** What is on now, what is next, time left in the lesson or
  school day, next test with a countdown and a tip when to start revising,
  homework, reminders, grades, the latest school message and lunch. After
  school it shows tomorrow instead. You choose and order the elements.
- **Timetable.** Week A/B rotation, week and day views, a note per subject,
  cancelled lessons, tests marked on their day. Identical lessons in a row are
  shown as one block. Synced from EduPage or entered by hand.
- **EduPage.** Sign in once per device (password or QR code). Timetable,
  messages (links and attachments you can open or print), homework, grades
  with a "what do I need?" calculator, tests and the canteen. Dates in
  messages become reminders.
- **School lunch.** Menus A, B, C... as tidy drop-downs with soup, main dish
  and allergens; order, change or sign off before the deadline.
- **Reminders.** Type them the way you say them (`gym every Monday 7pm`,
  `test tomorrow 8:00`). Alerts on the phone, even with the app closed on
  Android, and web push on iPhone and computers. Homework shows the lesson it
  is for.
- **Notes.** Notebooks with folders, full-width pages, `+` and `/` to add
  blocks, checklists, code, callouts, photos and a viewer with zoom. Materials
  keep photos and PDFs in coloured folders with keywords. Notion exports can be
  imported.
- **Friends and sharing.** Sign in with Google, add friends by username, share
  notebooks with view or edit rights, and edit together live. Work done offline
  is merged when you reconnect.
- **Calendars.** Google Calendar stays connected after the first sign-in; Apple
  Calendar works with an app-specific password. Everything exports as `.ics`.
- **Calculator.** The dashboard tile opens a full window over the blurred page: brackets, powers, roots, trigonometry in degrees or radians, percentages (`200 + 10%` is 220), memory, history and keyboard input. Results are rounded to 12 digits, so `0.1 + 0.2` is `0.3`. There is no `eval`: a small parser reads the expression.
- **Look.** Themes, dark mode, card styles, subject colours and emoji, an
  Advent calendar in December. Appearance has four groups (Look, Layout, Subjects, App); rarely used options sit under *More options*.
- **Privacy.** A first sign-in asks for consent (privacy policy, sharing, cloud sync) and a birth year; under 16 a parent confirms by e-mail link. *Download my data* and *Withdraw consent* are in Account. E-mail addresses are stored encrypted. See [`privacy.html`](privacy.html) (a draft that needs legal review).
- **Widgets.** One Orbit widget on each platform. iPhone (Lock Screen and Home
  Screen, through the free Scriptable app, see
  [`scriptable-widget/`](scriptable-widget/README.md)) fills itself for its size
  with no parameter: the lesson now or next, lunch, homework, tests, the
  calculator's last answer. Android has one Orbit widget with Today and
  Calculator tabs (the calculator works right on the home screen).

## Get it

| Platform | How |
|---|---|
| Browser / PWA | Open the live app, then "Add to Home Screen". |
| Android | [Download the latest APK](https://github.com/tomas217chriastel-cyber/Notesino/releases/download/latest/notesino-debug-signed.apk). It is a debug-signed build for sideloading; see [`android/README.md`](android/README.md). |
| iPhone / iPad | The web app, or build [`ios/`](ios/README.md) in Xcode. |

## Project layout

| Path | What |
|---|---|
| `index.html` | The page and its markup. |
| `css/` | The styles, one file per feature, joined in file-name order into one stylesheet. |
| `js/` | The scripts, joined in order by the build: language engine, theme, icons, date parser, calculator, the app (`js/app/`, one file per feature), reminders, colour picker and the Slovak dictionary (`10-i18n-sk.js`). |
| `vite.config.js` | The build: joins and minifies `js/` and `css/` into `dist/`. See `CLAUDE.md`. |
| `service-worker.js`, `manifest.json`, `icons/` | Offline cache and install data. |
| `edupage-relay/` | One Cloudflare Worker: EduPage sync, accounts, friends, live rooms, push, Google token. See its [README](edupage-relay/README.md). |
| `android/` | Android WebView app with the Orbit widget (Today + Calculator), built without Android Studio. |
| `ios/` | iOS WebView project; `ios/sync-web-assets.sh` builds the web app and copies it into it. |
| `scriptable-widget/` | Lock Screen and Home Screen widget script for iPhone. |
| `admin/`, `privacy.html` | The owner console (Google sign-in, only the `ADMIN_EMAIL` account) and the privacy policy. |
| `tests/` | Browser and relay tests; `cd tests && npm install && npm test` (builds first, then tests `dist/`). They run on every push. |
| `.github/workflows/` | Deploys: GitHub Pages, the relay, and the Android APK; and the tests. |

The build (`npm run build`) writes `dist/`: one minified script for `<head>`, one
for the app and one stylesheet, with hashed names, so installed copies never mix
old and new files. The phone folders (`android/app/src/main/assets/`,
`ios/Notesino/www/`) are generated from `dist/` and are not in git.

## Design rules

`styles.css` starts with one set of design tokens; new styles use them instead of raw numbers:

- **Corners:** `--r-xs` 6, `--r-sm` 10, `--r-md` 14, `--r-lg` 18, `--r-xl` 22 px and `--r-pill`.
- **Text:** 10–40 px in whole pixels (10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 40); tokens `--t-xs` … `--t-2xl`.
- **Spacing:** `--s-1` … `--s-6` (4 to 24 px in steps of 4).
- **Shadows:** `--sh-1` (subtle), `--sh-2` (cards), `--sh-3` (sheets and pop-ups), `--sh-focus` (keyboard focus ring).
- **Motion:** `--d-fast` .14 s for presses, `--d-base` .22 s for changes, `--d-slow` .34 s for things that arrive; curves `--ease`, `--ease-in`, `--pop` (ticks and new dots only). With the system's Reduce Motion setting every change appears at once.

## Owner console and the daily EduPage check

`admin/` is a page for the owner only. It signs in with Google and the relay lets in the account(s) listed in the `ADMIN_EMAIL` secret. It shows people (e-mails masked until you ask), sign-ups, which services are connected (yes or no), the daily check and an audit log of everything an admin did. Actions: export one person's data, **Reset connection** (wipes the stored EduPage or Apple login so the person signs in again) and delete a person.

**There is no screen, export or endpoint that returns a password.** EduPage and Apple logins are stored encrypted so the relay can sync for the person, and only the relay uses them.

The daily check (05:00 UTC, also *Run now* in the console) signs in to a **test** EduPage account and checks login, timetable, grades, messages and lunch; a change pushes a notification to the owner. Add these as GitHub **Secrets** (they are copied to Cloudflare by the deploy): `ADMIN_EMAIL`, `HEALTH_EDU_SUBDOMAIN`, `HEALTH_EDU_USER`, `HEALTH_EDU_PASS`.

## Calendars: Google and Apple side by side

| | Google Calendar | Apple Calendar |
|---|---|---|
| Stays connected | refresh token on the relay | app-specific password on the relay (encrypted) |
| Read the next 14 days | yes | yes |
| Choose where reminders go | primary calendar | any writable calendar |
| Add a reminder as an event | yes; adding twice updates it | yes; same file name, so adding twice updates it |
| Remove an event Orbit made | yes | yes (`/me/apple/event/delete`) |
| Repeated lines shown once | yes | yes (same list) |
| Refresh by itself | start, back to the app, every 15 min | the same |
| Stopped working (revoked) | sign in again | status says *Needs a new password*; **Reconnect** |
| Test connection | not needed | **Test connection**: sign in, find calendars, write, read back, delete, one line per step |

Apple Calendar can only be tried against a fake iCloud here; the *Test connection* button lets the one real user check their account and send a screenshot.

## Develop and deploy

- `npm install` once, then `npm run dev` for a local server that reloads on
  every change, or `npm run build` for `dist/` (what GitHub Pages and the phone
  apps get). Texts are written in English and translated by one Slovak
  dictionary (`js/10-i18n-sk.js`); every new text needs its Slovak line.
- A push to the main branch builds and deploys the app to GitHub Pages, the relay
  to Cloudflare and builds the Android APK. For the iPhone app, run
  `bash ios/sync-web-assets.sh` before building in Xcode. Asset file names carry
  a hash of their contents and the service worker's cache follows them, so
  installed copies update by themselves.
- Secrets (Cloudflare token, Google client secret, signing key) belong in
  GitHub **Secrets**, never in the code or in chat. The relay stores EduPage
  passwords, Apple app passwords and Google tokens only encrypted.
