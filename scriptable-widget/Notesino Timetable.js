// Orbit widget (Scriptable)
// -----------------------------------------------------------------
// One widget for everything. Add a Scriptable widget, choose Script =
// Orbit and leave Parameter empty: it fills itself for its size.
//
//   Lock Screen   the lesson now (with a countdown) or next, and the most
//                 urgent thing: a test tomorrow, homework, lunch
//   Small         the lesson now or next, and one thing to know
//   Medium        the lesson now or next, plus lunch, homework, the next test
//   Large         the lesson now or next, today's lessons, lunch, homework,
//                 the next test, a reminder and the calculator's last answer
//
// Tapping it opens Orbit. Widgets set up earlier with a Parameter
// (timetable, next, timeleft, ...) keep working.
//
// Set up:
//   1. Install the free "Scriptable" app from the App Store.
//   2. In Orbit: Me -> Account -> Widgets -> "Copy widget script".
//      In Scriptable tap "+", paste, name it "Orbit".
//   3. Add a Scriptable widget, set Script = Orbit. No Parameter needed.
// No EduPage password is stored here, only a widget token you can revoke
// by signing out in Orbit.
// -----------------------------------------------------------------

const KEY_CODE = "notesino_widget_code";
// Filled in by Notesino's "Copy widget script" button, so nothing else needs setting up.
const PRESET_CODE = "";
const CACHE_FILE = "notesino-widget-cache.json";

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
  a.message = "In Orbit: Me -> Account -> Widgets -> Copy widget code. Then paste it below.";
  a.addTextField("Widget code");
  a.addAction("Save");
  a.addCancelAction("Cancel");
  if ((await a.presentAlert()) === -1) throw new Error("Setup cancelled.");
  const code = a.textFieldValue(0).trim();
  try { const o = JSON.parse(atob(code)); if (!o.r || !o.t) throw 0; }
  catch (e) { throw new Error("That is not a valid widget code. Copy it again from Orbit."); }
  Keychain.set(KEY_CODE, code);
}

async function ensureSetup() {
  if (readCode()) return;
  if (config.runsInWidget) throw new Error("Open Scriptable and run Orbit once to paste your widget code.");
  await runSetup();
}

// Run from the play button: always say something, never just flash.
async function appMenu() {
  const ready = !!readCode();
  const a = new Alert();
  a.title = "Orbit widget";
  a.message = ready
    ? "Set up and ready. Add a Scriptable widget and choose Script = Orbit. No Parameter needed: it fills itself for its size."
    : "Not set up yet. In Orbit open Me -> Account -> Widgets and tap Copy widget code, then paste it here.";
  if (ready) { a.addAction("Preview: large"); a.addAction("Preview: medium"); a.addAction("Preview: small"); }
  a.addAction(ready ? "Paste a new widget code" : "Paste widget code");
  a.addCancelAction("Close");
  const i = await a.presentAlert();
  if (i === -1) return null;
  if (!ready || i === 3) { await runSetup(); return { kind: "orbit", fam: "medium" }; }
  return [{ kind: "orbit", fam: "large" }, { kind: "orbit", fam: "medium" }, { kind: "orbit", fam: "small" }][i];
}
async function showError(msg) {
  const e = new Alert();
  e.title = "Orbit widget";
  e.message = msg;
  e.addAction("OK");
  await e.presentAlert();
}

// ----- data -----
function pad2(n) { return n < 10 ? "0" + n : "" + n; }
function isoDate(d) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
function toMin(s) { const m = /^(\d{1,2}):(\d{2})$/.exec((s || "").trim()); return m ? +m[1] * 60 + +m[2] : null; }
function atMin(day, min) { const d = new Date(day); d.setHours(0, 0, 0, 0); d.setMinutes(min); return d; }
function mondayOf(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }

function cachePath() { const fm = FileManager.local(); return fm.joinPath(fm.documentsDirectory(), CACHE_FILE); }
function saveCache(d) { try { FileManager.local().writeString(cachePath(), JSON.stringify(d)); } catch (e) {} }
function readCache() { try { const fm = FileManager.local(), p = cachePath(); if (fm.fileExists(p)) return JSON.parse(fm.readString(p)); } catch (e) {} return null; }

async function load() {
  const c = readCode();
  try {
    let j;
    if (c.kind === "user") {
      const req = new Request(c.relay + "/widget");
      req.headers = { Authorization: "Bearer " + c.token };
      req.timeoutInterval = 20;
      j = await req.loadJSON();
      if (!j || j.ok === false) throw new Error((j && j.error) || "Could not load Orbit.");
    } else j = await loadEduOnly(c);
    saveCache(j);
    return j;
  } catch (err) {
    // no network: draw from the last copy (the timetable is in it)
    const cached = readCache();
    if (cached) { cached.stale = true; return cached; }
    throw err;
  }
}
// older code (EduPage only): build the same shape from the timetable
async function loadEduOnly(c) {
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

// ----- the timetable from the app (week A / B, colours, rooms, teachers) -----
function letterFor(snap, date) {
  if (!snap || !snap.rot) return "A";
  return (snap.letters && snap.letters[isoDate(mondayOf(date))]) || "A";
}
function gridFor(snap, letter) { return (snap.weeks && (snap.weeks[letter] || snap.weeks.A)) || []; }
// lessons of one day: [{p, start, end, s, n, r, t, c, x}]
function lessonsOn(snap, date) {
  if (!snap || !snap.periods) return null;
  const dIdx = (date.getDay() + 6) % 7;
  if (dIdx >= (snap.days || []).length) return [];
  const row = gridFor(snap, letterFor(snap, date))[dIdx] || [];
  const out = [];
  row.forEach((cell, pIdx) => {
    if (!cell) return;
    const per = snap.periods[pIdx] || {}, last = snap.periods[Math.min(snap.periods.length - 1, pIdx + (cell.sp || 1) - 1)] || per;
    out.push(Object.assign({ p: per.n, start: per.s, end: last.e }, cell));
  });
  return out;
}
// what is happening now, from the app's timetable (works offline)
function situation(d, now) {
  const snap = d.snap, today = lessonsOn(snap, now);
  const nm = now.getHours() * 60 + now.getMinutes();
  if (!today) return { now: d.now ? { s: d.now.short, n: d.now.subject, r: d.now.room, end: d.now.end, start: "" } : null, next: d.next ? { s: d.next.short, n: d.next.subject, r: d.next.room, start: d.next.start } : null, live: false };
  let cur = null, next = null;
  for (const l of today) {
    if (l.x) continue;
    const s = toMin(l.start), e = toMin(l.end);
    if (s === null || e === null) continue;
    if (nm >= s && nm < e) cur = l;
    else if (s > nm && !next) next = l;
  }
  let nextDay = null;
  if (!next) for (let i = 1; i <= 7 && !nextDay; i++) { const dd = new Date(now); dd.setDate(dd.getDate() + i); const ls = lessonsOn(snap, dd).filter(l => !l.x); if (ls.length) nextDay = { date: dd, lessons: ls }; }
  return { now: cur, next, today, nextDay, live: true };
}

// ----- colours and drawing helpers -----
const PURPLE = new Color("#7c3aed");
function hexRgb(h) { h = String(h || "").replace("#", "").trim(); if (h.length === 3) h = h.replace(/./g, "$&$&"); if (!/^[0-9a-f]{6}$/i.test(h)) return [124, 58, 237]; return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
function rgbHex(r) { return "#" + r.map(v => pad2(Math.max(0, Math.min(255, Math.round(v))).toString(16)).slice(-2)).join(""); }
function mix(a, b, t) { const x = hexRgb(a), y = hexRgb(b); return rgbHex(x.map((v, i) => v + (y[i] - v) * t)); }
function lum(h) { const [r, g, b] = hexRgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
function inkOn(h) { return lum(h) > 0.42 ? "#1b1433" : "#ffffff"; }
function theme(d) {
  const accent = (d.snap && d.snap.accent && /^#[0-9a-f]{6}$/i.test(d.snap.accent)) ? d.snap.accent : "#7c3aed";
  const dark = Device.isUsingDarkAppearance();
  return {
    accent, dark,
    bgTop: dark ? mix(accent, "#120d22", 0.82) : mix(accent, "#ffffff", 0.9),
    bgBottom: dark ? "#120d22" : "#ffffff",
    ink: dark ? "#f3efff" : "#241842",
    muted: dark ? "#b7aed6" : "#6b6485",
    card: dark ? "#ffffff14" : "#ffffffcc",
    accentInk: dark ? mix(accent, "#ffffff", 0.45) : mix(accent, "#000000", 0.25)
  };
}
function bg(w, th) { const g = new LinearGradient(); g.colors = [new Color(th.bgTop), new Color(th.bgBottom)]; g.locations = [0, 1]; w.backgroundGradient = g; }
function text(stack, s, font, opts) {
  const t = stack.addText(String(s));
  t.font = font;
  t.lineLimit = (opts && opts.lines) || 1;
  t.minimumScaleFactor = (opts && opts.shrink) || 0.7;
  if (opts && opts.color) t.textColor = typeof opts.color === "string" ? new Color(opts.color) : opts.color;
  if (opts && opts.opacity !== undefined) t.textOpacity = opts.opacity;
  return t;
}
// a dashboard-style header: coloured icon chip + small caps label
function header(w, th, symbol, label, right, fam) {
  if (fam === "small" && right) { label = label + " · " + right; right = ""; }
  const row = w.addStack(); row.centerAlignContent(); row.spacing = 6;
  const chip = row.addStack(); chip.size = new Size(22, 22); chip.cornerRadius = 7; chip.backgroundColor = new Color(th.accent); chip.centerAlignContent();
  const sym = SFSymbol.named(symbol); if (sym) { sym.applySemiboldWeight && sym.applySemiboldWeight(); const im = chip.addImage(sym.image); im.imageSize = new Size(13, 13); im.tintColor = new Color(inkOn(th.accent)); }
  text(row, label.toUpperCase(), Font.boldSystemFont(10), { color: th.muted });
  if (right) { row.addSpacer(); text(row, right, Font.semiboldSystemFont(10), { color: th.accentInk }); }
  w.addSpacer(6);
}
function hm(d) { return pad2(d.getHours()) + ":" + pad2(d.getMinutes()); }
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function dayLabel(date, now) { const a = isoDate(date), t = new Date(now); if (a === isoDate(t)) return "Today"; t.setDate(t.getDate() + 1); if (a === isoDate(t)) return "Tomorrow"; return DAY_NAMES[date.getDay()]; }
function nextLine(d) {
  if (d.now) return "Ends " + d.now.end + " · next " + (d.next ? d.next.short + " " + d.next.start : "free");
  if (d.next) return "Next " + d.next.short + " " + d.next.start + (d.next.room ? " · " + d.next.room : "");
  if (d.nextDay) return d.nextDay.day + " " + d.nextDay.short + " " + d.nextDay.start;
  return "No more lessons today";
}
function reminderLine(r) { return (r.today ? r.time : r.day + " " + r.time) + "  " + r.title; }
function widgetSize(fam) {
  const big = Device.screenSize().width >= 428, sm = Device.screenSize().width <= 375;
  const s = big ? 170 : sm ? 148 : 158, m = big ? 364 : sm ? 321 : 338, l = big ? 382 : sm ? 338 : 354;
  if (fam === "small") return new Size(s, s);
  if (fam === "medium") return new Size(m, s);
  if (fam === "extraLarge") return new Size(m * 2 + 20, l);
  return new Size(m, l);
}

// ----- the week as boxes, drawn like the app's timetable -----
function drawWeek(d, fam, opts) {
  const snap = d.snap, th = theme(d), now = new Date();
  let ref = new Date(now);
  // after the last school day of the week, show next week
  const wd = (now.getDay() + 6) % 7;
  if (opts.next || wd >= (snap.days || []).length) ref.setDate(ref.getDate() + 7);
  const monday = mondayOf(ref);
  const letter = opts.letter || letterFor(snap, ref);
  const grid = gridFor(snap, letter), periods = snap.periods || [], days = snap.days || [];
  // keep only the rows that have lessons somewhere
  let first = periods.length, last = -1;
  grid.forEach(row => (row || []).forEach((c, i) => { if (c) { first = Math.min(first, i); last = Math.max(last, i + (c.sp || 1) - 1); } }));
  if (last < 0) { first = 0; last = Math.max(0, periods.length - 1); }
  const rows = last - first + 1;
  const size = widgetSize(fam), W = size.width, H = size.height;
  const ctx = new DrawContext(); ctx.size = size; ctx.opaque = false; ctx.respectScreenScale = true;
  const P = 10, headH = fam === "medium" ? 16 : 22, dayH = fam === "medium" ? 13 : 17, timeW = fam === "medium" ? 22 : 34, gap = fam === "medium" ? 2 : 3;
  // header: week letter chip + dates
  const end = new Date(monday); end.setDate(monday.getDate() + days.length - 1);
  ctx.setFont(Font.boldSystemFont(fam === "medium" ? 10 : 12)); ctx.setTextColor(new Color(th.ink));
  ctx.drawTextInRect("Timetable", new Rect(P, P - 1, W / 2, headH));
  const chipW = snap.rot ? 54 : 0;
  if (snap.rot) {
    const chip = new Path(); chip.addRoundedRect(new Rect(W - P - chipW, P - 1, chipW, headH - 4), 7, 7);
    ctx.addPath(chip); ctx.setFillColor(new Color(th.accent)); ctx.fillPath();
    ctx.setFont(Font.boldSystemFont(fam === "medium" ? 9 : 10)); ctx.setTextColor(new Color(inkOn(th.accent))); ctx.setTextAlignedCenter();
    ctx.drawTextInRect("Week " + letter, new Rect(W - P - chipW, P + (fam === "medium" ? 1 : 2), chipW, headH));
  }
  ctx.setTextAlignedRight(); ctx.setFont(Font.mediumSystemFont(fam === "medium" ? 9 : 10)); ctx.setTextColor(new Color(th.muted));
  ctx.drawTextInRect(monday.getDate() + "." + (monday.getMonth() + 1) + ". – " + end.getDate() + "." + (end.getMonth() + 1) + ".", new Rect(W / 2, P + (fam === "medium" ? 1 : 2), W / 2 - P - chipW - 6, headH));
  ctx.setTextAlignedLeft();
  // grid geometry
  const gx = P + timeW, gy = P + headH + dayH, gw = W - gx - P, gh = H - gy - P;
  const colW = (gw - gap * (days.length - 1)) / days.length, rowH = (gh - gap * (rows - 1)) / rows;
  const todayKey = isoDate(now), nm = now.getHours() * 60 + now.getMinutes();
  // day headers
  days.forEach((name, i) => {
    const date = new Date(monday); date.setDate(monday.getDate() + i);
    const x = gx + i * (colW + gap), isToday = isoDate(date) === todayKey;
    if (isToday) { const pill = new Path(); pill.addRoundedRect(new Rect(x, P + headH - 2, colW, dayH), 6, 6); ctx.addPath(pill); ctx.setFillColor(new Color(th.accent)); ctx.fillPath(); }
    ctx.setTextAlignedCenter(); ctx.setFont(Font.boldSystemFont(fam === "medium" ? 8.5 : 10));
    ctx.setTextColor(new Color(isToday ? inkOn(th.accent) : th.muted));
    ctx.drawTextInRect(fam === "medium" ? String(name).slice(0, 2) : name + " " + date.getDate(), new Rect(x, P + headH - 1 + (fam === "medium" ? 1 : 2), colW, dayH));
  });
  // period numbers and times
  for (let r = 0; r < rows; r++) {
    const per = periods[first + r] || {}, y = gy + r * (rowH + gap);
    ctx.setTextAlignedLeft(); ctx.setTextColor(new Color(th.accentInk)); ctx.setFont(Font.boldRoundedSystemFont(fam === "medium" ? 8 : 10));
    ctx.drawTextInRect(String(per.n != null ? per.n : first + r + 1), new Rect(P, y + (rowH > 24 ? 2 : Math.max(0, rowH / 2 - 6)), timeW, 12));
    if (rowH >= 24 && fam !== "medium") { ctx.setTextColor(new Color(th.muted)); ctx.setFont(Font.systemFont(7.5)); ctx.drawTextInRect(per.s || "", new Rect(P, y + 13, timeW, 10)); }
  }
  // the boxes
  days.forEach((name, i) => {
    const date = new Date(monday); date.setDate(monday.getDate() + i);
    const isToday = isoDate(date) === todayKey, past = date < new Date(todayKey + "T00:00:00") ;
    const row = grid[i] || [];
    for (let r = 0; r < rows; r++) {
      const c = row[first + r];
      const x = gx + i * (colW + gap), y = gy + r * (rowH + gap);
      if (!c) {
        // a covered slot (part of a longer lesson) stays empty; free periods get a faint box
        const covered = row.some((o, k) => o && k < first + r && k + (o.sp || 1) > first + r);
        if (!covered) { const e = new Path(); e.addRoundedRect(new Rect(x, y, colW, rowH), 5, 5); ctx.addPath(e); ctx.setFillColor(new Color(th.dark ? "#ffffff" : "#241842", 0.05)); ctx.fillPath(); }
        continue;
      }
      const span = Math.min(c.sp || 1, rows - r), h = rowH * span + gap * (span - 1);
      const col = /^#[0-9a-f]{6}$/i.test(c.c || "") ? c.c : th.accent;
      const box = new Path(); box.addRoundedRect(new Rect(x, y, colW, h), 5, 5);
      ctx.addPath(box); ctx.setFillColor(new Color(col, c.x ? 0.45 : 1)); ctx.fillPath();
      if (past && !th.dark) { ctx.addPath(box); ctx.setFillColor(new Color("#ffffff", 0.45)); ctx.fillPath(); }
      // the lesson happening right now gets an outline
      const per = periods[first + r] || {}, lastPer = periods[first + r + span - 1] || per;
      if (isToday && nm >= toMin(per.s) && nm < toMin(lastPer.e)) { ctx.addPath(box); ctx.setStrokeColor(new Color(th.dark ? "#ffffff" : "#1b1433")); ctx.setLineWidth(2); ctx.strokePath(); }
      const ink = new Color(inkOn(col), c.x ? 0.6 : past && !th.dark ? 0.7 : 1);
      ctx.setTextColor(ink); ctx.setTextAlignedLeft();
      const fs = fam === "medium" ? 8.5 : Math.max(9, Math.min(12, h * 0.33));
      ctx.setFont(Font.boldSystemFont(fs));
      ctx.drawTextInRect((c.x ? "✕ " : "") + (c.s || c.n || ""), new Rect(x + 3, y + (h < 18 ? 1 : 2), colW - 5, fs + 3));
      let ty = y + fs + 3;
      if (c.r && h >= fs + 11) { ctx.setFont(Font.mediumSystemFont(7.5)); ctx.drawTextInRect(c.r, new Rect(x + 3, ty, colW - 5, 10)); ty += 9; }
      if (c.t && h >= ty - y + 10 && fam !== "medium") { ctx.setFont(Font.systemFont(7)); ctx.setTextColor(new Color(inkOn(col), 0.8)); ctx.drawTextInRect(shortTeacher(c.t), new Rect(x + 3, ty, colW - 5, 9)); }
    }
  });
  return ctx.getImage();
}
function shortTeacher(t) { const parts = String(t).replace(/,.*/, "").trim().split(/\s+/); return parts.length > 1 ? parts[0][0] + ". " + parts[parts.length - 1] : parts[0]; }

// ----- the widgets -----
function buildTimetable(w, d, fam, words) {
  const opts = { letter: /^(a|b)$/.test(words[1] || "") ? words[1].toUpperCase() : null, next: words[1] === "next" };
  const sit = d.snap ? situation(d, new Date()) : null;
  if (fam === "accessoryInline") { w.addText(sit && sit.now ? sit.now.s + " → " + sit.now.end + (sit.next ? " · " + sit.next.s + " " + sit.next.start : "") : sit && sit.next ? "Next " + sit.next.s + " " + sit.next.start : nextLine(d)); return; }
  if (fam === "accessoryCircular") {
    const s = w.addStack(); s.layoutVertically(); s.centerAlignContent();
    if (sit && sit.now) { const end = atMin(new Date(), toMin(sit.now.end)); text(s, sit.now.s, Font.boldSystemFont(11)); const dt = s.addDate(end); dt.applyTimerStyle(); dt.font = Font.boldRoundedSystemFont(12); dt.centerAlignText(); }
    else text(s, sit && sit.next ? sit.next.start : "–", Font.boldRoundedSystemFont(14));
    return;
  }
  if (fam === "accessoryRectangular") {
    // the Lock Screen is too small for the week: today's lessons in a strip
    if (!sit || !sit.live) { text(w, nextLine(d), Font.boldSystemFont(13), { lines: 2 }); return; }
    const showing = sit.today.filter(l => !l.x && toMin(l.end) > new Date().getHours() * 60 + new Date().getMinutes());
    const list = showing.length ? showing : (sit.nextDay ? sit.nextDay.lessons : []);
    const title = showing.length ? "Today" : sit.nextDay ? dayLabel(sit.nextDay.date, new Date()) : "No lessons";
    text(w, title + (d.snap.rot ? " · Week " + letterFor(d.snap, showing.length ? new Date() : (sit.nextDay ? sit.nextDay.date : new Date())) : ""), Font.boldSystemFont(11), { opacity: 0.85 });
    const t = x => String(x || "").replace(/^0/, "");
    const line = (ls) => ls.map(l => (l === sit.now ? "▸" : "") + (l.s || l.n) + " " + t(l.start)).join(" · ");
    text(w, line(list.slice(0, 2)), Font.semiboldSystemFont(13), { shrink: 0.8 });
    if (list.length > 2) text(w, line(list.slice(2, 4)) + (list.length > 4 ? " …" : ""), Font.systemFont(12), { opacity: 0.85, shrink: 0.8 });
    return;
  }
  if (!d.snap || !d.snap.weeks) { emptyCard(w, d, "Open Orbit once (signed in) so the widget gets your timetable."); return; }
  if (fam === "small") { buildDay(w, d, fam); return; }
  w.setPadding(0, 0, 0, 0);
  w.backgroundImage = drawWeek(d, fam, opts);
}
function buildDay(w, d, fam) {
  const th = theme(d); bg(w, th);
  const sit = situation(d, new Date());
  if (!sit.live) { header(w, th, "calendar", "Today"); text(w, nextLine(d), Font.boldSystemFont(14), { color: th.ink, lines: 3 }); return; }
  const nm = new Date().getHours() * 60 + new Date().getMinutes();
  let list = sit.today.filter(l => toMin(l.end) > nm), when = "Today", date = new Date();
  if (!list.length && sit.nextDay) { list = sit.nextDay.lessons; when = dayLabel(sit.nextDay.date, new Date()); date = sit.nextDay.date; }
  header(w, th, "calendar", when, d.snap.rot ? (fam === "small" ? letterFor(d.snap, date) : "Week " + letterFor(d.snap, date)) : "", fam);
  if (!list.length) { text(w, "No lessons this week", Font.semiboldSystemFont(13), { color: th.muted }); return; }
  const max = fam === "small" ? 4 : fam === "medium" ? 4 : 9;
  list.slice(0, max).forEach(l => {
    const row = w.addStack(); row.centerAlignContent(); row.spacing = 6;
    const dot = row.addStack(); dot.size = new Size(4, fam === "small" ? 14 : 18); dot.cornerRadius = 2; dot.backgroundColor = new Color(/^#[0-9a-f]{6}$/i.test(l.c || "") ? l.c : th.accent);
    text(row, (l.s || l.n), l === sit.now ? Font.heavySystemFont(13) : Font.semiboldSystemFont(13), { color: th.ink });
    row.addSpacer();
    text(row, l.start + (l.r && fam !== "small" ? "  " + l.r : ""), Font.mediumSystemFont(11), { color: th.muted });
    w.addSpacer(3);
  });
  w.addSpacer();
}
function buildTimeLeft(w, d, fam) {
  const th = theme(d), now = new Date(), sit = situation(d, now);
  let label, title, target, sub;
  if (sit.now) { label = "Time left"; title = sit.now.s || sit.now.n; target = atMin(now, toMin(sit.now.end)); sub = "until " + sit.now.end + (sit.next ? " · then " + (sit.next.s || sit.next.n) : ""); }
  else if (sit.next) { label = "Break"; title = "Next " + (sit.next.s || sit.next.n); target = atMin(now, toMin(sit.next.start)); sub = "starts " + sit.next.start + (sit.next.r ? " · " + sit.next.r : ""); }
  if (fam === "accessoryInline") { if (target) { w.addText(title + " "); const dt = w.addDate(target); dt.applyTimerStyle(); } else w.addText("Done for today"); return; }
  if (fam === "accessoryCircular") {
    const s = w.addStack(); s.layoutVertically(); s.centerAlignContent();
    if (target) { text(s, sit.now ? (sit.now.s || "") : "brk", Font.boldSystemFont(10)); const dt = s.addDate(target); dt.applyTimerStyle(); dt.font = Font.boldRoundedSystemFont(13); dt.centerAlignText(); }
    else text(s, "✓", Font.boldRoundedSystemFont(18));
    return;
  }
  if (fam === "accessoryRectangular") {
    if (!target) { text(w, "Done for today", Font.boldSystemFont(14)); if (sit.nextDay) text(w, dayLabel(sit.nextDay.date, now) + " " + sit.nextDay.lessons[0].s + " " + sit.nextDay.lessons[0].start, Font.systemFont(12)); return; }
    text(w, title, Font.boldSystemFont(13));
    const dt = w.addDate(target); dt.applyTimerStyle(); dt.font = Font.boldRoundedSystemFont(22);
    text(w, sub, Font.systemFont(11), { opacity: 0.85 });
    return;
  }
  bg(w, th); header(w, th, "hourglass", label || "Time left");
  if (!target) { text(w, "Done for today", Font.boldSystemFont(18), { color: th.ink }); if (sit.nextDay) text(w, dayLabel(sit.nextDay.date, now) + " · " + sit.nextDay.lessons[0].s + " " + sit.nextDay.lessons[0].start, Font.systemFont(12), { color: th.muted }); w.addSpacer(); return; }
  text(w, title, Font.boldSystemFont(15), { color: th.ink });
  const dt = w.addDate(target); dt.applyTimerStyle(); dt.font = Font.boldRoundedSystemFont(fam === "small" ? 30 : 36); dt.textColor = new Color(th.accentInk);
  text(w, sub, Font.systemFont(11), { color: th.muted, lines: 2 });
  w.refreshAfterDate = new Date(target.getTime() + 30 * 1000);
  w.addSpacer();
}
function buildNext(w, d, fam) {
  const th = theme(d), now = new Date(), sit = situation(d, now);
  let l = sit.next, when = "";
  if (!l && sit.nextDay) { l = sit.nextDay.lessons[0]; when = dayLabel(sit.nextDay.date, now) + " "; }
  if (fam === "accessoryInline") { w.addText(l ? "Next " + (l.s || l.n) + " " + when + l.start : "No more lessons"); return; }
  if (fam === "accessoryCircular") { const s = w.addStack(); s.layoutVertically(); s.centerAlignContent(); text(s, l ? (l.s || "") : "–", Font.boldSystemFont(12)); text(s, l ? l.start : "", Font.systemFont(10)); return; }
  if (fam === "accessoryRectangular") { if (!l) { text(w, "No more lessons", Font.boldSystemFont(14)); return; } text(w, "Next · " + when + l.start, Font.systemFont(11), { opacity: 0.85 }); text(w, l.n || l.s, Font.boldSystemFont(15)); text(w, [l.r, l.t].filter(Boolean).join(" · "), Font.systemFont(11), { opacity: 0.85 }); return; }
  bg(w, th); header(w, th, "arrow.right.circle.fill", fam === "small" ? "Next" : "Next lesson", fam === "small" ? "" : (l ? when + l.start : ""), fam);
  if (!l) { text(w, "No more lessons", Font.boldSystemFont(16), { color: th.ink }); w.addSpacer(); return; }
  const box = w.addStack(); box.layoutVertically(); box.setPadding(8, 10, 8, 10); box.cornerRadius = 12; box.backgroundColor = new Color(/^#[0-9a-f]{6}$/i.test(l.c || "") ? l.c : th.accent);
  const ink = inkOn(/^#[0-9a-f]{6}$/i.test(l.c || "") ? l.c : th.accent);
  text(box, l.n || l.s, Font.boldSystemFont(fam === "small" ? 15 : 17), { color: ink, lines: 2 });
  text(box, (l.start || "") + (l.end ? "–" + l.end : ""), Font.semiboldSystemFont(12), { color: ink });
  if (l.r || l.t) text(box, [l.r, fam === "small" ? (l.t ? shortTeacher(l.t) : "") : l.t].filter(Boolean).join(" · "), Font.systemFont(11), { color: ink, opacity: 0.85 });
  w.addSpacer();
}
function pickMod(d, type, words) {
  const mods = ((d.snap && d.snap.mods) || []).filter(m => m.t === type);
  const name = words.slice(1).join(" ").trim();
  return (name && mods.find(m => String(m.l || "").toLowerCase().indexOf(name) !== -1)) || mods[0] || null;
}
function emptyCard(w, d, msg) { const th = theme(d); bg(w, th); header(w, th, "info.circle", "Orbit"); text(w, msg, Font.systemFont(12), { color: th.muted, lines: 4 }); w.addSpacer(); }
function buildCountdown(w, d, fam, words) {
  const m = pickMod(d, "countdown", words);
  if (!m || !m.d) { if (fam.startsWith("accessory")) { w.addText("Add a countdown in Orbit"); return; } emptyCard(w, d, "Add a Countdown to your Orbit dashboard and set its date."); return; }
  const target = new Date(m.d + "T00:00:00"), today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.round((target - today) / 86400000);
  const big = days > 0 ? String(days) : days === 0 ? "Today" : "Done", unit = days > 1 ? "days" : days === 1 ? "day" : "";
  if (fam === "accessoryInline") { w.addText(m.l + ": " + big + (unit ? " " + unit : "")); return; }
  if (fam === "accessoryCircular") { const s = w.addStack(); s.layoutVertically(); s.centerAlignContent(); text(s, big, Font.boldRoundedSystemFont(days > 99 ? 15 : 20)); text(s, unit || " ", Font.systemFont(9)); return; }
  if (fam === "accessoryRectangular") { text(w, m.l, Font.semiboldSystemFont(12), { opacity: 0.85 }); text(w, big + (unit ? " " + unit : ""), Font.boldRoundedSystemFont(22)); text(w, target.getDate() + "." + (target.getMonth() + 1) + "." + target.getFullYear(), Font.systemFont(11), { opacity: 0.8 }); return; }
  const th = theme(d); bg(w, th); header(w, th, "flag.checkered", "Countdown");
  text(w, m.l, Font.semiboldSystemFont(13), { color: th.ink });
  const row = w.addStack(); row.bottomAlignContent(); row.spacing = 4;
  text(row, big, Font.heavyRoundedSystemFont(fam === "small" ? 38 : 44), { color: th.accentInk });
  if (unit) text(row, unit, Font.semiboldSystemFont(14), { color: th.muted });
  text(w, DAY_NAMES[target.getDay()] + " " + target.getDate() + "." + (target.getMonth() + 1) + ".", Font.systemFont(11), { color: th.muted });
  w.addSpacer();
}
// 2.0: the calculator's last answer (lock screen and home screen); a tap opens Orbit's calculator
function buildCalc(w, d, fam) {
  const c = d.snap && d.snap.calc;
  if (d.snap && d.snap.url) w.url = d.snap.url + "#calc";
  const r = c && c.r ? String(c.r) : "", e = c && c.e ? String(c.e).replace(/\*/g, "×").replace(/\//g, "÷").replace(/-/g, "−") : "";
  if (fam === "accessoryInline") { w.addText(r ? "= " + r : "Calculator"); return; }
  if (fam === "accessoryCircular") { const s = w.addStack(); s.layoutVertically(); s.centerAlignContent(); text(s, r || "＋−", Font.boldRoundedSystemFont(r.length > 6 ? 13 : r.length > 4 ? 16 : 20), { lines: 1 }); text(s, "calc", Font.systemFont(9), { opacity: 0.7 }); return; }
  if (fam === "accessoryRectangular") { text(w, "Calculator", Font.semiboldSystemFont(12), { opacity: 0.85 }); if (e) text(w, e, Font.systemFont(11), { opacity: 0.75, lines: 1 }); text(w, r ? "= " + r : "Tap to calculate", Font.boldRoundedSystemFont(r ? 20 : 14), { lines: 1 }); return; }
  const th = theme(d); bg(w, th); header(w, th, "plus.forwardslash.minus", "Calculator");
  if (e) text(w, e, Font.mediumSystemFont(13), { color: th.muted, lines: 1 });
  text(w, r ? "= " + r : "0", Font.heavyRoundedSystemFont(fam === "small" ? 34 : 42), { color: th.accentInk, lines: 1 });
  w.addSpacer();
  text(w, "Tap to calculate", Font.systemFont(11), { color: th.muted });
}
function buildMemo(w, d, fam, words) {
  const m = pickMod(d, "memo", words);
  const body = m ? (m.x || "Empty note") : "Add a Quick note to your Orbit dashboard.";
  if (fam === "accessoryInline") { w.addText(body.split("\n")[0]); return; }
  if (fam === "accessoryRectangular" || fam === "accessoryCircular") { text(w, body, Font.systemFont(12), { lines: 3 }); return; }
  const th = theme(d); bg(w, th); header(w, th, "note.text", m ? m.l : "Quick note");
  text(w, body, Font.mediumSystemFont(13), { color: th.ink, lines: fam === "large" ? 12 : fam === "medium" ? 4 : 5 });
  w.addSpacer();
}
function hwList(d) {
  if (d.snap && d.snap.hw && d.snap.hw.length) return d.snap.hw.map(h => { const dd = new Date(h.d); return { title: h.x, day: dayLabel(dd, new Date()) }; });
  return (d.homework || []).map(h => ({ title: h.title, day: h.dueDay }));
}
function buildHomework(w, d, fam) {
  const list = hwList(d);
  if (fam === "accessoryInline") { w.addText(list[0] ? "HW " + list[0].day + ": " + list[0].title : "No homework"); return; }
  if (fam === "accessoryCircular") { const s = w.addStack(); s.layoutVertically(); s.centerAlignContent(); text(s, String(list.length), Font.boldRoundedSystemFont(20)); text(s, "HW", Font.systemFont(10)); return; }
  if (fam === "accessoryRectangular") { if (!list.length) { text(w, "No homework", Font.boldSystemFont(14)); return; } list.slice(0, 3).forEach((h, i) => text(w, h.day + " · " + h.title, i ? Font.systemFont(12) : Font.boldSystemFont(13))); return; }
  const th = theme(d); bg(w, th); header(w, th, "checklist", "Homework", list.length ? String(list.length) : "", fam);
  if (!list.length) { text(w, "Nothing due", Font.boldSystemFont(16), { color: th.ink }); w.addSpacer(); return; }
  list.slice(0, fam === "large" ? 8 : fam === "medium" ? 3 : 3).forEach(h => { const row = w.addStack(); row.spacing = 6; text(row, h.day, Font.boldSystemFont(11), { color: th.accentInk }); text(row, h.title, Font.mediumSystemFont(12), { color: th.ink }); w.addSpacer(3); });
  w.addSpacer();
}
function buildGrades(w, d, fam) {
  const g = (d.snap && d.snap.grades) || { avg: null, last: [] };
  const avg = g.avg != null ? String(g.avg).replace(".", ",") : "–";
  if (fam === "accessoryInline") { w.addText("Average " + avg); return; }
  if (fam === "accessoryCircular") { const s = w.addStack(); s.layoutVertically(); s.centerAlignContent(); text(s, avg, Font.boldRoundedSystemFont(18)); text(s, "avg", Font.systemFont(9)); return; }
  if (fam === "accessoryRectangular") { text(w, "Average " + avg, Font.boldSystemFont(14)); text(w, g.last.map(x => x.s + " " + x.v).join("  "), Font.systemFont(12)); return; }
  const th = theme(d); bg(w, th); header(w, th, "rosette", "Grades");
  text(w, avg, Font.heavyRoundedSystemFont(40), { color: th.accentInk });
  text(w, "average", Font.systemFont(11), { color: th.muted });
  w.addSpacer(4);
  if (g.last.length) text(w, g.last.map(x => x.s + " " + x.v).join("   "), Font.semiboldSystemFont(12), { color: th.ink, lines: 2 });
  w.addSpacer();
}
function buildToday(w, d, fam) {
  const sit = situation(d, new Date());
  const cur = sit.now, nx = sit.next || (sit.nextDay ? sit.nextDay.lessons[0] : null);
  const nxWhen = sit.next ? "" : sit.nextDay ? dayLabel(sit.nextDay.date, new Date()) + " " : "";
  const hw = hwList(d);
  if (fam === "accessoryInline") { w.addText(cur ? (cur.s || cur.n) + " ends " + cur.end + (nx ? " · " + (nx.s || nx.n) + " " + nx.start : "") : nx ? "Next " + (nx.s || nx.n) + " " + nxWhen + nx.start : nextLine(d)); return; }
  if (fam === "accessoryCircular") {
    const s = w.addStack(); s.layoutVertically(); s.centerAlignContent();
    if (cur) { const dt = s.addDate(atMin(new Date(), toMin(cur.end))); dt.applyTimerStyle(); dt.font = Font.boldRoundedSystemFont(13); dt.centerAlignText(); text(s, cur.s || "", Font.systemFont(9)); }
    else { text(s, String(hw.length), Font.boldRoundedSystemFont(20)); text(s, "HW", Font.systemFont(10)); }
    return;
  }
  if (fam === "accessoryRectangular") {
    if (cur) { text(w, (cur.s || cur.n) + " · ends " + cur.end, Font.boldSystemFont(14)); text(w, nx ? "Next " + (nx.s || nx.n) + " " + nxWhen + nx.start : "Last lesson", Font.systemFont(12)); }
    else text(w, nx ? "Next " + (nx.s || nx.n) + " " + nxWhen + nx.start : nextLine(d), Font.boldSystemFont(14), { lines: 2 });
    const bits = [];
    if (hw.length) bits.push(hw.length + " homework");
    if (d.reminders && d.reminders[0]) bits.push(d.reminders[0].time + " " + d.reminders[0].title);
    if (bits.length) text(w, bits.join(" · "), Font.systemFont(11), { opacity: 0.85 });
    return;
  }
  const th = theme(d); bg(w, th); header(w, th, "square.grid.2x2.fill", "Today");
  if (cur) {
    text(w, cur.n || cur.s, Font.boldSystemFont(fam === "small" ? 15 : 17), { color: th.ink });
    const row = w.addStack(); row.spacing = 4; text(row, "ends " + cur.end + " ·", Font.systemFont(12), { color: th.muted }); const dt = row.addDate(atMin(new Date(), toMin(cur.end))); dt.applyTimerStyle(); dt.font = Font.semiboldSystemFont(12); dt.textColor = new Color(th.accentInk);
    if (nx) text(w, "Next " + (nx.s || nx.n) + " " + nx.start + (nx.r ? " · " + nx.r : ""), Font.systemFont(12), { color: th.muted });
  } else if (nx) text(w, "Next " + (nx.s || nx.n) + " " + nxWhen + nx.start + (nx.r ? " · " + nx.r : ""), Font.boldSystemFont(14), { color: th.ink, lines: 2 });
  else text(w, "No more lessons", Font.boldSystemFont(14), { color: th.ink });
  w.addSpacer(6);
  hw.slice(0, fam === "small" ? 1 : fam === "medium" ? 2 : 4).forEach(h => text(w, "HW · " + h.day + " · " + h.title, Font.semiboldSystemFont(12), { color: th.accentInk }));
  (d.reminders || []).slice(0, fam === "large" ? 4 : fam === "medium" ? 1 : 0).forEach(r => text(w, reminderLine(r), Font.systemFont(12), { color: th.ink }));
  w.addSpacer();
}
function buildReminders(w, d, fam) {
  const items = d.reminders || [];
  if (d.eduOnly) { text(w, "Copy a new widget code in Orbit (Me -> Account -> Widgets) to see reminders.", Font.systemFont(11), { lines: 3 }); return; }
  if (fam === "accessoryInline") { w.addText(items[0] ? items[0].time + " " + items[0].title : "No reminders"); return; }
  if (fam === "accessoryCircular") { const s = w.addStack(); s.layoutVertically(); s.centerAlignContent(); text(s, String(items.filter(r => r.today).length), Font.boldRoundedSystemFont(20)); text(s, "today", Font.systemFont(9)); return; }
  if (fam === "accessoryRectangular") { if (!items.length) { text(w, "No reminders", Font.boldSystemFont(14)); return; } items.slice(0, 3).forEach((r, i) => text(w, reminderLine(r), i === 0 ? Font.boldSystemFont(13) : Font.systemFont(12))); return; }
  const th = theme(d); bg(w, th); header(w, th, "bell.fill", "Reminders");
  if (!items.length) text(w, "Nothing coming up", Font.semiboldSystemFont(13), { color: th.muted });
  items.slice(0, fam === "large" ? 9 : fam === "medium" ? 4 : 3).forEach(r => text(w, reminderLine(r) + (r.repeats ? " ↻" : ""), Font.systemFont(13), { color: th.ink }));
  w.addSpacer();
}


// ----- 2.0.1: the one Orbit widget. No parameter needed: it fills itself for its size -----
function L(d, en, sk) { return d.snap && d.snap.lang === "sk" ? sk : en; }
const DAY_SK = ["Ne", "Po", "Ut", "St", "Št", "Pi", "So"], DAY_SK_FULL = ["Nedeľa", "Pondelok", "Utorok", "Streda", "Štvrtok", "Piatok", "Sobota"], DAY_EN_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function dayWord(d, date, now) { const a = isoDate(date), t = new Date(now); if (a === isoDate(t)) return L(d, "Today", "Dnes"); t.setDate(t.getDate() + 1); if (a === isoDate(t)) return L(d, "Tomorrow", "Zajtra"); return L(d, DAY_NAMES[date.getDay()], DAY_SK[date.getDay()]); }
function whenWord(d, iso, now) { if (!iso) return ""; const dt = new Date(iso + "T12:00:00"), t0 = new Date(now); t0.setHours(12, 0, 0, 0); const n = Math.round((dt - t0) / 864e5); if (n <= 0) return L(d, "today", "dnes"); if (n === 1) return L(d, "tomorrow", "zajtra"); return L(d, "in " + n + " days", "o " + n + (n < 5 ? " dni" : " dní")); }
// the things worth knowing besides lessons, most urgent first: [symbol, text, urgent]
function orbitItems(d, now) {
  const out = [], snap = d.snap || {};
  const t = snap.test; if (t && t.s) { const w = whenWord(d, t.date, now); out.push(["graduationcap.fill", "Test " + t.s + " · " + w, /dnes|zajtra|today|tomorrow/.test(w)]); }
  const hw = (snap.hw && snap.hw.length) ? snap.hw.map(h => ({ title: h.x, day: dayWord(d, new Date(h.d), now) })) : hwList(d);
  if (hw.length) out.push(["checklist", L(d, "Homework: ", "Úloha: ") + hw[0].title + (hw[0].day ? " · " + hw[0].day : "") + (hw.length > 1 ? "  +" + (hw.length - 1) : ""), /Today|Tomorrow|Dnes|Zajtra/.test(hw[0].day || "")]);
  const lu = snap.lunch; if (lu) { const w = whenWord(d, lu.date, now); out.push(["fork.knife", lu.letter ? L(d, "Lunch ", "Obed ") + lu.letter + (lu.name ? " · " + lu.name : "") + (/today|dnes/.test(w) ? "" : " · " + w) : L(d, "Not signed in to lunch", "Nie si prihlásený na obed") + " · " + w, false]); }
  const r = (d.reminders || [])[0]; if (r) out.push(["bell.fill", reminderLine(r), !!r.today]);
  const c = snap.calc; if (c && c.r) out.push(["plus.forwardslash.minus", (c.e ? String(c.e).replace(/\*/g, "×").replace(/\//g, "÷") + " " : "") + "= " + c.r, false]);
  return out.sort((a, b) => (b[2] ? 1 : 0) - (a[2] ? 1 : 0));
}
function orbitLesson(d, now) {
  const sit = situation(d, now);
  if (sit.now) return { kind: "now", l: sit.now, after: sit.next, label: L(d, "Now · until ", "Teraz · do ") + sit.now.end };
  if (sit.next) return { kind: "next", l: sit.next, label: L(d, "Next · ", "Ďalej · ") + sit.next.start };
  if (sit.nextDay) return { kind: "day", l: sit.nextDay.lessons[0], day: sit.nextDay, label: dayWord(d, sit.nextDay.date, now) + " · " + sit.nextDay.lessons[0].start };
  return null;
}
function infoRow(stack, th, item, size) {
  const row = stack.addStack(); row.centerAlignContent(); row.spacing = 6;
  const sym = SFSymbol.named(item[0]); if (sym) { const im = row.addImage(sym.image); im.imageSize = new Size(size, size); im.tintColor = new Color(item[2] ? th.accentInk : th.muted); }
  text(row, item[1], (item[2] ? Font.semiboldSystemFont : Font.mediumSystemFont)(size), { color: th.ink });
}
function buildOrbit(w, d, fam) {
  const now = new Date(), les = orbitLesson(d, now), items = orbitItems(d, now), l = les && les.l;
  const nm = l ? (l.n || l.s) : "";
  if (fam === "accessoryInline") {
    if (les && les.kind === "now") w.addText((l.s || nm) + L(d, " until ", " do ") + l.end + (les.after ? " · " + (les.after.s || les.after.n) + " " + les.after.start : ""));
    else if (les) w.addText(les.label.split(" · ")[0] + " " + (l.s || nm) + " " + l.start);
    else w.addText(items[0] ? items[0][1] : "Orbit");
    return;
  }
  if (fam === "accessoryCircular") {
    const s = w.addStack(); s.layoutVertically(); s.centerAlignContent();
    if (les && les.kind === "now") { const dt = s.addDate(atMin(now, toMin(l.end))); dt.applyTimerStyle(); dt.font = Font.boldRoundedSystemFont(13); dt.centerAlignText(); text(s, l.s || "", Font.systemFont(10)); }
    else if (les) { text(s, l.s || nm.slice(0, 4), Font.boldRoundedSystemFont(17)); text(s, l.start, Font.systemFont(10)); }
    else if (d.snap && d.snap.lunch && d.snap.lunch.letter) { text(s, d.snap.lunch.letter, Font.boldRoundedSystemFont(22)); text(s, L(d, "lunch", "obed"), Font.systemFont(9)); }
    else text(s, "✓", Font.boldRoundedSystemFont(20));
    return;
  }
  if (fam === "accessoryRectangular") {
    if (les) { text(w, les.label, Font.semiboldSystemFont(11), { opacity: 0.85 }); text(w, nm, Font.boldSystemFont(15)); }
    else text(w, d.snap && d.snap.periods && d.snap.periods.length ? L(d, "No more lessons", "Dnes už žiadne hodiny") : L(d, "Open Orbit", "Otvor Orbit"), Font.boldSystemFont(14));
    if (items[0]) text(w, items[0][1], Font.systemFont(11), { opacity: 0.85 });
    return;
  }
  const th = theme(d); bg(w, th);
  const dname = L(d, DAY_EN_FULL[now.getDay()], DAY_SK_FULL[now.getDay()]) + " " + now.getDate() + ".";
  header(w, th, "circle.hexagongrid.fill", "Orbit", fam === "small" ? L(d, DAY_NAMES[now.getDay()], DAY_SK[now.getDay()]) + " " + now.getDate() + "." : dname, fam);
  const noTimetable = !(d.snap && d.snap.periods && d.snap.periods.length);
  const lessonBlock = (st, big) => {
    if (!les) { text(st, noTimetable ? L(d, "Open Orbit and connect EduPage", "Otvor Orbit a pripoj EduPage") : L(d, "No more lessons", "Dnes už žiadne hodiny"), Font.boldSystemFont(big ? 17 : 15), { color: th.ink, lines: 2 }); return; }
    text(st, les.label, Font.semiboldSystemFont(11), { color: th.accentInk });
    const nrow = st.addStack(); nrow.centerAlignContent(); nrow.spacing = 6;
    const bar = nrow.addStack(); bar.size = new Size(4, big ? 22 : 18); bar.cornerRadius = 2; bar.backgroundColor = new Color(l.c || th.accent);
    text(nrow, fam === "medium" && nm.length > 12 && l.s ? l.s : nm, Font.boldSystemFont(big ? 18 : 16), { color: th.ink });
    if (les.kind === "now") { const tr = st.addStack(); tr.spacing = 4; const dt = tr.addDate(atMin(now, toMin(l.end))); dt.applyTimerStyle(); dt.font = Font.semiboldRoundedSystemFont ? Font.semiboldRoundedSystemFont(12) : Font.semiboldSystemFont(12); dt.textColor = new Color(th.accentInk); }
    const meta = [l.r, les.kind === "now" && les.after ? L(d, "then ", "potom ") + (les.after.s || les.after.n) + " " + les.after.start : (l.t ? shortTeacher(l.t) : "")].filter(Boolean).join(" · ");
    if (meta) text(st, meta, Font.systemFont(11), { color: th.muted });
  };
  if (fam === "small") {
    lessonBlock(w, false);
    w.addSpacer();
    if (items[0]) infoRow(w, th, items[0], 11);
    return;
  }
  if (fam === "medium") {
    const row = w.addStack(); row.topAlignContent(); row.spacing = 12;
    const left = row.addStack(); left.layoutVertically();
    lessonBlock(left, false);
    row.addSpacer();
    const right = row.addStack(); right.layoutVertically(); right.spacing = 5;
    items.slice(0, 3).forEach(it => infoRow(right, th, it, 11));
    if (!items.length) text(right, L(d, "Nothing due", "Nič nečaká"), Font.systemFont(12), { color: th.muted });
    w.addSpacer();
    return;
  }
  // large (and extra large): the lesson now/next, today's lessons, then everything else
  lessonBlock(w, true);
  w.addSpacer(8);
  const sit = situation(d, now), list = (sit.today && sit.today.length && (sit.now || sit.next)) ? sit.today : (sit.nextDay ? sit.nextDay.lessons : (sit.today || []));
  const nmin = now.getHours() * 60 + now.getMinutes();
  list.slice(0, 7).forEach(x => {
    const r = w.addStack(); r.centerAlignContent(); r.spacing = 6; r.setPadding(3, 6, 3, 6); r.cornerRadius = 8;
    const on = sit.now && x === sit.now; if (on) r.backgroundColor = new Color(th.card);
    text(r, x.start, Font.mediumMonospacedSystemFont ? Font.mediumMonospacedSystemFont(11) : Font.mediumSystemFont(11), { color: th.muted });
    const b = r.addStack(); b.size = new Size(3, 14); b.cornerRadius = 1.5; b.backgroundColor = new Color(x.c || th.accent);
    const t = text(r, (x.n || x.s) + (x.x ? L(d, " (cancelled)", " (odpadá)") : ""), (on ? Font.boldSystemFont : Font.mediumSystemFont)(12), { color: th.ink, opacity: (toMin(x.end) || 0) <= nmin && list === sit.today ? 0.5 : 1 });
    r.addSpacer(); if (x.r) text(r, x.r, Font.systemFont(10), { color: th.muted });
  });
  w.addSpacer(8);
  items.slice(0, 5).forEach(it => { infoRow(w, th, it, 12); w.addSpacer(3); });
  w.addSpacer();
}

// the widget refreshes at the next lesson boundary (iOS decides the exact moment)
function nextRefresh(d) {
  const now = new Date(), sit = d.snap ? situation(d, now) : null;
  let t = Date.now() + 15 * 60 * 1000;
  if (sit && sit.now) t = Math.min(t, atMin(now, toMin(sit.now.end)).getTime() + 20000);
  else if (sit && sit.next) t = Math.min(t, atMin(now, toMin(sit.next.start)).getTime() + 20000);
  return new Date(t);
}

async function buildWidget(forced) {
  const w = new ListWidget();
  const fam = (forced && forced.fam) || config.widgetFamily || "medium";
  const words = String((forced && forced.kind) || args.widgetParameter || "orbit").trim().toLowerCase().split(/\s+/);
  const kind = words[0];
  try {
    if (config.runsInWidget) await ensureSetup();
    const d = await load();
    w.refreshAfterDate = nextRefresh(d);
    if (d.snap && d.snap.url) w.url = d.snap.url;
    if (kind === "timeleft" || kind === "left" || kind === "timer") buildTimeLeft(w, d, fam);
    else if (kind.startsWith("timet") || kind === "week" || kind === "tt") buildTimetable(w, d, fam, words);
    else if (kind === "day") buildDay(w, d, fam);
    else if (kind === "next") buildNext(w, d, fam);
    else if (kind.startsWith("count") && kind !== "counter") buildCountdown(w, d, fam, words);
    else if (kind === "counter" || kind.startsWith("calc")) buildCalc(w, d, fam);
    else if (kind === "memo" || kind === "note") buildMemo(w, d, fam, words);
    else if (kind.startsWith("home") || kind === "hw") buildHomework(w, d, fam);
    else if (kind.startsWith("grade")) buildGrades(w, d, fam);
    else if (kind.startsWith("rem")) buildReminders(w, d, fam);
    else buildOrbit(w, d, fam); /* 2.0.1: the one Orbit widget (no parameter, or "today") */
    if (d.stale && !fam.startsWith("accessory")) { const s = w.addText("offline · last copy"); s.font = Font.systemFont(8); s.textOpacity = 0.5; }
  } catch (err) {
    if (!config.runsInWidget) { await showError(err.message); return null; }
    const t = w.addText("⚠︎ " + err.message);
    t.font = Font.systemFont(11);
    t.lineLimit = 3;
  }
  return w;
}

if (config.runsInWidget) {
  Script.setWidget(await buildWidget(null));
} else {
  const pick = await appMenu();
  if (pick) {
    const widget = await buildWidget(pick);
    if (widget) { if (pick.fam === "large") await widget.presentLarge(); else if (pick.fam === "small") await widget.presentSmall(); else await widget.presentMedium(); }
  }
}
Script.complete();
