package com.notesino.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;

/**
 * What the Orbit widget's Today tab shows besides lessons: lunch, homework, the next test.
 * The app sends it (TimetableBridge.saveWidget) as {lang, lunch, hw, test, calc}. Texts are in
 * Slovak or English, following the app's language.
 */
final class OrbitData {

    private static final String PREFS = "orbit_widget";

    static void save(Context ctx, String json) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("data", json).apply();
        try {
            JSONObject o = new JSONObject(json);
            SharedPreferences.Editor e = CalcKeys.prefs(ctx).edit();
            if (o.has("lang")) e.putString("lang", o.optString("lang", ""));
            if (o.optString("calc", "").length() > 0) e.putString("last", o.optString("calc", ""));
            e.apply();
        } catch (Exception ignored) { }
    }

    private static JSONObject data(Context ctx) {
        try { return new JSONObject(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("data", "{}")); }
        catch (Exception e) { return new JSONObject(); }
    }

    static boolean sk(Context ctx) { return "sk".equals(CalcKeys.prefs(ctx).getString("lang", "")); }

    private static final String[] DAY_SK = { "Nedeľa", "Pondelok", "Utorok", "Streda", "Štvrtok", "Piatok", "Sobota" };
    private static final String[] DAY_EN = { "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday" };

    static String title(Context ctx) {
        Calendar c = Calendar.getInstance();
        int d = c.get(Calendar.DAY_OF_WEEK) - 1;
        return (sk(ctx) ? DAY_SK[d] : DAY_EN[d]) + " " + c.get(Calendar.DAY_OF_MONTH) + ".";
    }

    static String t(Context ctx, String en, String skText) { return sk(ctx) ? skText : en; }

    /** "today", "tomorrow", "in 3 days" for an ISO date; Slovak plural 1 / 2–4 / 5+. */
    static String when(Context ctx, String iso) {
        boolean sk = sk(ctx);
        try {
            String[] p = iso.split("-");
            Calendar d = Calendar.getInstance(); d.clear(); d.set(Integer.parseInt(p[0]), Integer.parseInt(p[1]) - 1, Integer.parseInt(p[2].substring(0, 2)));
            Calendar t = Calendar.getInstance(); t.set(Calendar.HOUR_OF_DAY, 0); t.set(Calendar.MINUTE, 0); t.set(Calendar.SECOND, 0); t.set(Calendar.MILLISECOND, 0);
            long days = Math.round((d.getTimeInMillis() - t.getTimeInMillis()) / 86400000.0);
            if (days <= 0) return sk ? "dnes" : "today";
            if (days == 1) return sk ? "zajtra" : "tomorrow";
            if (sk) return "o " + days + (days < 5 ? " dni" : " dní");
            return "in " + days + " days";
        } catch (Exception e) { return ""; }
    }

    static String lunchLine(Context ctx) {
        JSONObject l = data(ctx).optJSONObject("lunch");
        if (l == null) return "";
        String letter = l.optString("letter", ""), name = l.optString("name", "");
        String day = when(ctx, l.optString("date", ""));
        if (letter.length() > 0) return t(ctx, "Lunch ", "Obed ") + letter + (name.length() > 0 ? " · " + name : "") + (day.equals("dnes") || day.equals("today") ? "" : " · " + day);
        return t(ctx, "Not signed in to lunch", "Nie si prihlásený na obed") + " · " + day;
    }

    static String homeworkLine(Context ctx) {
        JSONArray hw = data(ctx).optJSONArray("hw");
        if (hw == null || hw.length() == 0) return "";
        JSONObject h = hw.optJSONObject(0);
        if (h == null) return "";
        String due = "";
        long d = h.optLong("d", 0);
        if (d > 0) { Calendar c = Calendar.getInstance(); c.setTimeInMillis(d); due = when(ctx, c.get(Calendar.YEAR) + "-" + (c.get(Calendar.MONTH) + 1) + "-" + c.get(Calendar.DAY_OF_MONTH)); }
        String more = hw.length() > 1 ? "  +" + (hw.length() - 1) : "";
        return t(ctx, "Homework: ", "Úloha: ") + h.optString("x", "") + (due.length() > 0 ? " · " + due : "") + more;
    }

    static String testLine(Context ctx) {
        JSONObject t = data(ctx).optJSONObject("test");
        if (t == null) return "";
        String k = t.optString("k", "");
        return t(ctx, "Test ", "Test ") + t.optString("s", "") + (k.length() > 0 ? " · " + k : "") + " · " + when(ctx, t.optString("date", ""));
    }
}
