/* Compiles and runs tests/android/CalcEngineTest.java against the Android widget's CalcEngine (skips without a JDK). */
const { execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
try { execFileSync('javac', ['-version'], { stdio: 'ignore' }); } catch (e) { console.log('no JDK here: skipped'); process.exit(0); }
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'calcj-')), root = path.resolve(__dirname, '../..');
execFileSync('javac', ['-encoding', 'UTF-8', '-d', out, path.join(root, 'android/app/src/main/java/com/notesino/app/CalcEngine.java'), path.join(root, 'tests/android/CalcEngineTest.java')], { stdio: ['ignore', 'ignore', 'inherit'] });
const r = execFileSync('java', ['-cp', out, 'CalcEngineTest'], { encoding: 'utf8' }); console.log(r.trim());
if (!/ok \(/.test(r)) process.exit(1);
