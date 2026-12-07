package com.notesino.app;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.webkit.JavascriptInterface;

/**
 * Exposed to the page as window.NotesinoNative. The web app calls
 * saveTimetable() every time the Timetable tab changes so the home-screen
 * widget (which cannot run the WebView's JS) can read the same data.
 */
class TimetableBridge {

    private final Context appContext;

    private final MainActivity activity;

    TimetableBridge(Context context) {
        this.appContext = context.getApplicationContext();
        this.activity = context instanceof MainActivity ? (MainActivity) context : null;
    }

    @JavascriptInterface
    public void saveTimetable(String json) {
        if (json == null) return;
        TimetableStore.save(appContext, json);
        TimetableWidgetProvider.refreshAll(appContext);
    }

    /** Shows a notification now (the WebView has no web Notification API). */
    @JavascriptInterface
    public void notify(String title, String body, String tag) {
        Reminders.show(appContext, title, body, tag);
    }

    /** Hands over upcoming reminders as JSON [{id, at, title, body}]; Android shows them on time, app open or not. */
    @JavascriptInterface
    public int schedule(String json) {
        Reminders.scheduleAll(appContext, json);
        return Reminders.count(appContext);
    }

    /** "granted", "denied" or "default" */
    @JavascriptInterface
    public String notifyState() {
        return Reminders.state(appContext);
    }

    /** Asks for permission to notify (Android 13+); the answer arrives through window.NotesinoNativeNotify. */
    @JavascriptInterface
    public void requestNotify() {
        if (activity != null) activity.runOnUiThread(new Runnable() { @Override public void run() { activity.askNotifyPermission(); } });
    }

    /** Opens an http(s) link (e.g. a Google Calendar "create event" link
     *  from the Reminders tab) in the matching app or the browser. */
    @JavascriptInterface
    public void openExternal(String url) {
        if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) return;
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            appContext.startActivity(intent);
        } catch (Exception ignored) {
        }
    }
}
