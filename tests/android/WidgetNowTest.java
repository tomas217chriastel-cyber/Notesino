/* 2.0.1: the Orbit widget picks the lesson on now and the next one, and when to redraw. */
package com.notesino.app;
import java.util.Arrays;
import java.util.List;
public class WidgetNowTest {
  static int fails = 0;
  static void eq(String what, int got, int want) { if (got != want) { fails++; System.out.println("FAIL " + what + ": " + got + " (want " + want + ")"); } }
  public static void main(String[] a) {
    List<String> s = Arrays.asList("08:00", "08:55", "09:50", "10:55"), e = Arrays.asList("08:45", "09:40", "10:35", "11:40");
    List<Boolean> f = Arrays.asList(false, false, true, false);
    WidgetNow w = WidgetNow.at(s, e, f, 7 * 60 + 30);   eq("before school current", w.current, -1); eq("before school next", w.next, 0); eq("before school change", w.nextChange, 480);
    w = WidgetNow.at(s, e, f, 8 * 60 + 10);             eq("in 1st current", w.current, 0); eq("in 1st next", w.next, 1); eq("in 1st change", w.nextChange, 525);
    w = WidgetNow.at(s, e, f, 8 * 60 + 50);             eq("break current", w.current, -1); eq("break next", w.next, 1); eq("break change", w.nextChange, 535);
    w = WidgetNow.at(s, e, f, 9 * 60 + 45);             eq("free period skipped: current", w.current, -1); eq("next after free", w.next, 3);
    w = WidgetNow.at(s, e, f, 12 * 60);                 eq("after school current", w.current, -1); eq("after school next", w.next, -1); eq("after school change", w.nextChange, -1);
    eq("minutes", WidgetNow.minutes("7:05"), 425); eq("bad time", WidgetNow.minutes("x"), -1);
    System.out.println(fails == 0 ? "widget now ok" : fails + " failed"); System.exit(fails == 0 ? 0 : 1);
  }
}
