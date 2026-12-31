#!/usr/bin/env bash
# =============================================================
# Dungeon Legends — بناء APK بدون Gradle
# aapt2 -> javac/ecj -> d8 -> zipalign -> apksigner
#
# متغيرات البيئة (اختيارية):
#   ANDROID_HOME    مسار Android SDK
#   VERSION_CODE    رقم الإصدار (افتراضي 1)
#   VERSION_NAME    اسم الإصدار (افتراضي 1.0.1)
#   ECJ_JAR         مسار ecj.jar إذا لم يكن javac متوفراً
# =============================================================
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE"

VERSION_CODE="${VERSION_CODE:-1}"
VERSION_NAME="${VERSION_NAME:-1.0.1}"
OUT_DIR="out"
OUT_APK="$OUT_DIR/DungeonLegends-v${VERSION_NAME}.apk"

# ---- 1) تحديد مسارات أدوات الـ SDK
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [ -z "$SDK" ]; then
  for d in /usr/local/lib/android/sdk "$HOME/Android/Sdk" /opt/android-sdk "$HOME/sdk/android"; do
    if [ -d "$d" ]; then SDK="$d"; break; fi
  done
fi

BT=""
if [ -n "$SDK" ]; then
  BT="$(ls -d "$SDK"/build-tools/*/ 2>/dev/null | sort -V | tail -1 || true)"
fi
AAPT2="${AAPT2:-${BT}aapt2}"
D8="${D8:-${BT}d8}"
APKSIGNER="${APKSIGNER:-${BT}apksigner}"
ZIPALIGN="${ZIPALIGN:-${BT}zipalign}"
ANDROID_JAR="${ANDROID_JAR:-$(ls "$SDK"/platforms/android-*/android.jar 2>/dev/null | sort -V | tail -1 || true)}"

MISSING=0
for f in "$AAPT2" "$D8" "$APKSIGNER" "$ZIPALIGN" "$ANDROID_JAR"; do
  if [ ! -f "$f" ]; then echo "ERROR: أداة مفقودة: $f" >&2; MISSING=1; fi
done
if [ "$MISSING" = 1 ]; then
  echo "حدد ANDROID_HOME أو المسارات يدوياً (AAPT2/D8/APKSIGNER/ZIPALIGN/ANDROID_JAR)" >&2
  exit 1
fi
echo "== SDK: $SDK"
echo "== build-tools: $BT"

# ---- 2) نسخ ملفات اللعبة من جذر المستودع
mkdir -p assets/www build/gen build/classes build/dex "$OUT_DIR"
for f in index.html sk-style.css; do
  if [ -f "../$f" ]; then cp "../$f" "assets/www/$f"; fi
done
# ملفات محرك اللعب (تُحمّل محلياً داخل التطبيق — لا اتصال خارجي)
mkdir -p assets/www/game
cp -r ../game/* assets/www/game/
# معرف عميل جوجل (اختياري — انظر SETUP.md)؛ وبدونه يظهر أن الدخول غير مُعد
if [ -f ../google-client-id.txt ]; then cp ../google-client-id.txt assets/www/google-client-id.txt; else touch assets/www/google-client-id.txt; fi
# أوراق الرسومات البكسلية (فن اللعبة — إلزامية داخل الحزمة)
if [ -d ../assets/pixel/sheets ]; then
  mkdir -p assets/www/assets/pixel/sheets
  cp ../assets/pixel/sheets/*.png assets/www/assets/pixel/sheets/
else
  echo "ERROR: ../assets/pixel/sheets غير موجود — فن اللعبة مفقود" >&2
  exit 1
fi

# ---- 3) توليد أيقونة التطبيق
# ملاحظة: على بعض الأنظمة (ubuntu 24.04 مثلاً) يرفض pip التثبيت العام
# بسبب PEP 668، لذلك نجرّب خيارات متعددة، وإن فشل كلها نستخدم أيقونات جاهزة إن وُجدت.
if ! python3 -c "import PIL" >/dev/null 2>&1; then
  python3 -m pip install --quiet pillow \
    || python3 -m pip install --quiet --break-system-packages pillow \
    || pip3 install --quiet pillow \
    || true
fi
if python3 -c "import PIL" >/dev/null 2>&1; then
  python3 tools/make_icon.py
else
  if ls res/mipmap-*/ic_launcher.png >/dev/null 2>&1; then
    echo "== PIL غير متوفر — استخدام أيقونات res/mipmap-* الموجودة"
  else
    echo "ERROR: Pillow غير متوفر ولا توجد أيقونات جاهزة في res/mipmap-*" >&2
    exit 1
  fi
fi

# ---- 4) ترجمة الموارد وربطها
rm -rf build/res build/res.zip build/gen
mkdir -p build/gen
"$AAPT2" compile --dir res -o build/res.zip
rm -f build/app.unaligned.apk
"$AAPT2" link -o build/app.unaligned.apk \
  -I "$ANDROID_JAR" \
  --manifest AndroidManifest.xml \
  --java build/gen \
  -A assets \
  --min-sdk-version 21 --target-sdk-version 34 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
  --auto-add-overlay \
  build/res.zip

# ---- 5) ترجمة Java (javac أو ecj)
find src build/gen -name "*.java" > build/sources.txt
SRCS="$(cat build/sources.txt | tr '\n' ' ')"
if command -v javac >/dev/null 2>&1; then
  echo "== compile: javac"
  javac -source 1.8 -target 1.8 -encoding UTF-8 -nowarn \
        -bootclasspath "$ANDROID_JAR" -d build/classes $SRCS
else
  ECJ="${ECJ_JAR:-tools/ecj.jar}"
  if [ ! -f "$ECJ" ]; then
    echo "ERROR: لا يوجد javac ولا $ECJ (نزّل ecj.jar وحدد ECJ_JAR)" >&2
    exit 1
  fi
  echo "== compile: ecj ($ECJ)"
  java -jar "$ECJ" -source 1.8 -target 1.8 -encoding UTF-8 -nowarn \
        -bootclasspath "$ANDROID_JAR" -d build/classes $SRCS
fi

# ---- 6) تحويل إلى dex
CLASSES="$(find build/classes -name "*.class" | tr '\n' ' ')"
rm -f build/dex/classes.dex
"$D8" --release --lib "$ANDROID_JAR" --min-api 21 --output build/dex $CLASSES

# ---- 7) الحزم والمحاذاة
cp build/app.unaligned.apk build/app.unsigned.apk
(cd build && zip -qj app.unsigned.apk dex/classes.dex)
"$ZIPALIGN" -f 4 build/app.unsigned.apk build/app.aligned.apk

# ---- 8) مفتاح التوقيع
# الأولوية لمتغيرات البيئة القادمة من GitHub Actions Secrets:
#   ANDROID_KEYSTORE_BASE64   محتوى المخزن بصيغة base64
#   ANDROID_KEYSTORE_PASSWORD كلمة مرور المخزن
#   ANDROID_KEY_ALIAS         اسم المفتاح داخل المخزن
#   ANDROID_KEY_PASSWORD      كلمة مرور المفتاح
# لا تُطبع أي قيمة سرية في المخرجات.
SIGN_MODE="debug"
SIGN_KS="debug.keystore"
SIGN_ALIAS="dungeon"
SIGN_KS_PASS="android"
SIGN_KEY_PASS="android"

if [ -n "${ANDROID_KEYSTORE_BASE64:-}" ]; then
  : "${ANDROID_KEYSTORE_PASSWORD:?ANDROID_KEYSTORE_PASSWORD مطلوب}"
  : "${ANDROID_KEY_ALIAS:?ANDROID_KEY_ALIAS مطلوب}"
  SIGN_KS="$(mktemp -t dl-signing-XXXXXX)"
  chmod 600 "$SIGN_KS"
  printf '%s' "$ANDROID_KEYSTORE_BASE64" | base64 -d > "$SIGN_KS"
  SIGN_MODE="release"
  SIGN_ALIAS="$ANDROID_KEY_ALIAS"
  SIGN_KS_PASS="$ANDROID_KEYSTORE_PASSWORD"
  SIGN_KEY_PASS="${ANDROID_KEY_PASSWORD:-$ANDROID_KEYSTORE_PASSWORD}"
  echo "== signing: release key (from secrets)"
else
  if [ ! -f "$SIGN_KS" ]; then
    keytool -genkeypair -keystore "$SIGN_KS" -storepass "$SIGN_KS_PASS" -keypass "$SIGN_KEY_PASS" \
      -alias "$SIGN_ALIAS" -keyalg RSA -keysize 2048 -validity 10000 \
      -dname "CN=Dungeon Legends, OU=Game, O=dungeon-legends, C=SA"
  fi
  echo "== signing: DEBUG key — أسرار التوقيع غير مضبوطة، لا تنشر هذا الـ APK كتحديث"
fi

# ---- 9) التوقيع والتحقق
export DL_KS_PASS="$SIGN_KS_PASS" DL_KEY_PASS="$SIGN_KEY_PASS"
"$APKSIGNER" sign --ks "$SIGN_KS" \
  --ks-pass env:DL_KS_PASS --key-pass env:DL_KEY_PASS \
  --ks-key-alias "$SIGN_ALIAS" --out "$OUT_APK" build/app.aligned.apk
unset DL_KS_PASS DL_KEY_PASS
if [ "$SIGN_MODE" = "release" ]; then rm -f "$SIGN_KS"; fi
"$APKSIGNER" verify --print-certs "$OUT_APK"
echo "----"
"$AAPT2" dump badging "$OUT_APK" > build/badging.txt
head -4 build/badging.txt
echo "----"
du -h "$OUT_APK"
echo "BUILD OK -> $OUT_APK"
