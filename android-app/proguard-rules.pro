# Dungeon Legends — قواعد R8/ProGuard لإصدار Release
# الهدف: تقليص الكود دون كسر:
#   1) مكونات Manifest (نشاطات/مستقبلات يلتقطها النظام بالاسم)
#   2) جسر WebView (@JavascriptInterface) — تُستدعى من JavaScript بالاسم
#   3) ردود الأحداث (Callbacks) التي يلتقطها أندرويد

# كل فئات التطبيق — صغيرة أصلاً ويستدعيها النظام/الـ WebView بالأسماء
-keep class com.dungeonlegends.app.** { *; }

# أي صنف يحمل JavascriptInterface: طرقه تُستدعى عبر JS reflection
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclasseswithmembernames class * {
    @android.webkit.JavascriptInterface <methods>;
}

# الحفاظ على أسماء ردود الأحداث للنشاطات والمستقبلات (يستدعيها النظام)
-keepclassmembers class * extends android.app.Activity {
    public void onCreate(android.os.Bundle);
    public void onActivityResult(int,int,android.content.Intent);
    public void onNewIntent(android.content.Intent);
    protected void onDestroy();
}
-keepclassmembers class * extends android.content.BroadcastReceiver {
    public void onReceive(android.content.Context,android.content.Intent);
}

# الكائنات التي تمر عبر جسر JS تحتاج مُنشئاتها
-keepclassmembers class com.dungeonlegends.app.** {
    <init>();
}

-dontwarn android.webkit.**
-dontwarn java.lang.invoke.**
