/* Runs every test in tests/web and tests/relay, one after the other, against a small static server for the built app (dist/).
   It builds first (npm run build in the repository root; set SKIP_BUILD=1 to test the dist/ that is already there).
   Usage:  node tests/run.cjs            (all)       node tests/run.cjs calc    (only files whose name contains "calc") */
const http = require('http'), fs = require('fs'), path = require('path'), { spawn, spawnSync } = require('child_process');
const REPO = path.resolve(__dirname, '..'), ROOT = path.join(REPO, 'dist'), want = process.argv[2] || '';
if (!process.env.SKIP_BUILD) {
  const r = spawnSync('npm', ['run', 'build'], { cwd: REPO, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) { console.log('Build failed'); process.exit(1); }
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]), f = path.join(ROOT, u.endsWith('/') ? u + 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
server.listen(0, '127.0.0.1', () => {
  const BASE = 'http://127.0.0.1:' + server.address().port, failed = [];
  const files = ['web', 'relay'].flatMap(d => fs.readdirSync(path.join(__dirname, d)).filter(n => n.endsWith('.cjs') && !/^fake_/.test(n) && n.includes(want)).map(n => path.join(__dirname, d, n)));
  let done = 0;
  const next = () => {
    if (done >= files.length) { server.close(); console.log('\n' + (files.length - failed.length) + '/' + files.length + ' passed' + (failed.length ? '; FAILED: ' + failed.join(', ') : '')); process.exit(failed.length ? 1 : 0); }
    const f = files[done++], name = path.relative(__dirname, f), t = Date.now();
    /* spawn, not spawnSync: this process also serves the pages, so it must stay free */
    const ch = spawn('node', [f], { env: Object.assign({}, process.env, { BASE }) });
    let out = '', err = ''; ch.stdout.on('data', d => out += d); ch.stderr.on('data', d => err += d);
    const timer = setTimeout(() => ch.kill('SIGKILL'), 240000);
    ch.on('close', code => {
      clearTimeout(timer); const ok = code === 0; if (!ok) failed.push(name);
      console.log((ok ? 'PASS ' : 'FAIL ') + name + '  (' + Math.round((Date.now() - t) / 100) / 10 + 's)');
      if (!ok) console.log(out.split('\n').slice(-12).join('\n') + '\n' + err.split('\n').slice(-12).join('\n'));
      next();
    });
  };
  next();
});
