package com.dungeonlegends.app;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.File;

/**
 * شاشة التحديث: تُفتح من الإشعار (تنزيل تلقائي فوري) أو من زر "تحديث اللعبة"
 * داخل القائمة (فحص ثم تنزيل). تعرض شريط تقدم ثم تفتح مثبّت أندرويد.
 */
public class UpdateActivity extends Activity {

    private static final int REQ_INSTALL_PERM = 7001;

    private String tag = "", title = "", notes = "", apkUrl = "";
    private long size = 0;
    private boolean fromNotification = false;

    private TextView tvTitle, tvMeta, tvNotes, tvStatus;
    private Button btnRetry, btnPlay;
    private ProgressBar progress;

    private DownloadManager dm;
    private long downloadId = -1;
    private boolean downloading = false;

    private final Handler handler = new Handler(Looper.getMainLooper());

    private final Runnable poll = new Runnable() {
        @Override public void run() {
            if (downloading) { updateProgress(); handler.postDelayed(this, 400); }
        }
    };

    private final BroadcastReceiver onComplete = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (downloadId == -1) return;
            int st = statusOf(downloadId);
            if (st == DownloadManager.STATUS_RUNNING || st == DownloadManager.STATUS_PAUSED
                    || st == DownloadManager.STATUS_PENDING) return;
            downloading = false;
            handler.removeCallbacks(poll);
            if (st == DownloadManager.STATUS_SUCCESSFUL) {
                tvStatus.setText("تم التنزيل بنجاح — جاري فتح المثبّت...");
                openInstaller();
            } else {
                tvStatus.setText("فشل التنزيل. تحقق من اتصالك بالإنترنت ثم أعد المحاولة.");
                btnRetry.setVisibility(View.VISIBLE);
            }
        }
    };

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);

        Intent in = getIntent();
        if (in != null) {
            tag = orEmpty(in.getStringExtra("tag"));
            title = orEmpty(in.getStringExtra("title"));
            notes = orEmpty(in.getStringExtra("notes"));
            apkUrl = orEmpty(in.getStringExtra("url"));
            size = in.getLongExtra("size", 0);
            fromNotification = in.getBooleanExtra("auto", false);
        }

        buildUi();
        registerReceiver(onComplete, new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE));

        SharedPreferences p = getSharedPreferences("dl_updates", MODE_PRIVATE);
        long prev = p.getLong("pending_download", -1);
        if (prev != -1 && tag.isEmpty()) {
            tag = orEmpty(p.getString("pending_tag", ""));
            apkUrl = orEmpty(p.getString("pending_url", ""));
        }

        if (prev != -1) {
            int st = statusOf(prev);
            if (st == DownloadManager.STATUS_SUCCESSFUL) {
                downloadId = prev;
                populate();
                openInstaller(); // تنزيل سابق مكتمل — مباشرة إلى المثبّت
                return;
            }
            if (st == DownloadManager.STATUS_RUNNING || st == DownloadManager.STATUS_PAUSED
                    || st == DownloadManager.STATUS_PENDING) {
                downloadId = prev;
                downloading = true;
                populate();
                progress.setVisibility(View.VISIBLE);
                tvStatus.setText("استئناف التنزيل السابق...");
                handler.post(poll);
                return;
            }
        }

        if (!apkUrl.isEmpty()) {
            populate();
            if (fromNotification) startDownload(); // الضغط على الإشعار = التنزيل يبدأ فوراً
        } else {
            manualCheck();
        }
    }

    private static String orEmpty(String s) { return s == null ? "" : s; }

    /** فحص يدوي (زر "تحديث اللعبة" في القائمة) */
    private void manualCheck() {
        btnRetry.setVisibility(View.GONE);
        tvStatus.setText("جاري التحقق من التحديثات...");
        UpdateChecker.check(this, new UpdateChecker.Callback() {
            @Override public void onResult(boolean newer, String t, String ti, String no, String url, long sz) {
                if (isFinishing()) return;
                if (newer) {
                    tag = orEmpty(t);
                    title = orEmpty(ti);
                    notes = orEmpty(no);
                    apkUrl = orEmpty(url);
                    size = sz;
                    populate();
                    startDownload();
                } else if (orEmpty(t).isEmpty()) {
                    tvStatus.setText("تعذر التحقق من التحديثات — تأكد من اتصالك بالإنترنت.");
                    btnRetry.setVisibility(View.VISIBLE);
                } else {
                    tvStatus.setText("أنت تستخدم أحدث إصدار (" + UpdateChecker.installedVersion(UpdateActivity.this)
                            + ") — لا يوجد تحديث جديد.");
                }
            }
        });
    }

    private void populate() {
        tvTitle.setText(tag.isEmpty() ? "تحديث جديد متاح" : "تحديث جديد: " + tag);
        String meta = title.isEmpty() ? "" : title + "  —  ";
        if (size > 0) meta += String.format("%.1f", size / 1048576.0) + " MB";
        tvMeta.setText(meta.trim());
        if (!notes.isEmpty()) tvNotes.setText(notes);
    }

    private void startDownload() {
        if (apkUrl.isEmpty()) {
            tvStatus.setText("رابط التنزيل غير متوفر.");
            btnRetry.setVisibility(View.VISIBLE);
            return;
        }
        if (!apkUrl.endsWith(".apk")) {
            // لا يوجد ملف APK في الإصدار — افتح صفحة الإصدارات في المتصفح
            try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(apkUrl))); } catch (Exception ignored) { }
            finish();
            return;
        }
        try {
            String name = apkFileName();
            DownloadManager.Request req = new DownloadManager.Request(Uri.parse(apkUrl));
            req.setMimeType("application/vnd.android.package-archive");
            req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
            req.setTitle(name);
            req.setDescription("تحديث Dungeon Legends");
            req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            req.setAllowedOverMetered(true);
            req.setAllowedOverRoaming(true);
            downloadId = dm.enqueue(req);
            getSharedPreferences("dl_updates", MODE_PRIVATE).edit()
                    .putLong("pending_download", downloadId)
                    .putString("pending_tag", tag)
                    .putString("pending_url", apkUrl)
                    .apply();
            downloading = true;
            btnRetry.setVisibility(View.GONE);
            progress.setVisibility(View.VISIBLE);
            progress.setIndeterminate(true);
            tvStatus.setText("بدأ تنزيل التحديث...");
            handler.post(poll);
        } catch (Exception e) {
            tvStatus.setText("تعذر بدء التنزيل: " + e.getMessage());
            btnRetry.setVisibility(View.VISIBLE);
        }
    }

    private String apkFileName() {
        String t = tag.startsWith("v") ? tag : "v" + tag;
        return "DungeonLegends-" + t + ".apk";
    }

    private void updateProgress() {
        try {
            Cursor c = dm.query(new DownloadManager.Query().setFilterById(downloadId));
            if (c == null) return;
            if (c.moveToFirst()) {
                long total = c.getLong(c.getColumnIndex(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                long done = c.getLong(c.getColumnIndex(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                int st = c.getInt(c.getColumnIndex(DownloadManager.COLUMN_STATUS));
                if (total > 0) {
                    progress.setIndeterminate(false);
                    progress.setProgress((int) (done * 100 / total));
                    tvStatus.setText("جاري التنزيل... " + (int) (done * 100 / total)
                            + "%   " + mb(done) + " / " + mb(total) + " MB");
                }
                if (st == DownloadManager.STATUS_PAUSED) tvStatus.setText("التنزيل متوقف مؤقتاً — بانتظار الشبكة...");
            }
            c.close();
        } catch (Exception ignored) { }
    }

    private static String mb(long b) { return String.format("%.1f", b / 1048576.0); }

    private int statusOf(long id) {
        try {
            Cursor c = dm.query(new DownloadManager.Query().setFilterById(id));
            if (c != null) {
                try {
                    if (c.moveToFirst()) return c.getInt(c.getColumnIndex(DownloadManager.COLUMN_STATUS));
                } finally { c.close(); }
            }
        } catch (Exception ignored) { }
        return DownloadManager.STATUS_FAILED;
    }

    private void openInstaller() {
        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            tvStatus.setText("لتثبيت التحديث اسمح بـ \"تثبيت تطبيقات غير معروفة\" لهذا التطبيق، ثم اضغط متابعة.");
            btnRetry.setText("متابعة التثبيت");
            btnRetry.setVisibility(View.VISIBLE);
            try {
                startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName())), REQ_INSTALL_PERM);
            } catch (Exception e) {
                doOpenInstaller(); // أجهزة قديمة بلا شاشة الإذن
            }
            return;
        }
        doOpenInstaller();
    }

    private void doOpenInstaller() {
        try {
            Uri uri = dm.getUriForDownloadedFile(downloadId);
            if (uri == null && Build.VERSION.SDK_INT < 24) {
                uri = Uri.fromFile(new File(
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                        apkFileName()));
            }
            if (uri == null) {
                tvStatus.setText("لم يتم العثور على ملف التحديث — أعد التنزيل من جديد.");
                btnRetry.setVisibility(View.VISIBLE);
                return;
            }
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(i);
            tvStatus.setText("اضغط \"تثبيت\" في المثبّت لإتمام التحديث.");
        } catch (Exception e) {
            tvStatus.setText("تعذر فتح المثبّت — يمكنك تثبيت الملف يدوياً من مجلد Downloads.");
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_INSTALL_PERM) {
            if (Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls()) {
                doOpenInstaller();
            } else {
                tvStatus.setText("لم يتم منح إذن التثبيت. اسمح به من الإعدادات ثم اضغط متابعة.");
            }
        }
    }

    private void buildUi() {
        ScrollView scroll = new ScrollView(this);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setBackgroundColor(0xFF10131C);
        root.setPadding(dp(24), dp(30), dp(24), dp(30));

        LinearLayout.LayoutParams full =
                new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        full.bottomMargin = dp(14);

        tvTitle = new TextView(this);
        tvTitle.setTextSize(21);
        tvTitle.setTypeface(Typeface.DEFAULT_BOLD);
        tvTitle.setTextColor(0xFFFFD16B);
        tvTitle.setGravity(Gravity.CENTER);
        root.addView(tvTitle, full);

        tvMeta = new TextView(this);
        tvMeta.setTextSize(14);
        tvMeta.setTextColor(0xFF7ACB83);
        tvMeta.setGravity(Gravity.CENTER);
        root.addView(tvMeta, full);

        tvNotes = new TextView(this);
        tvNotes.setTextSize(13);
        tvNotes.setTextColor(0xFFC1CADA);
        tvNotes.setGravity(Gravity.CENTER);
        tvNotes.setLineSpacing(dp(3), 1.0f);
        root.addView(tvNotes, full);

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setVisibility(View.GONE);
        root.addView(progress, full);

        tvStatus = new TextView(this);
        tvStatus.setTextSize(14);
        tvStatus.setTextColor(0xFFF5F0DF);
        tvStatus.setGravity(Gravity.CENTER);
        root.addView(tvStatus, full);

        btnRetry = new Button(this);
        btnRetry.setText("إعادة المحاولة");
        btnRetry.setVisibility(View.GONE);
        btnRetry.setTextColor(0xFF211808);
        btnRetry.setBackgroundColor(0xFFE6AC42);
        btnRetry.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                if (downloadId != -1 && statusOf(downloadId) == DownloadManager.STATUS_SUCCESSFUL) openInstaller();
                else if (!apkUrl.isEmpty() && apkUrl.endsWith(".apk")) startDownload();
                else manualCheck();
            }
        });
        root.addView(btnRetry, full);

        btnPlay = new Button(this);
        btnPlay.setText("العودة إلى اللعبة");
        btnPlay.setBackgroundColor(0x00000000);
        btnPlay.setTextColor(0xFFC1CADA);
        btnPlay.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { finish(); }
        });
        root.addView(btnPlay, full);

        scroll.addView(root);
        setContentView(scroll);
    }

    private int dp(int d) { return Math.round(d * getResources().getDisplayMetrics().density); }

    @Override protected void onDestroy() {
        handler.removeCallbacks(poll);
        try { unregisterReceiver(onComplete); } catch (Exception ignored) { }
        super.onDestroy();
    }
}
