/* Compiles and runs tests/android/WidgetNowTest.java against the Orbit widget's WidgetNow (skips without a JDK). */
const { execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
try { execFileSync('javac', ['-version'], { stdio: 'ignore' }); } catch (e) { console.log('no JDK here: skipped'); process.exit(0); }
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'wnow-')), root = path.resolve(__dirname, '../..');
execFileSync('javac', ['-encoding', 'UTF-8', '-d', out, path.join(root, 'android/app/src/main/java/com/notesino/app/WidgetNow.java'), path.join(root, 'tests/android/WidgetNowTest.java')], { stdio: ['ignore', 'ignore', 'inherit'] });
const r = execFileSync('java', ['-cp', out, 'com.notesino.app.WidgetNowTest'], { encoding: 'utf8' }); console.log(r.trim());
if (!/widget now ok/.test(r)) process.exit(1);
