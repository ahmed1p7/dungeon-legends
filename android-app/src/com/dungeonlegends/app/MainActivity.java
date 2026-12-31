package com.dungeonlegends.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;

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
    }
}
