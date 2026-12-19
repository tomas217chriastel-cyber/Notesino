package com.notesino.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Notifications for the Android app. The WebView has no web Notification
 * API, so the page hands reminders to us: we show them at once (notify) or
 * ask Android to wake us at the right time (schedule), even when the app is
 * closed. The list is kept so it can be set again after a reboot.
 */
final class Reminders {
    private static final String PREFS = "notesino_reminders";
    private static final String KEY_LIST = "list";
    private static final String KEY_IDS = "scheduled_ids";
    static final String EXTRA_TITLE = "title";
    static final String EXTRA_BODY = "body";
    static final String EXTRA_TAG = "tag";

    private Reminders() {}

    static void show(Context ctx, String title, String body, String tag) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Intent open = new Intent(ctx, MainActivity.class);
        open.putExtra("open_reminders", true);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(ctx, code(tag) ^ 0x5a5a, open, PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder b = new Notification.Builder(ctx)
                .setSmallIcon(R.drawable.ic_launcher)
                .setContentTitle(title == null || title.isEmpty() ? "Notesino" : title)
                .setContentText(body == null ? "" : body)
                .setStyle(new Notification.BigTextStyle().bigText(body == null ? "" : body))
                .setAutoCancel(true)
                .setContentIntent(pi)
                .setDefaults(Notification.DEFAULT_ALL)
                .setPriority(Notification.PRIORITY_HIGH)
                .setWhen(System.currentTimeMillis())
                .setShowWhen(true);
        nm.notify(tag == null ? "notesino" : tag, 1, b.build());
    }

    /** Replaces every scheduled reminder with the list from the page: [{id, at, title, body}] */
    static void scheduleAll(Context ctx, String json) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        // cancel what we set last time
        try {
            JSONArray old = new JSONArray(sp.getString(KEY_IDS, "[]"));
            for (int i = 0; i < old.length(); i++) am.cancel(pending(ctx, old.getString(i), null, null));
        } catch (Exception ignored) {}
        JSONArray ids = new JSONArray();
        long now = System.currentTimeMillis();
        try {
            JSONArray list = new JSONArray(json == null ? "[]" : json);
            for (int i = 0; i < list.length() && ids.length() < 120; i++) {
                JSONObject r = list.getJSONObject(i);
                long at = r.optLong("at", 0);
                String id = r.optString("id", "");
                if (at <= now || id.isEmpty()) continue;
                PendingIntent pi = pending(ctx, id, r.optString("title", "Reminder"), r.optString("body", ""));
                if (Build.VERSION.SDK_INT >= 23) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                else am.set(AlarmManager.RTC_WAKEUP, at, pi);
                ids.put(id);
            }
        } catch (Exception ignored) {}
        sp.edit().putString(KEY_LIST, json == null ? "[]" : json).putString(KEY_IDS, ids.toString()).apply();
    }

    /** After a reboot alarms are gone: set the saved ones again. */
    static void restore(Context ctx) {
        String json = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_LIST, "[]");
        scheduleAll(ctx, json);
    }

    static int count(Context ctx) {
        try { return new JSONArray(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_IDS, "[]")).length(); }
        catch (Exception e) { return 0; }
    }

    private static PendingIntent pending(Context ctx, String id, String title, String body) {
        Intent i = new Intent(ctx, ReminderReceiver.class);
        i.setAction("com.notesino.app.REMINDER." + id);
        if (title != null) i.putExtra(EXTRA_TITLE, title);
        if (body != null) i.putExtra(EXTRA_BODY, body);
        i.putExtra(EXTRA_TAG, id);
        return PendingIntent.getBroadcast(ctx, code(id), i, PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static int code(String s) { return s == null ? 0 : s.hashCode(); }

    /** "granted", "denied" or "default" (Android 13+ asks; older versions allow unless turned off). */
    static String state(Context ctx) {
        try {
            if (Build.VERSION.SDK_INT >= 33 && ctx.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("asked", false) ? "denied" : "default";
            }
            if (Build.VERSION.SDK_INT >= 24) {
                NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
                Object on = NotificationManager.class.getMethod("areNotificationsEnabled").invoke(nm);
                if (Boolean.FALSE.equals(on)) return "denied";
            }
        } catch (Exception ignored) {}
        return "granted";
    }

    static void markAsked(Context ctx) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("asked", true).apply();
    }
}
