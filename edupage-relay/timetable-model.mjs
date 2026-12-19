/* Pure timetable shaping: turns EduPage's period definitions (dbi.periods) and
   per-day lesson lists into period-numbered rows with multi-period spans.
   Kept free of Worker APIs so it can be unit-tested in plain Node. */

export function fixTime(t) { return t === '24:00' ? '23:59' : (t || ''); }

function toMin(t) {
  const m = /^(\d{1,2}):(\d{2})/.exec(t || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/* dbi.periods is expected to be { id: {id, name, short, starttime, endtime} }.
   Anything unexpected is skipped; an empty result makes the caller infer rows. */
export function extractPeriodDefs(dbi) {
  const src = dbi && dbi.periods;
  const defs = [];
  if (!src || typeof src !== 'object') return defs;
  const entries = Array.isArray(src) ? src.map((p, i) => [String(i), p]) : Object.entries(src);
  for (const [key, p] of entries) {
    if (!p || typeof p !== 'object') continue;
    const start = fixTime(p.starttime || p.start || '');
    const end = fixTime(p.endtime || p.end || '');
    if (toMin(start) === null) continue;
    defs.push({ id: String(p.id !== undefined ? p.id : key), num: String(p.short || p.name || p.id || key), start, end });
  }
  defs.sort((a, b) => toMin(a.start) - toMin(b.start));
  return defs;
}

function inferDefs(days) {
  const starts = new Map(); // start -> {endCounts}
  for (const date of Object.keys(days)) {
    for (const l of days[date] || []) {
      if (!l.start) continue;
      if (!starts.has(l.start)) starts.set(l.start, {});
      const counts = starts.get(l.start);
      if (l.end) counts[l.end] = (counts[l.end] || 0) + 1;
    }
  }
  const sorted = Array.from(starts.keys()).sort((a, b) => toMin(a) - toMin(b));
  return sorted.map((start, i) => {
    const counts = starts.get(start);
    let end = '', best = 0;
    for (const e of Object.keys(counts).sort()) if (counts[e] > best) { best = counts[e]; end = e; }
    return { id: 'i' + i, num: String(i + 1), start, end };
  });
}

function indexOfPeriod(defs, lesson) {
  if (lesson.periodId) {
    const byId = defs.findIndex(d => d.id === String(lesson.periodId));
    if (byId !== -1) return byId;
  }
  const s = toMin(lesson.start);
  if (s === null) return -1;
  let exact = defs.findIndex(d => toMin(d.start) === s);
  if (exact !== -1) return exact;
  let best = -1, bestDiff = Infinity;
  defs.forEach((d, i) => {
    const diff = Math.abs(toMin(d.start) - s);
    if (diff < bestDiff) { bestDiff = diff; best = i; }
  });
  return best;
}

export function buildTimetableModel(dbi, days) {
  let defs = extractPeriodDefs(dbi);
  const inferred = defs.length === 0;
  if (inferred) defs = inferDefs(days);

  const outDays = {};
  for (const date of Object.keys(days)) {
    const list = [];
    for (const l of days[date] || []) {
      const idx = indexOfPeriod(defs, l);
      if (idx === -1) continue;
      const startMin = toMin(defs[idx].start);
      const endMin = toMin(l.end);
      let span = 1;
      if (endMin !== null) {
        let count = 0;
        for (let i = idx; i < defs.length; i++) {
          const ds = toMin(defs[i].start);
          if (ds >= startMin && ds < endMin) count++;
        }
        span = Math.max(1, count);
      }
      const dur = Number(l.duration) || 0;
      if (dur > span && idx + dur <= defs.length) span = dur;
      list.push({
        periodIdx: idx,
        span,
        start: l.start,
        end: l.end,
        subject: l.subject || '',
        short: l.short || '',
        room: l.room || '',
        teacher: l.teacher || '',
        group: l.group || '',
        cancelled: !!l.cancelled
      });
    }
    list.sort((a, b) => a.periodIdx - b.periodIdx);
    outDays[date] = list;
  }
  return {
    periods: defs.map(d => ({ num: d.num, start: d.start, end: d.end })),
    days: outDays,
    inferred
  };
}
