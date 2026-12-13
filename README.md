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
- **Look.** Themes, dark mode, card styles, subject colours and emoji, an
  Advent calendar in December.
- **Widgets.** iPhone Lock Screen and Home Screen widgets through the free
  Scriptable app (see [`scriptable-widget/`](scriptable-widget/README.md)), and
  a timetable widget on Android.

## Get it

| Platform | How |
|---|---|
| Browser / PWA | Open the live app, then "Add to Home Screen". |
| Android | [Download the latest APK](https://github.com/tomas217chriastel-cyber/Notesino/releases/download/latest/notesino-debug-signed.apk). It is a debug-signed build for sideloading; see [`android/README.md`](android/README.md). |
| iPhone / iPad | The web app, or build [`ios/`](ios/README.md) in Xcode. |

## Project layout

| Path | What |
|---|---|
| `index.html` | The page and its markup. No build step. |
| `styles.css` | All styles. |
| `js/` | The scripts, loaded in order: language engine, theme, icons, date parser, the app, reminders, colour picker and the Slovak dictionary (`10-i18n-sk.js`). |
| `service-worker.js`, `manifest.json`, `icons/` | Offline cache and install data. |
| `edupage-relay/` | One Cloudflare Worker: EduPage sync, accounts, friends, live rooms, push, Google token. See its [README](edupage-relay/README.md). |
| `android/` | Android WebView app with a timetable widget, built without Android Studio. |
| `ios/` | iOS WebView project; `ios/sync-web-assets.sh` copies the web app into it. |
| `scriptable-widget/` | Lock Screen and Home Screen widget script for iPhone. |
| `.github/workflows/` | Deploys: GitHub Pages, the relay, and the Android APK. |

Still no build step: open `index.html` and it works. Script and style links carry
`?v=<cache number>`; raise it together with `CACHE_NAME` in `service-worker.js`
for every release so installed copies never mix old and new files.

## Design rules

`styles.css` starts with one set of design tokens; new styles use them instead of raw numbers:

- **Corners:** `--r-xs` 6, `--r-sm` 10, `--r-md` 14, `--r-lg` 18, `--r-xl` 22 px and `--r-pill`.
- **Text:** 10–40 px in whole pixels (10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 40); tokens `--t-xs` … `--t-2xl`.
- **Spacing:** `--s-1` … `--s-6` (4 to 24 px in steps of 4).
- **Shadows:** `--sh-1` (subtle), `--sh-2` (cards), `--sh-3` (sheets and pop-ups), `--sh-focus` (keyboard focus ring).
- **Motion:** `--d-fast` .14 s for presses, `--d-base` .22 s for changes, `--d-slow` .34 s for things that arrive; curves `--ease`, `--ease-in`, `--pop` (ticks and new dots only). With the system's Reduce Motion setting every change appears at once.

## Develop and deploy

- Open `index.html` in a browser, or serve the folder (`python3 -m http.server`).
  Texts are written in English and translated by one Slovak dictionary inside
  the file; every new text needs its Slovak line.
- A push to the main branch deploys the app to GitHub Pages, the relay to
  Cloudflare and builds the Android APK. After changing the web files, run
  `bash ios/sync-web-assets.sh` and raise `CACHE_NAME` (and the `?v=` number in
  `index.html` and `ASSET_V` in `service-worker.js`)
  so installed copies update.
- Secrets (Cloudflare token, Google client secret, signing key) belong in
  GitHub **Secrets**, never in the code or in chat. The relay stores EduPage
  passwords, Apple app passwords and Google tokens only encrypted.
