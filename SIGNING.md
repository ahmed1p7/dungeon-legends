# إعداد مفتاح توقيع الـ APK (GitHub Secrets)

خطوات مبسطة — تُعمل مرة واحدة فقط. المفتاح لا يُرفع للمستودع أبداً، يبقى في GitHub Secrets.

## 1) إنشاء مفتاح التوقيع (على جهازك)
يتطلب Java (JDK) المثبت. في الطرفية:

```bash
keytool -genkeypair -v \
  -keystore dungeon-legends.keystore \
  -alias dungeon \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass كلمة_مرور_قوية -keypass نفس_كلمة_المرور \
  -dname "CN=Dungeon Legends, OU=Game, O=dungeon-legends, C=SA"
```

احتفظ بالملف `dungeon-legends.keystore` في مكان آمن خارج المستودع.
⚠️ إذا فُقد المفتاح لا يمكن تحديث اللعبة المثبتة على الأجهزة (تحديث بتوقيع مختلف يرفضه أندرويد).

## 2) تحويل المفتاح إلى Base64

```bash
base64 -w0 dungeon-legends.keystore > keystore.b64
```

(على macOS استخدم `base64 -i dungeon-legends.keystore -o keystore.b64`)

## 3) رفع الأسرار إلى GitHub
افتح المستودع → Settings → Secrets and variables → Actions → New repository secret، وأضف الأربعة:

| الاسم | القيمة |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | محتوى ملف `keystore.b64` كاملاً |
| `ANDROID_KEYSTORE_PASSWORD` | كلمة مرور المخزن (storepass) |
| `ANDROID_KEY_ALIAS` | `dungeon` (أو الاسم الذي اخترته) |
| `ANDROID_KEY_PASSWORD` | كلمة مرور المفتاح (keypass) |

## 4) التحقق
اضغط push بسيط على `main` — سير العمل `Build Android APK` سينشر إصداراً باسم اللعبة ورقمها تلقائياً.
إذا لم تُضبط الأسرار يبني الـ APK بمفتاح تجريبي ويطبع تحذيراً ولا ينشر إصداراً (حتى لا يحصل اللاعبون على تحديث بتوقيع مختلف).

## أسماء الأسرار المطلوبة (ملخص)
- ANDROID_KEYSTORE_BASE64
- ANDROID_KEYSTORE_PASSWORD
- ANDROID_KEY_ALIAS
- ANDROID_KEY_PASSWORD
