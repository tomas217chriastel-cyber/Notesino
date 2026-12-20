/* Orbit's build. The app is plain browser scripts that share globals (window.*) and, for the big app script, one
   function scope, so this does not use Vite's module bundling. It joins the source files in a fixed order, minifies
   them with esbuild and writes dist/:

     dist/index.html                 index.html with the three asset links pointed at the hashed files
     dist/assets/boot-<hash>.js      js/01..03: language, clean start, theme (run in <head>, before first paint)
     dist/assets/app-<hash>.js       js/04..06, the app (every js/app/*.js inside one function), js/08..10
     dist/assets/app-<hash>.css      every css/*.css, in file-name order
     dist/service-worker.js          with the hashed files in its offline list and a cache name that follows them
     + manifest.json, privacy.html, parent.html, icons/, admin/, scriptable-widget/ copied as they are

   `npm run dev` serves the same joined files, unminified, from memory and reloads the page when a source changes.
   The phone shells copy dist/ (android/build.sh, ios/sync-web-assets.sh). */
import { defineConfig } from 'vite';
import { transform } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(ROOT, 'dist');

const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const list = (dir, ext) => fs.readdirSync(path.join(ROOT, dir)).filter((n) => n.endsWith(ext)).sort().map((n) => dir + '/' + n);

/* The big app script: its parts were one file wrapped in (function() { ... })(), and still share that one scope. */
const APP = () => '(function() {\n' + list('js/app', '.js').map(read).join('') + '})();\n';

/* Classic scripts joined in the order index.html used to load them. ";" between files so one file's last line can
   never run into the next file's first. */
const BUNDLES = {
  boot: () => ['js/01-language.js', 'js/02-clean-start.js', 'js/03-theme-boot.js'].map(read).join('\n;\n'),
  app: () => [read('js/04-icons.js'), read('js/05-date-parser.js'), read('js/06-error-banner.js'), read('js/06-calculator.js'),
    APP(), read('js/08-reminders.js'), read('js/09-colour-picker.js'), read('js/10-i18n-sk.js')].join('\n;\n'),
  css: () => list('css', '.css').map(read).join(''),
};

/* Copied into dist/ unchanged (what GitHub Pages served from the repository root before the build existed). */
const STATIC = ['manifest.json', 'privacy.html', 'parent.html', 'icons', 'admin', 'scriptable-widget'];

/* Source index.html links assets/boot.js, assets/app.css and assets/app.js (marked data-orbit); the build swaps in
   the hashed names. */
const linkAssets = (html, names) => html.replace(/ data-orbit="(boot|app|css)"/g, '')
  .replace('assets/boot.js', names.boot).replace('assets/app.css', names.css).replace('assets/app.js', names.app);

/* CSS: drops comments and the whitespace between rules and declarations, but copies every selector and every
   declaration value byte for byte. Dark mode and accent colours are computed at run time from the stylesheet's
   rules (js/app/29, js/app/35), and the browser keeps values that contain var() exactly as written, so even
   "rgba(var(--ink-rgb), .5)" must keep its space. A general CSS minifier would change those. */
function minifyCss(css) {
  let out = '', i = 0, start = 0;
  const stack = [];                 // per open block: true = holds declarations, false = holds rules
  const decls = () => stack.length > 0 && stack[stack.length - 1];
  const skipComment = (j) => { const e = css.indexOf('*/', j + 2); return e < 0 ? css.length : e + 2; };
  const skipString = (j) => { const q = css[j]; j++; while (j < css.length && css[j] !== q) j += css[j] === '\\' ? 2 : 1; return j + 1; };
  /* Reads up to (not including) one of the stop characters at bracket depth 0, keeping strings and comments as
     they are; returns the end index. */
  const scan = (j, stops) => {
    let depth = 0;
    while (j < css.length) {
      const c = css[j];
      if (c === '/' && css[j + 1] === '*') { j = skipComment(j); continue; }
      if (c === '"' || c === "'") { j = skipString(j); continue; }
      if (c === '(' || c === '[') depth++; else if (c === ')' || c === ']') depth--;
      else if (depth === 0 && stops.includes(c)) return j;
      j++;
    }
    return j;
  };
  const stripComments = (t) => { let r = '', j = 0; while (j < t.length) { if (t[j] === '/' && t[j + 1] === '*') { j = skipComment(j); r += ' '; continue; } if (t[j] === '"' || t[j] === "'") { const e = skipString(j); r += t.slice(j, e); j = e; continue; } r += t[j++]; } return r; };
  while (i < css.length) {
    const c = css[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && css[i + 1] === '*') { i = skipComment(i); continue; }
    if (c === '}') { out += '}'; stack.pop(); i++; continue; }
    if (c === ';') { i++; continue; }
    if (decls()) {
      /* a declaration: "name: value" up to ; or } (a nested rule would contain {, kept as a rule instead) */
      const end = scan(i, ';{}');
      if (css[end] === '{') { start = i; }
      else {
        const text = css.slice(i, end), colon = text.indexOf(':');
        const name = stripComments(text.slice(0, colon)).trim();
        out += (out.endsWith('{') ? '' : ';') + name + ':' + text.slice(colon + 1).replace(/^\s+|\s+$/g, '');
        i = end; continue;
      }
    }
    /* a rule or at-rule: prelude up to { (block) or ; (statement such as @import) */
    const end = scan(i, '{;}');
    const prelude = stripComments(css.slice(i, end)).replace(/\s+/g, ' ').trim();
    if (css[end] === '{') {
      out += prelude + '{';
      stack.push(!/^@(media|supports|layer|container|document|scope|starting-style|keyframes|-webkit-keyframes)\b/i.test(prelude));
      i = end + 1;
    } else { out += prelude + ';'; i = end + 1; }
  }
  return out;
}

/* JS: esbuild at target ES2018 (what the source already uses), so minifying never adds newer syntax for older
   phones. */
async function minify(kind, code) {
  if (kind === 'css') return minifyCss(code);
  const r = await transform(code, { loader: 'js', minify: true, target: 'es2018', legalComments: 'none' });
  return r.code;
}

function orbit() {
  return {
    name: 'orbit',
    resolveId(id) { if (id === 'virtual:orbit-empty') return '\0orbit-empty'; },
    load(id) { if (id === '\0orbit-empty') return 'export {}'; },
    generateBundle(_, bundle) { for (const k of Object.keys(bundle)) delete bundle[k]; },
    configureServer(server) {
      const types = { boot: 'text/javascript', app: 'text/javascript', css: 'text/css' };
      const routes = { '/assets/boot.js': 'boot', '/assets/app.js': 'app', '/assets/app.css': 'css' };
      server.middlewares.use((req, res, next) => {
        const kind = routes[(req.url || '').split('?')[0]];
        if (!kind) return next();
        res.setHeader('Content-Type', types[kind] + '; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(BUNDLES[kind]());
      });
      server.watcher.add([path.join(ROOT, 'js'), path.join(ROOT, 'css')]);
      server.watcher.on('change', (f) => { if (/[\\/](js|css)[\\/]/.test(f)) server.ws.send({ type: 'full-reload' }); });
    },
    async writeBundle() {
      const names = {}, hashes = [];
      fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
      for (const kind of ['boot', 'app', 'css']) {
        const code = await minify(kind, BUNDLES[kind]());
        const hash = crypto.createHash('sha256').update(code).digest('hex').slice(0, 10);
        names[kind] = 'assets/' + (kind === 'css' ? 'app' : kind) + '-' + hash + (kind === 'css' ? '.css' : '.js');
        fs.writeFileSync(path.join(OUT, names[kind]), code);
        hashes.push(hash);
      }
      fs.writeFileSync(path.join(OUT, 'index.html'), linkAssets(read('index.html'), names));
      const build = crypto.createHash('sha256').update(hashes.join('')).digest('hex').slice(0, 10);
      const sw = read('service-worker.js').replace('__ORBIT_BUILD__', build)
        .replace('/*ORBIT_ASSETS*/', [names.boot, names.app, names.css].map((n) => "'" + n + "', ").join(''));
      fs.writeFileSync(path.join(OUT, 'service-worker.js'), sw);
      for (const f of STATIC) fs.cpSync(path.join(ROOT, f), path.join(OUT, f), { recursive: true });
    },
  };
}

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [orbit()],
  server: { port: 5173 },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    /* Rollup needs an entry; this one is empty and its output is deleted. The real files come from writeBundle. */
    rollupOptions: { input: { orbit: 'virtual:orbit-empty' }, onwarn(w, warn) { if (w.code !== 'EMPTY_BUNDLE') warn(w); } },
  },
  optimizeDeps: { entries: [] },
});
