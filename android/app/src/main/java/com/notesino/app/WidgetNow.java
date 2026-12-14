package com.notesino.app;

import java.util.List;

/**
 * Which of today's lessons is on now and which comes next, and when the widget should redraw
 * (the next lesson start or end). No Android classes here, so it can be tested on any computer.
 */
final class WidgetNow {

    /** -1 when nothing. nextChange is minutes after midnight, or -1 when the day is over. */
    final int current, next, nextChange;

    private WidgetNow(int current, int next, int nextChange) { this.current = current; this.next = next; this.nextChange = nextChange; }

    static int minutes(String hhmm) {
        if (hhmm == null) return -1;
        String s = hhmm.trim();
        int c = s.indexOf(':');
        if (c <= 0) return -1;
        try { return Integer.parseInt(s.substring(0, c)) * 60 + Integer.parseInt(s.substring(c + 1, Math.min(s.length(), c + 3))); }
        catch (NumberFormatException e) { return -1; }
    }

    /** starts/ends in "HH:MM", free periods and lessons without times are skipped. */
    static WidgetNow at(List<String> starts, List<String> ends, List<Boolean> free, int nowMin) {
        int cur = -1, nxt = -1, change = -1;
        for (int i = 0; i < starts.size(); i++) {
            if (free.get(i)) continue;
            int s = minutes(starts.get(i)), e = minutes(ends.get(i));
            if (s < 0) continue;
            if (e < 0) e = s + 45;
            if (nowMin >= s && nowMin < e && cur == -1) { cur = i; change = e; }
            else if (s > nowMin && nxt == -1) { nxt = i; if (change == -1 || s < change) change = s; }
        }
        return new WidgetNow(cur, nxt, change);
    }
}
