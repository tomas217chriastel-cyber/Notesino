# Tests

`npm install && npx playwright install chromium && npm test` runs everything against a small static server for this repo (no other setup).
`node run.cjs calc` runs only the files with "calc" in the name.

- `web/`: browser tests (Playwright, phone and desktop, Slovak and English): calculator, dock editor, orbit menu, liquid tab bar, jelly switches, particle logo, cloud icon, consent and the static pages, Apple Calendar.
- `relay/`: the Cloudflare Worker in Miniflare with fake EduPage and iCloud servers: privacy and consent, the owner console, the daily EduPage check, Apple Calendar.
- `lib/`: the shared helpers. Every test reads the address of the app from `BASE`.

The older, larger regression scripts still live outside the repo and move here step by step.
