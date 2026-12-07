// Notesino widgets (Scriptable)
// -----------------------------------------------------------------
// One script, three widgets. Put the word below in the widget's
// "Parameter" field to choose what it shows:
//
//   today      (default) the dashboard: lesson now / next, homework, reminders
//   reminders  only your upcoming reminders and homework
//   timetable  only when this lesson ends and what is next
//
// Works on the Lock Screen (rectangular, inline above the clock, small
// circle) and on the Home Screen (small, medium, large).
//
// SETUP (once):
//   1. Install the free "Scriptable" app from the App Store.
//   2. Open it, tap "+", paste this whole file in, and name the script
//      "Notesino" (top of the editor).
//   3. Easiest: in Notesino use Me -> Account -> Widgets -> "Copy widget
//      script" instead of this file: it already holds your code. Otherwise
//      tap "Copy widget code", run this script once (play button), paste it.
//   4. Lock Screen: long-press it -> Customize -> Lock Screen -> tap the
//      widget area -> Scriptable. Add one or more widgets, tap each and set
//      Script = Notesino, Parameter = today / reminders / timetable.
//      Home Screen: long-press -> + -> Scriptable -> same settings.
// No EduPage password is stored here, only a widget token you can revoke
// by signing out in Notesino.
// -----------------------------------------------------------------

const KEY_CODE = "notesino_widget_code";
// Filled in by Notesino's "Copy widget script" button, so nothing else needs setting up.
const PRESET_CODE = "";

function readCode() {
  const raw = Keychain.contains(KEY_CODE) ? Keychain.get(KEY_CODE) : PRESET_CODE;
  if (!raw) return null;
  try {
    const obj = JSON.parse(atob(raw));
    if (obj && obj.r && obj.t) return { relay: String(obj.r).replace(/\/+$/, ""), token: String(obj.t), kind: obj.k === "user" ? "user" : "edu" };
  } catch (e) {}
  return null;
}

async function runSetup() {
  const a = new Alert();
  a.title = "Paste widget code";
  a.message = "In Notesino: Me -> Account -> Widgets -> Copy widget code. Then paste it below.";
  a.addTextField("Widget code");
  a.addAction("Save");
  a.addCancelAction("Cancel");
  if ((await a.presentAlert()) === -1) throw new Error("Setup cancelled.");
  const code = a.textFieldValue(0).trim();
  try { const o = JSON.parse(atob(code)); if (!o.r || !o.t) throw 0; }
  catch (e) { throw new Error("That is not a valid widget code. Copy it again from Notesino."); }
  Keychain.set(KEY_CODE, code);
}

async function ensureSetup() {
  if (readCode()) return;
  if (config.runsInWidget) throw new Error("Open Scriptable and run Notesino once to paste your widget code.");
  await runSetup();
}

// Run from the play button: always say something, never just flash.
async function appMenu() {
  const ready = !!readCode();
  const a = new Alert();
  a.title = "Notesino widget";
  a.message = ready
    ? "Set up and ready. Add it on the Lock Screen or Home Screen: Script = Notesino, Parameter = today, reminders or timetable."
    : "Not set up yet. In Notesino open Me -> Account -> Widgets and tap Copy widget code, then paste it here.";
  if (ready) a.addAction("Show preview");
  a.addAction(ready ? "Paste a new widget code" : "Paste widget code");
  a.addCancelAction("Close");
  const i = await a.presentAlert();
  if (i === -1) return false;
  if (!ready || i === 1) { await runSetup(); }
  return true;
}
async function showError(msg) {
  const e = new Alert();
  e.title = "Notesino widget";
  e.message = msg;
  e.addAction("OK");
  await e.presentAlert();
}

// ----- data -----
function isoDate(d) { const p = n => (n < 10 ? "0" + n : "" + n); return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); }
function toMin(s) { const m = /^(\d{1,2}):(\d{2})$/.exec((s || "").trim()); return m ? +m[1] * 60 + +m[2] : null; }

async function load() {
  const c = readCode();
  if (c.kind === "user") {
    const req = new Request(c.relay + "/widget");
    req.headers = { Authorization: "Bearer " + c.token };
    req.timeoutInterval = 20;
    const j = await req.loadJSON();
    if (!j || j.ok === false) throw new Error((j && j.error) || "Could not load Notesino.");
    return j;
  }
  // older code (EduPage only): build the same shape from the timetable
  const req = new Request(c.relay + "/timetable");
  req.headers = { Authorization: "Bearer " + c.token };
  req.timeoutInterval = 20;
  const j = await req.loadJSON();
  if (!j || j.ok === false) throw new Error((j && j.error) || "Could not load the timetable.");
  const lessons = ((j.days && j.days[isoDate(new Date())]) || []).filter(l => !l.cancelled);
  const now = new Date(), nm = now.getHours() * 60 + now.getMinutes();
  const out = { now: null, next: null, after: null, homework: [], reminders: [], lessonsToday: lessons.length, eduOnly: true };
  const up = [];
  for (const l of lessons) {
    const s = toMin(l.start), e = toMin(l.end);
    if (s === null || e === null) continue;
    const x = { subject: l.subject || l.short, short: l.short || l.subject, room: l.room || "", start: l.start, end: l.end };
    if (nm >= s && nm < e) out.now = Object.assign(x, { minutesLeft: e - nm });
    else if (s > nm) up.push(x);
  }
  out.next = up[0] || null; out.after = up[1] || null;
  return out;
}

// ----- drawing helpers -----
const PURPLE = new Color("#7c3aed");
function text(stack, s, font, opts) {
  const t = stack.addText(s);
  t.font = font;
  t.lineLimit = (opts && opts.lines) || 1;
  t.minimumScaleFactor = 0.7;
  if (opts && opts.color) t.textColor = opts.color;
  if (opts && opts.opacity !== undefined) t.textOpacity = opts.opacity;
  return t;
}
function nextLine(d) {
  if (d.now) return "Ends " + d.now.end + " · next " + (d.next ? d.next.short + " " + d.next.start : "free");
  if (d.next) return "Next " + d.next.short + " " + d.next.start + (d.next.room ? " · " + d.next.room : "");
  if (d.nextDay) return d.nextDay.day + " " + d.nextDay.short + " " + d.nextDay.start;
  return "No more lessons today";
}
/* the day as a list: "2  MAT  8:55  · 12"; today's lessons, or the next school day's once school is over */
function lessonList(w, d, maxRows, ink, muted) {
  let lessons = (d.today || []).filter(l => !l.done);
  let title = lessons.length ? "Today" : "";
  if (!lessons.length && d.upcoming && d.upcoming.lessons && d.upcoming.lessons.length) { lessons = d.upcoming.lessons; title = d.upcoming.tomorrow ? "Tomorrow" : d.upcoming.day; }
  if (!lessons.length) return 0;
  text(w, title.toUpperCase(), Font.boldSystemFont(10), { color: muted });
  lessons.slice(0, maxRows).forEach(l => {
    const row = w.addStack(); row.centerAlignContent(); row.spacing = 6;
    const num = row.addText(l.p != null ? String(l.p) : "•"); num.font = Font.boldRoundedSystemFont(11); num.textColor = PURPLE;
    const name = row.addText(l.short || l.subject); name.font = l.now ? Font.boldSystemFont(13) : Font.semiboldSystemFont(13); name.textColor = ink; name.lineLimit = 1;
    row.addSpacer();
    const t = row.addText(l.start + (l.room ? "  " + l.room : "")); t.font = Font.systemFont(11); t.textColor = muted; t.lineLimit = 1;
  });
  return Math.min(lessons.length, maxRows);
}
function reminderLine(r) { return (r.today ? r.time : r.day + " " + r.time) + "  " + r.title; }

// ----- widgets -----
function buildToday(w, d, fam) {
  if (fam === "accessoryInline") { w.addText(d.now ? d.now.short + " ends " + d.now.end + (d.next ? " · " + d.next.short + " " + d.next.start : "") : nextLine(d)); return; }
  if (fam === "accessoryCircular") {
    const s = w.addStack(); s.layoutVertically(); s.centerAlignContent();
    if (d.now) { text(s, String(d.now.minutesLeft), Font.boldRoundedSystemFont(20)); text(s, "min", Font.systemFont(10)); }
    else { text(s, String(d.homework.length), Font.boldRoundedSystemFont(20)); text(s, "HW", Font.systemFont(10)); }
    return;
  }
  if (fam === "accessoryRectangular") {
    if (d.now) {
      text(w, d.now.short + " · ends " + d.now.end, Font.boldSystemFont(14));
      text(w, d.next ? "Next " + d.next.short + " " + d.next.start : "Last lesson", Font.systemFont(12));
    } else text(w, nextLine(d), Font.boldSystemFont(14), { lines: 2 });
    const bits = [];
    if (d.homework.length) bits.push(d.homework.length + " homework");
    if (d.reminders[0]) bits.push(d.reminders[0].time + " " + d.reminders[0].title);
    if (bits.length) text(w, bits.join(" · "), Font.systemFont(11), { opacity: 0.85 });
    return;
  }
  // home screen
  w.backgroundGradient = (() => { const g = new LinearGradient(); g.colors = [new Color("#faf8ff"), new Color("#ebe4ff")]; g.locations = [0, 1]; return g; })();
  const ink = new Color("#241842"), muted = new Color("#6b6485");
  text(w, "TODAY", Font.boldSystemFont(10), { color: PURPLE });
  w.addSpacer(4);
  if (d.now) {
    text(w, d.now.subject, Font.boldSystemFont(fam === "small" ? 15 : 17), { color: ink });
    text(w, "ends " + d.now.end + " · " + d.now.minutesLeft + " min left", Font.systemFont(12), { color: muted });
  } else if (!((fam === "medium" || fam === "large") && ((d.today || []).some(l => !l.done) || (d.upcoming && d.upcoming.lessons && d.upcoming.lessons.length))) && d.hasTimetable !== false) text(w, nextLine(d), Font.boldSystemFont(14), { color: ink, lines: 2 });
  if (d.now && d.next) text(w, "Next " + d.next.short + " " + d.next.start, Font.systemFont(12), { color: muted });
  if (d.hasTimetable === false && !d.eduOnly) text(w, "No timetable yet: in Notesino connect EduPage, then copy the widget script again.", Font.systemFont(11), { color: muted, lines: 3 });
  w.addSpacer(6);
  if (fam === "medium" || fam === "large") { lessonList(w, d, fam === "large" ? 8 : 3, ink, muted); w.addSpacer(4); }
  const rows = fam === "large" ? 4 : fam === "medium" ? 1 : 1;
  d.homework.slice(0, fam === "small" ? 1 : 2).forEach(h => text(w, "HW · " + h.title, Font.semiboldSystemFont(12), { color: PURPLE }));
  d.reminders.slice(0, rows).forEach(r => text(w, reminderLine(r), Font.systemFont(12), { color: ink }));
  w.addSpacer();
}

function buildReminders(w, d, fam) {
  const items = d.reminders;
  if (d.eduOnly) { text(w, "Copy a new widget code in Notesino (Me -> Account -> Widgets) to see reminders.", Font.systemFont(11), { lines: 3 }); return; }
  if (fam === "accessoryInline") { w.addText(items[0] ? items[0].time + " " + items[0].title : "No reminders"); return; }
  if (fam === "accessoryCircular") {
    const left = items.filter(r => r.today).length;
    const s = w.addStack(); s.layoutVertically(); s.centerAlignContent();
    text(s, String(left), Font.boldRoundedSystemFont(20)); text(s, "today", Font.systemFont(9));
    return;
  }
  if (fam === "accessoryRectangular") {
    if (!items.length && !d.homework.length) { text(w, "No reminders", Font.boldSystemFont(14)); return; }
    items.slice(0, d.homework.length ? 2 : 3).forEach((r, i) => text(w, reminderLine(r), i === 0 ? Font.boldSystemFont(13) : Font.systemFont(12)));
    if (d.homework.length) text(w, "HW · " + d.homework[0].title, Font.systemFont(12));
    return;
  }
  w.backgroundGradient = (() => { const g = new LinearGradient(); g.colors = [new Color("#faf8ff"), new Color("#f3e8ff")]; g.locations = [0, 1]; return g; })();
  const ink = new Color("#241842");
  text(w, "REMINDERS", Font.boldSystemFont(10), { color: PURPLE });
  w.addSpacer(4);
  const n = fam === "large" ? 9 : fam === "medium" ? 4 : 3;
  if (!items.length) text(w, "Nothing coming up", Font.systemFont(13), { color: ink });
  items.slice(0, n).forEach(r => text(w, reminderLine(r) + (r.repeats ? " ↻" : ""), Font.systemFont(13), { color: ink }));
  if (fam !== "small") d.homework.slice(0, fam === "large" ? 4 : 1).forEach(h => text(w, "HW · " + h.title + " · " + h.dueDay, Font.semiboldSystemFont(12), { color: PURPLE }));
  w.addSpacer();
}

function buildTimetable(w, d, fam) {
  if (fam === "accessoryInline") { w.addText(d.now ? "Ends " + d.now.end + (d.next ? " · Next " + d.next.short + " " + d.next.start : "") : nextLine(d)); return; }
  if (fam === "accessoryCircular") {
    const s = w.addStack(); s.layoutVertically(); s.centerAlignContent();
    if (d.now) { text(s, String(d.now.minutesLeft), Font.boldRoundedSystemFont(20)); text(s, "min", Font.systemFont(10)); }
    else text(s, d.next ? d.next.start : "–", Font.boldRoundedSystemFont(14));
    return;
  }
  if (fam === "small" || fam === "medium" || fam === "large") {
    w.backgroundGradient = (() => { const g = new LinearGradient(); g.colors = [new Color("#faf8ff"), new Color("#ebe4ff")]; g.locations = [0, 1]; return g; })();
    const ink = new Color("#241842"), muted = new Color("#6b6485");
    text(w, "TIMETABLE", Font.boldSystemFont(10), { color: PURPLE });
    w.addSpacer(4);
    if (d.now) text(w, d.now.short + " · ends " + d.now.end, Font.boldSystemFont(14), { color: ink });
    if (!lessonList(w, d, fam === "large" ? 10 : fam === "medium" ? 4 : 3, ink, muted)) text(w, d.hasTimetable === false ? "No timetable yet. Connect EduPage in Notesino." : "No lessons this week", Font.systemFont(12), { color: muted, lines: 3 });
    w.addSpacer();
    return;
  }
  if (d.now) text(w, "Ends " + d.now.end, Font.boldSystemFont(14));
  text(w, d.next ? "Next: " + d.next.short + " " + d.next.start + (d.next.room ? " · " + d.next.room : "") : (d.now ? "Last lesson today" : nextLine(d)), d.now ? Font.systemFont(12) : Font.boldSystemFont(14), { lines: 2 });
}

async function buildWidget() {
  const w = new ListWidget();
  w.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1000);
  const fam = config.widgetFamily || "medium";
  const kind = String(args.widgetParameter || "today").trim().toLowerCase();
  try {
    if (!config.runsInWidget) {
      if (!(await appMenu())) return null;
    } else await ensureSetup();
    const d = await load();
    if (kind.startsWith("rem")) buildReminders(w, d, fam);
    else if (kind.startsWith("time") || kind === "tt") buildTimetable(w, d, fam);
    else buildToday(w, d, fam);
  } catch (err) {
    if (!config.runsInWidget) { await showError(err.message); return null; }
    const t = w.addText("⚠︎ " + err.message);
    t.font = Font.systemFont(11);
    t.lineLimit = 3;
  }
  return w;
}

const widget = await buildWidget();
if (config.runsInWidget) Script.setWidget(widget);
else if (widget) await widget.presentMedium();
Script.complete();
