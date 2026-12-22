# Orbit

## Design work: build with one skill, then review

For any design, redesign or new screen in this project:

1. **Build** with the taste skill (`taste-skill:design-taste-frontend`). Don't also use `frontend-design:frontend-design` for the same job: they overlap, and mixing them makes the result unpredictable.
2. **Critique**: run `design:design-critique` on the result and fix what it finds.
3. **Accessibility**: run `design:accessibility-review` (contrast, keyboard use, touch-target size) and fix what it finds.
4. **Words**: polish the on-screen text with `taste-skill:taste-copywriting`.

The owner's rule still applies: a redesign starts with screenshots of every window and a full preview, and nothing goes into the real app until the owner says yes.

## Code layout and the build

There is a build now (`npm install` once; Node only, no Python needed):

- `npm run dev`: local server at http://localhost:5173 that reloads on every change to `js/` or `css/`.
- `npm run build`: writes `dist/`, which is what GitHub Pages serves and what the phone apps ship.
- `cd tests && npm test`: builds, then runs every browser and relay test against `dist/`.

Where things live:

- `index.html`: the markup. It links `assets/boot.js`, `assets/app.css` and `assets/app.js` (marked `data-orbit`); the build swaps in the hashed file names. Don't add `<script>` or `<link rel="stylesheet">` tags for source files; add the file to a folder below instead.
- `js/01..03`: run in `<head>` before first paint (language, clean start, theme and service worker registration).
- `js/04..06`, `js/08..10`: icons, date parser, error banner, calculator, reminders, colour picker, Slovak dictionary (`10-i18n-sk.js`).
- `js/app/NN-feature.js`: the main app, one file per feature (Today, board, timetable, EduPage, notebooks, live sharing, profile, appearance, onboarding and so on). Each file starts with a comment saying what it owns. Find a feature with `grep -n "function name" js/app/*.js`.
- `css/NN-feature.css`: the styles, one file per area. `22-paper-2026.css` is last and holds the current look (its `--p-*` colours, side rail, Today).
- `vite.config.js`: the build. Its first comment explains it.

How the joining works, and the rules that follow from it:

- The `js/app/` files are not ES modules. The build joins them in file-name order inside one `(function() { ... })();`, so they share one scope exactly as the old single `07-app.js` did. A function or `var` in one file is visible in every other file; there are no imports or exports. Order matters only for code that runs at load time (top-level statements run in file order); function declarations are hoisted across all files.
- The other `js/` files are joined, in order, as plain scripts. They talk to each other and to the app through `window.*` (for example `window.NS_I18N`).
- `css/` files are joined in file-name order, so file order is the cascade. Put a new rule in the file for its feature; if it must win over a later file, put it in a later file.
- New file: give it a number that puts it in the right place and a header comment. To split a big file, cut only between top-level statements (JS) or between rules (CSS).
- Minifying: JS with esbuild at target ES2018 (what the code already uses, so no newer syntax reaches older phones). CSS gets whitespace and comments removed only: colours stay exactly as written, because dark mode and accent colours are computed at run time from the stylesheet's rules.
- Releases: asset names carry a content hash and the service worker's cache name follows them, so there is no `?v=` number or `ASSET_V` to raise any more.

Phone shells: `android/app/src/main/assets/` and `ios/Notesino/www/` are generated from `dist/` and are not in git. `android/build.sh` and `ios/sync-web-assets.sh` run the build and copy it. `edupage-relay/` is separate and has no build.
