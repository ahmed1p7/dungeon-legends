package com.dungeonlegends.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Scanner;

/**
 * نظام التحديث التلقائي: يفحص أحدث إصدار من مستودع GitHub عبر Releases API،
 * وعند وجود نسخة أحدث يعرض إشعاراً — الضغط عليه يبدأ تنزيل التحديث مباشرة.
 */
public class UpdateChecker {

    public interface Callback {
        void onResult(boolean newer, String tag, String title, String notes, String apkUrl, long sizeBytes);
    }

    public static final String REPO_API = "https://api.github.com/repos/ahmed1p7/dungeon-legends/releases/latest";
    public static final String REPO_PAGE = "https://github.com/ahmed1p7/dungeon-legends/releases/latest";
    public static final String CHANNEL_ID = "updates";

    /** فحص غير متزامن. عندما يكون cb == null يعرض الإشعار تلقائياً عند توفر تحديث */
    public static void check(final Context ctx, final Callback cb) {
        new Thread(new Runnable() {
            @Override public void run() {
                JSONObject rel = fetchRelease();
                boolean newer = false;
                String tag = "", title = "", notes = "", url = "";
                long size = 0;
                if (rel != null) {
                    try {
                        tag = rel.optString("tag_name", "");
                        title = rel.optString("name", tag);
                        notes = rel.optString("body", "");
                        if (rel.has("assets")) {
                            for (int i = 0; i < rel.getJSONArray("assets").length(); i++) {
                                JSONObject a = rel.getJSONArray("assets").getJSONObject(i);
                                if (a.optString("name", "").endsWith(".apk")) {
                                    url = a.optString("browser_download_url", "");
                                    size = a.optLong("size", 0);
                                    break;
                                }
                            }
                        }
                        if (url.isEmpty()) url = rel.optString("html_url", REPO_PAGE);
                        newer = !tag.isEmpty() && isNewer(ctx, tag);
                    } catch (Exception ignored) { }
                }
                final boolean fNewer = newer;
                final String fTag = tag, fTitle = title, fNotes = notes, fUrl = url;
                final long fSize = size;
                Handler h = new Handler(Looper.getMainLooper());
                if (cb == null) {
                    if (fNewer) h.post(new Runnable() {
                        @Override public void run() { notifyUpdate(ctx, fTag, fTitle, fNotes, fUrl, fSize); }
                    });
                } else {
                    h.post(new Runnable() {
                        @Override public void run() { cb.onResult(fNewer, fTag, fTitle, fNotes, fUrl, fSize); }
                    });
                }
            }
        }, "dl-update-check").start();
    }

    /** جلب أحدث إصدار من GitHub (بدون مصادقة — مستودع عام) */
    private static JSONObject fetchRelease() {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(REPO_API).openConnection();
            c.setRequestProperty("Accept", "application/vnd.github+json");
            c.setRequestProperty("User-Agent", "DungeonLegends-App");
            c.setConnectTimeout(10000);
            c.setReadTimeout(10000);
            if (c.getResponseCode() != 200) return null;
            InputStream is = c.getInputStream();
            Scanner sc = new Scanner(is, StandardCharsets.UTF_8.name()).useDelimiter("\\A");
            String body = sc.hasNext() ? sc.next() : "";
            is.close();
            return new JSONObject(body);
        } catch (Exception e) {
            return null;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** إصدار التطبيق المثبّت حالياً */
    public static String installedVersion(Context ctx) {
        try {
            PackageInfo pi = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            return pi.versionName == null ? "" : pi.versionName;
        } catch (Exception e) {
            return "";
        }
    }

    /** مقارنة رقمية: هل tag (مثل v1.0.5) أحدث من الإصدار المثبّت؟ */
    public static boolean isNewer(Context ctx, String releaseTag) {
        String cur = installedVersion(ctx);
        String a = releaseTag.toLowerCase().startsWith("v") ? releaseTag.substring(1) : releaseTag;
        String b = cur.toLowerCase().startsWith("v") ? cur.substring(1) : cur;
        int[] x = parse(a), y = parse(b);
        if (x != null && y != null && x.length > 0 && y.length > 0) {
            int n = Math.max(x.length, y.length);
            for (int i = 0; i < n; i++) {
                int p = i < x.length ? x[i] : 0;
                int q = i < y.length ? y[i] : 0;
                if (p > q) return true;
                if (p < q) return false;
            }
            return false; // متساويان
        }
        return !a.equals(b); // عند تعذر التحليل: أي اختلاف يُعتبر تحديثاً
    }

    private static int[] parse(String v) {
        try {
            String[] parts = v.trim().split("\\.");
            int[] out = new int[parts.length];
            for (int i = 0; i < parts.length; i++) out[i] = Integer.parseInt(parts[i].trim());
            return out;
        } catch (Exception e) {
            return null;
        }
    }

    /** إشعار التحديث — الضغط عليه يفتح شاشة التنزيل ويبدأ التنزيل فوراً */
    public static void notifyUpdate(Context ctx, String tag, String title, String notes, String url, long size) {
        if (tag == null || tag.isEmpty()) return;
        SharedPreferences p = ctx.getSharedPreferences("dl_updates", Context.MODE_PRIVATE);
        if (tag.equals(p.getString("last_notified", ""))) return; // عدم تكرار الإشعار لنفس الإصدار
        p.edit().putString("last_notified", tag).apply();

        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        PendingIntent pi = PendingIntent.getActivity(ctx, 0,
                new Intent(ctx, UpdateActivity.class)
                        .putExtra("tag", tag).putExtra("title", title)
                        .putExtra("notes", notes).putExtra("url", url)
                        .putExtra("size", size).putExtra("auto", true)
                        .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                piFlags());

        String txt = "تحديث جديد " + tag + " — اضغط لبدء التنزيل";
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(ctx, CHANNEL_ID)
                : new Notification.Builder(ctx);
        b.setSmallIcon(R.drawable.ic_stat_update)
                .setContentTitle("Dungeon Legends")
                .setContentText(txt)
                .setStyle(new Notification.BigTextStyle().bigText(txt + (notes.isEmpty() ? "" : "\n" + notes)))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setCategory(Notification.CATEGORY_RECOMMENDATION)
                .setColor(0xFF7ACB83);
        nm.notify(1001, b.build());
    }

    public static void createChannel(Context ctx) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "تنبيهات التحديث", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("إشعار عند توفر تحديث جديد للعبة");
            nm.createNotificationChannel(ch);
        }
    }

    /** فحص خلفي كل 6 ساعات (أول فحص بعد ساعة من فتح اللعبة) */
    public static void scheduleAlarm(Context ctx) {
        Intent i = new Intent(ctx, AlarmReceiver.class);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 42, i, piFlags());
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        long first = System.currentTimeMillis() + 60L * 60 * 1000;
        long period = 6L * 60 * 60 * 1000;
        am.setInexactRepeating(AlarmManager.RTC_WAKEUP, first, period, pi);
    }

    private static int piFlags() {
        int f = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) f |= PendingIntent.FLAG_IMMUTABLE;
        return f;
    }
}
