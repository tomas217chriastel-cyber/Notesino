package com.notesino.app;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import android.util.Base64;
import android.webkit.JavascriptInterface;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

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

    /** The app's last calculator result and language, for the home-screen calculator ({"last":"42","lang":"sk"}). */
    @JavascriptInterface
    public void saveCalc(String json) {
        if (json == null) return;
        try {
            org.json.JSONObject o = new org.json.JSONObject(json);
            appContext.getSharedPreferences(CalcKeys.PREFS, Context.MODE_PRIVATE).edit()
                    .putString("last", o.optString("last", "")).putString("lang", o.optString("lang", "")).apply();
            TimetableWidgetProvider.refreshAll(appContext);
        } catch (org.json.JSONException e) { /* ignore a bad message */ }
    }

    /** Lunch, homework, the next test and the language for the Orbit widget's Today tab. */
    @JavascriptInterface
    public void saveWidget(String json) {
        if (json == null) return;
        OrbitData.save(appContext, json);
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

    /** An EduPage attachment from the page (base64): saved to the app's cache, then
     *  opened in the phone's viewer, or for a PDF with "print", sent to Android printing. */
    @JavascriptInterface
    public boolean openFile(String b64, String name, String mime, String how) {
        if (b64 == null || b64.length() > 40_000_000) return false;
        String safe = name == null ? "" : name.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_").trim();
        if (safe.isEmpty() || safe.startsWith(".")) safe = "file";
        if (safe.length() > 100) safe = safe.substring(safe.length() - 100);
        final File f = new File(FileShareProvider.dir(appContext), safe);
        try (OutputStream out = new FileOutputStream(f)) {
            out.write(Base64.decode(b64, Base64.DEFAULT));
        } catch (Exception e) {
            return false;
        }
        final String type = mime == null || mime.isEmpty() ? "application/octet-stream" : mime;
        final String title = safe;
        if ("print".equals(how) && type.contains("pdf") && activity != null && Build.VERSION.SDK_INT >= 19) {
            activity.runOnUiThread(new Runnable() { @Override public void run() {
                try {
                    PrintManager pm = (PrintManager) activity.getSystemService(Context.PRINT_SERVICE);
                    pm.print(title, new PdfFileAdapter(f, title), null);
                } catch (Exception e) {
                    view(f, type);
                }
            } });
            return true;
        }
        return view(f, type);
    }

    private boolean view(File f, String type) {
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(FileShareProvider.uriFor(f), type);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            Intent chooser = Intent.createChooser(intent, null);
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            appContext.startActivity(chooser);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** Prints a PDF file as it is. */
    static class PdfFileAdapter extends PrintDocumentAdapter {
        private final File file;
        private final String title;
        PdfFileAdapter(File file, String title) { this.file = file; this.title = title; }

        @Override
        public void onLayout(PrintAttributes oldA, PrintAttributes newA, CancellationSignal cancel, LayoutResultCallback cb, Bundle extras) {
            if (cancel.isCanceled()) { cb.onLayoutCancelled(); return; }
            cb.onLayoutFinished(new PrintDocumentInfo.Builder(title).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build(), true);
        }

        @Override
        public void onWrite(PageRange[] pages, ParcelFileDescriptor dest, CancellationSignal cancel, WriteResultCallback cb) {
            try (InputStream in = new FileInputStream(file); OutputStream out = new FileOutputStream(dest.getFileDescriptor())) {
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) > 0) {
                    if (cancel.isCanceled()) { cb.onWriteCancelled(); return; }
                    out.write(buf, 0, n);
                }
                cb.onWriteFinished(new PageRange[] { PageRange.ALL_PAGES });
            } catch (Exception e) {
                cb.onWriteFailed(e.getMessage());
            }
        }
    }
}
