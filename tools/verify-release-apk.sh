#!/usr/bin/env bash
# =============================================================
# Dungeon Legends — تحقق ما بعد البناء لإصدار Release
# يفتح الـ APK الناتج ويتأكد أن:
#   1) ملفات JS داخل الحزمة معماة فعلاً (تسمية _0x + لا تعليقات مصدر)
#   2) ملفات المستودع لم تُمَس (التعمية على النسخة المؤقتة فقط)
#   3) اللعبة تعمل داخل الملفات المُعمّاة (test/obfuscated-smoke.js)
# أي فشل يوقف البناء برسالة واضحة قبل نشر الإصدار.
# الاستخدام: tools/verify-release-apk.sh <مسار الـ APK> <جذر المستودع>
# =============================================================
set -euo pipefail

APK="$1"
ROOT="${2:-..}"
TMP="$(mktemp -d -t dl-verify-XXXXXX)"
trap 'rm -rf "$TMP"' EXIT

fail() { echo "❌ VERIFY FAILED: $1" >&2; exit 1; }

[ -f "$APK" ] || fail "ملف الـ APK غير موجود: $APK"

echo "== تحقق 1: فك الحزمة والتحقق من تعمية ملفات JS"
unzip -q -o "$APK" 'assets/www/game/*' -d "$TMP" || fail "فشل فك الـ APK — حزمة تالفة؟"

JS_COUNT=$(find "$TMP/assets/www/game" -name '*.js' | wc -l)
[ "$JS_COUNT" -ge 10 ] || fail "عدد ملفات JS داخل الحزمة غير متوقع ($JS_COUNT)"

OBF=0; PLAIN=0
for f in $(find "$TMP/assets/www/game" -name '*.js'); do
  if grep -q '_0x' "$f" && ! grep -q 'Central Balance Config' "$f"; then
    OBF=$((OBF+1))
  else
    PLAIN=$((PLAIN+1))
    echo "   ملف غير معمى: $(basename "$f")"
  fi
done
echo "== ملفات JS: $JS_COUNT — معمأة: $OBF — غير معمأة: $PLAIN"
[ "$PLAIN" -eq 0 ] || fail "توجد ملفات JS غير معماة داخل الـ APK — التعمية فشلت، إيقاف البناء"

echo "== تحقق 2: ملفات المستودع لم تُمَس (مقارنة checksums لقطة ما قبل التعمية)"
SNAP="$ROOT/android-app/build/pre-obfuscate.md5"
if [ -f "$SNAP" ]; then
  if (cd "$ROOT" && md5sum -c android-app/build/pre-obfuscate.md5 --quiet >/dev/null 2>&1); then
    echo "   مصدر المستودع مطابق للقطة ✓"
  else
    CHANGED=$( { cd "$ROOT" && md5sum -c android-app/build/pre-obfuscate.md5 2>/dev/null | grep -v ': OK' | wc -l; } || true)
    fail "كود المستودع تغيّر أثناء البناء ($CHANGED ملف) — التعمية كتبت فوق المصدر!"
  fi
else
  echo "   (لا توجد لقطة checksums — تخطي؛ هذه الحالة لا تحدث في سير العمل)"
fi

echo "== تحقق 3: تشغيل اللعبة المُعمّاة (تحميل + مرحلة + قتال + حفظ)"
node "$ROOT/test/obfuscated-smoke.js" "$TMP/assets/www/game"

echo "✅ VERIFY OK — الـ APK المُعمّى سليم وجاهز للنشر"
