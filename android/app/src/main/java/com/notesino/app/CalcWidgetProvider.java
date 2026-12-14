package com.notesino.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;

import java.math.BigDecimal;

/**
 * Orbit's calculator on the Android home screen: the same keys and look as the calculator in the app.
 * Every key is a broadcast back to this provider; the expression of each widget is kept in
 * SharedPreferences, so it survives the launcher redrawing it. The app tells it the last result and
 * its language (TimetableBridge.saveCalc), so an empty widget shows the last answer and Slovak uses a
 * decimal comma. The expand key opens the full calculator in the app.
 */
public class CalcWidgetProvider extends AppWidgetProvider {

    static final String ACTION_KEY = "com.notesino.app.CALC_KEY";
    static final String PREFS = "orbit_calc";

    private static final int[] KEY_IDS = {
            R.id.k_ac, R.id.k_br, R.id.k_pct, R.id.k_div,
            R.id.k_7, R.id.k_8, R.id.k_9, R.id.k_mul,
            R.id.k_4, R.id.k_5, R.id.k_6, R.id.k_sub,
            R.id.k_1, R.id.k_2, R.id.k_3, R.id.k_add,
            R.id.k_bs, R.id.k_0, R.id.k_dot, R.id.k_eq
    };
    private static final String[] KEYS = {
            "ac", "br", "%", "/",
            "7", "8", "9", "*",
            "4", "5", "6", "-",
            "1", "2", "3", "+",
            "bs", "0", ".", "="
    };

    static void refreshAll(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, CalcWidgetProvider.class));
        for (int id : ids) update(context, mgr, id);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) update(context, mgr, id);
    }

    @Override
    public void onDeleted(Context context, int[] ids) {
        SharedPreferences.Editor e = prefs(context).edit();
        for (int id : ids) { e.remove("e_" + id); e.remove("j_" + id); e.remove("x_" + id); }
        e.apply();
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (!ACTION_KEY.equals(intent.getAction())) return;
        int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        String key = intent.getStringExtra("key");
        if (id == AppWidgetManager.INVALID_APPWIDGET_ID || key == null) return;
        press(context, id, key);
        update(context, AppWidgetManager.getInstance(context), id);
    }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    /** One key press, the same rules as the app's calculator. */
    static void press(Context context, int id, String key) {
        SharedPreferences p = prefs(context);
        String expr = p.getString("e_" + id, "");
        boolean just = p.getBoolean("j_" + id, false);
        String err = "";
        switch (key) {
            case "ac": expr = ""; just = false; break;
            case "bs": expr = expr.isEmpty() ? "" : expr.substring(0, expr.length() - 1); just = false; break;
            case "=":
                if (expr.isEmpty()) break;
                try {
                    BigDecimal v = CalcEngine.evaluate(expr);
                    String shown = CalcEngine.format(v, false);
                    expr = shown; just = true;
                    p.edit().putString("last", shown).apply();
                } catch (CalcEngine.CalcError e) { err = e.code; }
                break;
            case "br": {
                int open = count(expr, '('), close = count(expr, ')');
                char last = expr.isEmpty() ? ' ' : expr.charAt(expr.length() - 1);
                if (just) { expr = expr + "*("; just = false; }
                else if (open > close && (Character.isDigit(last) || last == '.' || last == ')' || last == '%')) expr += ")";
                else if (Character.isDigit(last) || last == '.' || last == ')') expr += "*(";
                else expr += "(";
                break;
            }
            default: expr = put(expr, key, just, p.getString("last", "")); just = false; break;
        }
        p.edit().putString("e_" + id, expr).putBoolean("j_" + id, just).putString("x_" + id, err).apply();
    }

    private static String put(String expr, String s, boolean just, String last) {
        boolean op = s.equals("+") || s.equals("-") || s.equals("*") || s.equals("/");
        if (just && !op && !s.equals("%")) expr = ""; /* a new number after "=" starts again */
        if (op && expr.isEmpty()) { if (s.equals("-")) return "-"; expr = last.isEmpty() ? "0" : last; }
        /* two operators in a row: the second replaces the first */
        if (op && !expr.isEmpty() && "+-*/".indexOf(expr.charAt(expr.length() - 1)) >= 0 && expr.length() > 1) expr = expr.substring(0, expr.length() - 1);
        if (s.equals(".")) {
            int i = expr.length();
            while (i > 0 && (Character.isDigit(expr.charAt(i - 1)) || expr.charAt(i - 1) == '.')) i--;
            String num = expr.substring(i);
            if (num.indexOf('.') >= 0) return expr;
            if (num.isEmpty()) s = "0.";
        }
        if (expr.length() >= 60) return expr;
        return expr + s;
    }

    private static int count(String s, char c) { int n = 0; for (int i = 0; i < s.length(); i++) if (s.charAt(i) == c) n++; return n; }

    private static String pretty(String s, boolean comma) {
        String t = s.replace('*', '×').replace('/', '÷').replace('-', '−');
        return comma ? t.replace('.', ',') : t;
    }

    static void update(Context context, AppWidgetManager mgr, int id) {
        SharedPreferences p = prefs(context);
        String expr = p.getString("e_" + id, "");
        boolean just = p.getBoolean("j_" + id, false);
        String err = p.getString("x_" + id, "");
        String last = p.getString("last", "");
        boolean sk = "sk".equals(p.getString("lang", ""));

        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_calc);
        v.setTextViewText(R.id.calc_expr, expr.isEmpty() ? "0" : pretty(expr, sk));
        String res = "";
        boolean isErr = false;
        if (!err.isEmpty()) { res = errorText(err, sk); isErr = true; }
        else if (expr.isEmpty()) res = last.isEmpty() ? "" : "= " + pretty(last, sk);
        else if (!just && expr.matches(".*[-+*/%()].*") && !expr.matches("^-?[0-9.]+$")) {
            try { res = "= " + pretty(CalcEngine.format(CalcEngine.evaluate(expr), false), sk); } catch (CalcEngine.CalcError e) { res = ""; }
        }
        v.setTextViewText(R.id.calc_res, res);
        v.setTextColor(R.id.calc_res, context.getResources().getColor(isErr ? R.color.calc_err : R.color.calc_muted));
        v.setTextViewText(R.id.k_dot, sk ? "," : ".");
        v.setContentDescription(R.id.k_bs, sk ? "Zmazať" : "Delete");
        v.setContentDescription(R.id.calc_open, sk ? "Otvoriť celú kalkulačku" : "Open full calculator");

        for (int i = 0; i < KEY_IDS.length; i++) {
            Intent k = new Intent(context, CalcWidgetProvider.class);
            k.setAction(ACTION_KEY);
            k.setData(Uri.parse("orbitcalc://w/" + id + "/" + i)); /* one PendingIntent per key and widget */
            k.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
            k.putExtra("key", KEYS[i]);
            PendingIntent pi = PendingIntent.getBroadcast(context, id * 32 + i, k, PendingIntent.FLAG_UPDATE_CURRENT);
            v.setOnClickPendingIntent(KEY_IDS[i], pi);
        }
        Intent open = new Intent(context, MainActivity.class);
        open.putExtra("open_calc", true);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        v.setOnClickPendingIntent(R.id.calc_open, PendingIntent.getActivity(context, 900000 + id, open, PendingIntent.FLAG_UPDATE_CURRENT));
        mgr.updateAppWidget(id, v);
    }

    static String errorText(String code, boolean sk) {
        if ("div0".equals(code)) return sk ? "Nulou sa deliť nedá" : "Can't divide by zero";
        return sk ? "Skontroluj zátvorky a znamienka" : "Check the brackets and signs";
    }
}
