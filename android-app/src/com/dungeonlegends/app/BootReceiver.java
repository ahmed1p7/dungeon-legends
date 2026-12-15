package com.dungeonlegends.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** بعد إعادة تشغيل الهاتف: إعادة ضبط منبّه الفحص الدوري */
public class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context ctx, Intent intent) {
        if (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) {
            UpdateChecker.scheduleAlarm(ctx);
        }
    }
}
