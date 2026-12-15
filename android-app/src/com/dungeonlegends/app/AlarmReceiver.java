package com.dungeonlegends.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** ينطلق كل 6 ساعات: يفحص GitHub ويعرض إشعاراً عند توفر تحديث جديد */
public class AlarmReceiver extends BroadcastReceiver {
    @Override public void onReceive(final Context ctx, Intent intent) {
        final PendingResult r = goAsync();
        UpdateChecker.check(ctx.getApplicationContext(), new UpdateChecker.Callback() {
            @Override public void onResult(boolean newer, String tag, String title, String notes, String apkUrl, long sizeBytes) {
                if (newer) UpdateChecker.notifyUpdate(ctx.getApplicationContext(), tag, title, notes, apkUrl, sizeBytes);
                r.finish();
            }
        });
    }
}
