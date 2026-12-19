package com.notesino.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;

/**
 * The one Orbit widget (2.0.1). Two tabs: Today (the lesson now or next, today's lessons, lunch,
 * homework and the next test) and Calculator (the full keypad). The class keeps its old name so
 * widgets already on home screens keep working.
 */
public class TimetableWidgetProvider extends AppWidgetProvider {

    static final String ACTION_TAB = "com.notesino.app.WIDGET_TAB";
    static final String ACTION_TICK = "com.notesino.app.WIDGET_TICK";

    static void refreshAll(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, TimetableWidgetProvider.class));
        if (ids.length == 0) return;
        mgr.notifyAppWidgetViewDataChanged(ids, R.id.widget_list);
        for (int id : ids) updateOne(context, mgr, id);
        scheduleTick(context);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) updateOne(context, mgr, id);
        scheduleTick(context);
    }

    @Override
    public void onDeleted(Context context, int[] ids) {
        CalcKeys.forget(context, ids);
        android.content.SharedPreferences.Editor e = CalcKeys.prefs(context).edit();
        for (int id : ids) e.remove("tab_" + id);
        e.apply();
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String a = intent.getAction();
        int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        if (CalcKeys.ACTION_KEY.equals(a) && id != AppWidgetManager.INVALID_APPWIDGET_ID) {
            String key = intent.getStringExtra("key");
            if (key != null) CalcKeys.press(context, id, key);
            updateOne(context, AppWidgetManager.getInstance(context), id);
        } else if (ACTION_TAB.equals(a) && id != AppWidgetManager.INVALID_APPWIDGET_ID) {
            CalcKeys.prefs(context).edit().putString("tab_" + id, intent.getStringExtra("tab")).apply();
            updateOne(context, AppWidgetManager.getInstance(context), id);
        } else if (ACTION_TICK.equals(a)) {
            refreshAll(context);
        }
    }

    /** Redraw at the next lesson start or end, so "now" and "next" stay right. */
    private static void scheduleTick(Context context) {
        List<TimetableStore.Period> ps = TimetableStore.todaysPeriods(context);
        Calendar now = Calendar.getInstance();
        int nowMin = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);
        WidgetNow w = now(ps, nowMin);
        Calendar at = Calendar.getInstance();
        if (w.nextChange > nowMin) { at.set(Calendar.HOUR_OF_DAY, w.nextChange / 60); at.set(Calendar.MINUTE, w.nextChange % 60); at.set(Calendar.SECOND, 5); }
        else { at.add(Calendar.DAY_OF_MONTH, 1); at.set(Calendar.HOUR_OF_DAY, 0); at.set(Calendar.MINUTE, 5); at.set(Calendar.SECOND, 0); }
        Intent tick = new Intent(context, TimetableWidgetProvider.class).setAction(ACTION_TICK);
        PendingIntent pi = PendingIntent.getBroadcast(context, 77, tick, PendingIntent.FLAG_UPDATE_CURRENT);
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.set(AlarmManager.RTC, at.getTimeInMillis(), pi);
    }

    static WidgetNow now(List<TimetableStore.Period> ps, int nowMin) {
        List<String> s = new ArrayList<>(), e = new ArrayList<>();
        List<Boolean> f = new ArrayList<>();
        for (TimetableStore.Period p : ps) { s.add(p.start); e.add(p.end); f.add(p.free); }
        return WidgetNow.at(s, e, f, nowMin);
    }

    private static void updateOne(Context context, AppWidgetManager mgr, int widgetId) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_orbit);
        boolean calc = "calc".equals(CalcKeys.prefs(context).getString("tab_" + widgetId, "today"));

        /* header and tabs */
        v.setTextViewText(R.id.widget_title, OrbitData.title(context));
        v.setTextViewText(R.id.tab_today, OrbitData.t(context, "Today", "Dnes"));
        v.setTextViewText(R.id.tab_calc, OrbitData.t(context, "Calculator", "Kalkulačka"));
        int on = context.getResources().getColor(R.color.calc_eq_ink), off = context.getResources().getColor(R.color.calc_op_ink);
        v.setInt(R.id.tab_today, "setBackgroundResource", calc ? R.drawable.chip_off : R.drawable.chip_on);
        v.setInt(R.id.tab_calc, "setBackgroundResource", calc ? R.drawable.chip_on : R.drawable.chip_off);
        v.setTextColor(R.id.tab_today, calc ? off : on);
        v.setTextColor(R.id.tab_calc, calc ? on : off);
        v.setOnClickPendingIntent(R.id.tab_today, tabIntent(context, widgetId, "today"));
        v.setOnClickPendingIntent(R.id.tab_calc, tabIntent(context, widgetId, "calc"));
        v.setViewVisibility(R.id.pane_today, calc ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.pane_calc, calc ? View.VISIBLE : View.GONE);

        Intent openApp = new Intent(context, MainActivity.class);
        openApp.putExtra("open_timetable", true);
        openApp.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(context, widgetId, openApp, PendingIntent.FLAG_UPDATE_CURRENT);
        v.setOnClickPendingIntent(R.id.widget_title, pi);

        /* Today: the lesson now (or next), the list, lunch, homework, test */
        List<TimetableStore.Period> ps = TimetableStore.todaysPeriods(context);
        Calendar c = Calendar.getInstance();
        int nowMin = c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE);
        WidgetNow w = now(ps, nowMin);
        TimetableStore.Period show = w.current >= 0 ? ps.get(w.current) : w.next >= 0 ? ps.get(w.next) : null;
        if (show != null) {
            String label = w.current >= 0
                    ? OrbitData.t(context, "Now · until ", "Teraz · do ") + show.end
                    : OrbitData.t(context, "Next · ", "Ďalej · ") + show.start;
            v.setTextViewText(R.id.now_label, label);
            v.setTextViewText(R.id.now_name, show.subject);
            StringBuilder meta = new StringBuilder();
            if (show.room != null && show.room.trim().length() > 0) meta.append(show.room.trim());
            if (show.teacher != null && show.teacher.trim().length() > 0) { if (meta.length() > 0) meta.append(" · "); meta.append(show.teacher.trim()); }
            if (w.current >= 0 && w.next >= 0) { if (meta.length() > 0) meta.append("  ·  "); meta.append(OrbitData.t(context, "then ", "potom ")).append(ps.get(w.next).subject); }
            v.setTextViewText(R.id.now_meta, meta.toString());
            v.setViewVisibility(R.id.now_meta, meta.length() > 0 ? View.VISIBLE : View.GONE);
            v.setInt(R.id.now_bar, "setBackgroundColor", parse(show.color, context.getResources().getColor(R.color.calc_eq)));
        } else {
            v.setTextViewText(R.id.now_label, ps.isEmpty() ? OrbitData.t(context, "Today", "Dnes") : OrbitData.t(context, "School is over", "Vyučovanie skončilo"));
            v.setTextViewText(R.id.now_name, ps.isEmpty() ? OrbitData.t(context, "No lessons", "Žiadne hodiny") : OrbitData.t(context, "Free for today", "Dnes už voľno"));
            v.setViewVisibility(R.id.now_meta, View.GONE);
            v.setInt(R.id.now_bar, "setBackgroundColor", context.getResources().getColor(R.color.calc_eq));
        }
        v.setOnClickPendingIntent(R.id.now_card, pi);

        Intent svc = new Intent(context, TimetableRemoteViewsService.class);
        svc.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        svc.setData(Uri.parse(svc.toUri(Intent.URI_INTENT_SCHEME)));
        v.setRemoteAdapter(R.id.widget_list, svc);
        v.setEmptyView(R.id.widget_list, R.id.widget_empty);
        v.setTextViewText(R.id.widget_empty, OrbitData.t(context, "Open Orbit to set up your timetable", "Otvor Orbit a nastav si rozvrh"));
        v.setPendingIntentTemplate(R.id.widget_list, pi);

        row(v, R.id.row_lunch, OrbitData.lunchLine(context));
        row(v, R.id.row_hw, OrbitData.homeworkLine(context));
        row(v, R.id.row_test, OrbitData.testLine(context));

        /* Calculator */
        CalcKeys.render(context, v, widgetId);

        mgr.updateAppWidget(widgetId, v);
    }

    private static void row(RemoteViews v, int id, String text) {
        v.setTextViewText(id, text);
        v.setViewVisibility(id, text.length() > 0 ? View.VISIBLE : View.GONE);
    }

    private static int parse(String color, int fallback) {
        try { return color != null && color.length() > 0 ? Color.parseColor(color) : fallback; } catch (IllegalArgumentException e) { return fallback; }
    }

    private static PendingIntent tabIntent(Context context, int widgetId, String tab) {
        Intent t = new Intent(context, TimetableWidgetProvider.class).setAction(ACTION_TAB);
        t.setData(Uri.parse("orbittab://w/" + widgetId + "/" + tab));
        t.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        t.putExtra("tab", tab);
        return PendingIntent.getBroadcast(context, 500000 + widgetId * 2 + ("calc".equals(tab) ? 1 : 0), t, PendingIntent.FLAG_UPDATE_CURRENT);
    }
}
