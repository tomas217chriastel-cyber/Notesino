// Notesino Timetable widget (Scriptable)
// -----------------------------------------------------------------
// Shows today's current/next lesson on an iOS 16+ Lock Screen (or a
// Home Screen widget). It reads the timetable your Notesino relay keeps
// up to date in the cloud -- no EduPage password is stored in this
// script or on this device, only a device token.
//
// SETUP (do this once):
//   1. Install the free "Scriptable" app from the App Store.
//   2. Open it, tap "+", paste this whole file in, and rename the
//      script to "Notesino Timetable" (top of the editor).
//   3. In the Notesino app: Timetable -> menu -> "EduPage account..." ->
//      "Copy widget code". Then tap the play button in Scriptable and
//      paste that code when it asks.
//   4. Long-press your Lock Screen -> Customize -> tap a widget slot
//      -> Add Widget -> Scriptable -> pick the rectangular widget ->
//      in its widget settings choose this script as the "Script".
// -----------------------------------------------------------------

const KEY_CODE = "notesino_widget_code";

function readCode() {
  if (!Keychain.contains(KEY_CODE)) return null;
  try {
    const raw = Keychain.get(KEY_CODE);
    const obj = JSON.parse(atob(raw));
    if (obj && obj.r && obj.t) return { relay: String(obj.r).replace(/\/+$/, ""), token: String(obj.t) };
  } catch (e) {}
  return null;
}

async function runSetup() {
  const alert = new Alert();
  alert.title = "Paste widget code";
  alert.message = "In Notesino: Timetable menu -> EduPage account -> Copy widget code.";
  alert.addTextField("Widget code");
  alert.addAction("Save");
  alert.addCancelAction("Cancel");
  const idx = await alert.presentAlert();
  if (idx === -1) throw new Error("Setup cancelled.");
  const code = alert.textFieldValue(0).trim();
  try {
    const obj = JSON.parse(atob(code));
    if (!obj.r || !obj.t) throw new Error("bad");
  } catch (e) {
    throw new Error("That is not a valid widget code. Copy it again from Notesino.");
  }
  Keychain.set(KEY_CODE, code);
}

async function ensureSetup() {
  if (readCode()) {
    if (config.runsInWidget) return;
    const again = new Alert();
    again.title = "Already set up";
    again.message = "Paste a new widget code?";
    again.addAction("Paste new code");
    again.addCancelAction("Keep current");
    const idx = await again.presentAlert();
    if (idx === 0) await runSetup();
    return;
  }
  if (config.runsInWidget) {
    throw new Error("Open this script in Scriptable and run it once to paste your widget code.");
  }
  await runSetup();
}

function isoDate(d) {
  const p = n => (n < 10 ? "0" + n : "" + n);
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}

function parseHHMM(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec((s || "").trim());
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

async function fetchTodaysLessons() {
  const conn = readCode();
  const req = new Request(conn.relay + "/timetable");
  req.headers = { "Authorization": "Bearer " + conn.token };
  req.timeoutInterval = 20;
  const json = await req.loadJSON();
  if (!json || json.ok === false) {
    const step = json && json.step ? json.step + ": " : "";
    throw new Error(step + ((json && json.error) || "could not load the timetable"));
  }
  if (json.pending) throw new Error("Your timetable is still being fetched for the first time.");
  const today = isoDate(new Date());
  return (json.days && json.days[today]) || [];
}

function pickLesson(lessons) {
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  let current = null;
  let next = null;
  for (const l of lessons) {
    const s = parseHHMM(l.start);
    const e = parseHHMM(l.end);
    if (s === null || e === null || l.cancelled) continue;
    if (nowMin >= s && nowMin < e) { current = l; }
    if (s > nowMin && (!next || s < parseHHMM(next.start))) next = l;
  }
  return { current, next };
}

function label(l) { return l.short || l.subject || "Lesson"; }

async function buildWidget() {
  const widget = new ListWidget();
  widget.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  const isInline = config.widgetFamily === "accessoryInline";

  try {
    await ensureSetup();
    const lessons = await fetchTodaysLessons();
    const { current, next } = pickLesson(lessons);
    const shown = current || next;

    if (isInline) {
      widget.addText(
        current ? ("Now: " + label(current))
        : next ? ("Next: " + label(next) + " " + next.start)
        : "No more lessons today"
      );
    } else if (shown) {
      const head = widget.addText(current ? "NOW" : "NEXT");
      head.font = Font.boldSystemFont(11);
      head.textColor = Color.gray();

      const subj = widget.addText(shown.subject || label(shown));
      subj.font = Font.semiboldSystemFont(16);
      subj.minimumScaleFactor = 0.6;
      subj.lineLimit = 1;

      const bits = [];
      bits.push(current ? ("until " + current.end) : ("at " + next.start));
      if (shown.room) bits.push(shown.room);
      const detail = widget.addText(bits.join(" · "));
      detail.font = Font.systemFont(12);
      detail.textColor = Color.gray();
      detail.lineLimit = 1;
    } else {
      const done = widget.addText("No more lessons today");
      done.font = Font.systemFont(13);
    }
  } catch (err) {
    const errText = widget.addText("⚠️ " + err.message);
    errText.font = Font.systemFont(11);
    errText.textColor = Color.red();
    errText.lineLimit = 3;
  }

  return widget;
}

const widget = await buildWidget();
if (config.runsInWidget || config.widgetFamily) {
  Script.setWidget(widget);
} else if (typeof widget.presentAccessoryRectangular === "function") {
  await widget.presentAccessoryRectangular();
} else {
  await widget.presentMedium();
}
Script.complete();
