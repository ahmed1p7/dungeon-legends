package com.dungeonlegends.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.File;

public class MainActivity extends Activity {

    private static final long OPEN_RECHECK_MS = 30L * 60 * 1000; // إعادة فحص كل 30 دقيقة أثناء اللعب
    private static final int REQ_NOTIF = 5001;

    static WebView webView; // للوصول من GoogleAuth (دفع نتيجة الدخول إلى JS)
    private GoogleAuth googleAuth;

    private WebView web;
    private Handler handler;
    private boolean gone = false;

    private final Runnable recheck = new Runnable() {
        @Override public void run() {
            if (gone) return;
            UpdateChecker.check(MainActivity.this, null);
            handler.postDelayed(this, OPEN_RECHECK_MS);
        }
    };

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        UpdateChecker.createChannel(this);
        UpdateChecker.scheduleAlarm(this);

        handler = new Handler(Looper.getMainLooper());

        // أندرويد 13+: طلب إذن الإشعارات ليصل تنبيه التحديث
        if (Build.VERSION.SDK_INT >= 33 &&
                checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, REQ_NOTIF);
        }

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new Bridge(), "AndroidUpdate");
        googleAuth = new GoogleAuth(this);
        web.addJavascriptInterface(new GoogleAuthBridge(), "AndroidAuth");
        webView = web;
        hideBars();
        setContentView(web);
        web.loadUrl("file:///android_asset/www/index.html");

        UpdateChecker.check(this, null); // فحص فوري عند فتح اللعبة
        handler.postDelayed(recheck, OPEN_RECHECK_MS);
    }

    @Override public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideBars();
    }

    private void hideBars() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION);
    }

    @Override public void onBackPressed() {
        if (web != null) {
            // نسمح للعبة بمعالجة الرجوع أولاً (إيقاف مؤقت / رجوع للقائمة) دون فقدان التقدم
            web.evaluateJavascript(
                    "(function(){try{return window.DLBack?window.DLBack():false}catch(e){return false}})()",
                    new ValueCallback<String>() {
                        @Override public void onReceiveValue(String value) {
                            if ("true".equals(value)) return; // استُهلك الرجوع داخل اللعبة
                            MainActivity.super.onBackPressed();
                        }
                    });
            return;
        }
        super.onBackPressed();
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        // عودة من متصفح جوجل بعد تسجيل الدخول (dungeonlegends://oauth2callback)
        if (googleAuth != null && intent != null && intent.getData() != null) {
            Uri uri = intent.getData();
            if ("dungeonlegends".equals(uri.getScheme())) {
                googleAuth.onOAuthRedirect(uri);
            }
        }
    }

    /** جسر JS: تسجيل الدخول بحساب جوجل (PKCE عبر المتصفح) */
    private class GoogleAuthBridge {
        @JavascriptInterface public boolean isConfigured() { return googleAuth.isConfigured(); }
        @JavascriptInterface public String getSavedAccount() { return googleAuth.getSavedAccount(); }
        @JavascriptInterface public void signIn() { googleAuth.signIn(); }
        @JavascriptInterface public void signOut() { googleAuth.signOut(); }
    }

    @Override protected void onDestroy() {
        gone = true;
        if (handler != null) handler.removeCallbacks(recheck);
        if (web != null) { web.stopLoading(); web.destroy(); web = null; }
        super.onDestroy();
    }

    /** جسر JS: زر "تحديث اللعبة" داخل قائمة الويب يستدعي فحص التحديث */
    private class Bridge {
        @JavascriptInterface public void check() {
            handler.post(new Runnable() {
                @Override public void run() {
                    startActivity(new Intent(MainActivity.this, UpdateActivity.class));
                }
            });
        }

        /* ---- In-game update flow (game/sk-updates.js): real progress inside the game UI ---- */

        @JavascriptInterface public String installedVersion() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (Exception e) { return ""; }
        }

        /** يبدأ تنزيل APK عبر DownloadManager — التقدم يُقرأ لاحقاً عبر progress() */
        @JavascriptInterface public boolean download(String url, String tag) {
            try {
                if (url == null || !url.endsWith(".apk")) return false;
                String t = (tag == null || tag.isEmpty()) ? "update" : (tag.startsWith("v") ? tag : "v" + tag);
                String name = "DungeonLegends-" + t + ".apk";
                DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                req.setMimeType("application/vnd.android.package-archive");
                req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
                req.setTitle(name);
                req.setDescription("تحديث Dungeon Legends");
                req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                req.setAllowedOverMetered(true);
                req.setAllowedOverRoaming(true);
                dlId = ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(req);
                getSharedPreferences("dl_updates", MODE_PRIVATE).edit()
                        .putLong("pending_download", dlId)
                        .putString("pending_tag", t)
                        .putString("pending_url", url)
                        .apply();
                return true;
            } catch (Exception e) { return false; }
        }

        /** حالة التنزيل الحالية بصيغة JSON: {"status":"running|paused|pending|success|failed","pct":..,"done":..,"total":..} */
        @JavascriptInterface public String progress() {
            try {
                if (dlId == -1) dlId = getSharedPreferences("dl_updates", MODE_PRIVATE).getLong("pending_download", -1);
                JSONObject o = new JSONObject();
                if (dlId == -1) { o.put("status", "failed"); return o.toString(); }
                DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                Cursor c = dm.query(new DownloadManager.Query().setFilterById(dlId));
                int st = DownloadManager.STATUS_FAILED;
                long done = 0, total = 0;
                if (c != null) {
                    try {
                        if (c.moveToFirst()) {
                            st = c.getInt(c.getColumnIndex(DownloadManager.COLUMN_STATUS));
                            done = c.getLong(c.getColumnIndex(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                            total = c.getLong(c.getColumnIndex(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                        }
                    } finally { c.close(); }
                }
                String status;
                if (st == DownloadManager.STATUS_SUCCESSFUL) status = "success";
                else if (st == DownloadManager.STATUS_FAILED) status = "failed";
                else if (st == DownloadManager.STATUS_PAUSED) status = "paused";
                else if (st == DownloadManager.STATUS_PENDING) status = "pending";
                else status = "running";
                o.put("status", status);
                o.put("done", done);
                o.put("total", total);
                o.put("pct", total > 0 ? (int) (done * 100 / total) : 0);
                return o.toString();
            } catch (Exception e) {
                try { return new JSONObject().put("status", "failed").toString(); } catch (Exception e2) { return "{}"; }
            }
        }

        /** يفتح مثبّت أندرويد للملف الذي تم تنزيله (بعد طلب إذن "مصادر غير معروفة" إن لزم) */
        @JavascriptInterface public void install() {
            handler.post(new Runnable() {
                @Override public void run() {
                    try {
                        if (dlId == -1) dlId = getSharedPreferences("dl_updates", MODE_PRIVATE).getLong("pending_download", -1);
                        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                            try {
                                startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                        Uri.parse("package:" + getPackageName())), REQ_INSTALL);
                            } catch (Exception e) { doOpenInstaller(); }
                            return;
                        }
                        doOpenInstaller();
                    } catch (Exception ignored) { }
                }
            });
        }
    }

    private static final int REQ_INSTALL = 7002;
    private long dlId = -1;

    private void doOpenInstaller() {
        try {
            DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            Uri uri = dm.getUriForDownloadedFile(dlId);
            if (uri == null && Build.VERSION.SDK_INT < 24) {
                SharedPreferences p = getSharedPreferences("dl_updates", MODE_PRIVATE);
                String t = p.getString("pending_tag", "update");
                uri = Uri.fromFile(new File(
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                        "DungeonLegends-" + (t.startsWith("v") ? t : "v" + t) + ".apk"));
            }
            if (uri == null) return;
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(i);
        } catch (Exception ignored) { }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_INSTALL) {
            if (Build.VERSION.SDK_INT < 26) { doOpenInstaller(); return; }
            try {
                if (getPackageManager().canRequestPackageInstalls()) doOpenInstaller();
            } catch (Exception ignored) { }
        }
    }
}
