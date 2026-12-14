package com.notesino.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {

    private static final int FILE_REQUEST = 41;
    private static final int NOTIFY_REQUEST = 42;

    private WebView webView;
    private boolean pageReady;
    /** a tab to open once the page has loaded ("timetable" from the widget, "reminders" from a notification) */
    private String openTabOnLoad;
    private ValueCallback<Uri[]> fileCallback;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN,
                WindowManager.LayoutParams.FLAG_FULLSCREEN);

        openTabOnLoad = tabFrom(getIntent());

        webView = new WebView(this);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);

        webView.addJavascriptInterface(new TimetableBridge(this), "NotesinoNative");
        webView.setWebChromeClient(new WebChromeClient() {
            /* <input type="file">: photos, profile picture, importing. Without this the WebView ignores the tap. */
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent pick;
                try {
                    pick = params.createIntent();
                } catch (Exception e) {
                    pick = new Intent(Intent.ACTION_GET_CONTENT);
                    pick.addCategory(Intent.CATEGORY_OPENABLE);
                    pick.setType("*/*");
                }
                if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                    pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                }
                try {
                    startActivityForResult(Intent.createChooser(pick, null), FILE_REQUEST);
                } catch (Exception e) {
                    fileCallback = null;
                    callback.onReceiveValue(null);
                    return false;
                }
                return true;
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                pageReady = true;
                openPendingTab();
            }
        });

        webView.loadUrl("file:///android_asset/index.html");
        Reminders.restore(this);
    }

    /* The app is single-task: a widget or notification tap while it is open arrives here, not in onCreate. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String tab = tabFrom(intent);
        if (tab != null) {
            openTabOnLoad = tab;
            if (pageReady) openPendingTab();
        }
    }

    private static String tabFrom(Intent intent) {
        if (intent == null) return null;
        if (intent.getBooleanExtra("open_timetable", false)) return "timetable";
        if (intent.getBooleanExtra("open_reminders", false)) return "reminders";
        if (intent.getBooleanExtra("open_calc", false)) return "calc";
        return null;
    }

    private void openPendingTab() {
        if (openTabOnLoad == null || webView == null) return;
        String tab = openTabOnLoad;
        openTabOnLoad = null;
        if ("calc".equals(tab)) { webView.evaluateJavascript("window.NsCalc&&window.NsCalc.open();", null); return; }
        webView.evaluateJavascript(
                "(function(){var b=document.querySelector('.tab[data-tab=\"" + tab + "\"]');if(b)b.click();})();",
                null);
    }

    /** Android 13+ asks before an app may show notifications. */
    void askNotifyPermission() {
        if (Build.VERSION.SDK_INT >= 33) {
            Reminders.markAsked(this);
            requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, NOTIFY_REQUEST);
        } else {
            reportNotifyState();
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode == NOTIFY_REQUEST) reportNotifyState();
    }

    private void reportNotifyState() {
        if (webView == null) return;
        String state = Reminders.state(this);
        webView.evaluateJavascript("window.NotesinoNativeNotify&&window.NotesinoNativeNotify('" + state + "')", null);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != FILE_REQUEST) {
            super.onActivityResult(requestCode, resultCode, data);
            return;
        }
        if (fileCallback == null) return;
        Uri[] result = null;
        if (resultCode == RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null && clip.getItemCount() > 0) {
                result = new Uri[clip.getItemCount()];
                for (int i = 0; i < clip.getItemCount(); i++) result[i] = clip.getItemAt(i).getUri();
            } else if (data.getData() != null) {
                result = new Uri[] { data.getData() };
            }
        }
        fileCallback.onReceiveValue(result);
        fileCallback = null;
    }

    @Override
    public void onBackPressed() {
        if (webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
