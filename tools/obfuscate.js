/* Dungeon Legends — تعمية كود اللعبة لإصدار Release فقط
 * يعمل على النسخة المؤقتة داخل مجلد البناء (android-app/assets/www/game)
 * ولا يكتب فوق ملفات المستودع أبداً (قاعدة CLAUDE.md).
 *
 * الإعدادات تختار توازناً آمناً للأداء (60 FPS):
 *   - تسمية متغيرات عشوائية (hexadecimal)
 *   - ضغط الكود (compact)
 *   - تعطيل console.log
 *   - بلا تقنيات ثقيلة: controlFlowFlattening / deadCodeInjection / selfDefending / debugProtection كلها معطلة
 */
'use strict';

const fs = require('fs');
const path = require('path');

const JavaScriptObfuscator = require('javascript-obfuscator');

const targetDir = process.argv[2];
if (!targetDir || !fs.existsSync(targetDir)) {
  console.error('ERROR: مسار ملفات اللعبة للتعمية غير موجود: ' + targetDir);
  process.exit(1);
}

/* حماية إضافية: لا تُعمِّ أبداً داخل game/ الخاص بالمستودع نفسه */
const resolved = path.resolve(targetDir);
if (/(^|[\/\\])game($|[\/\\])/.test(resolved) && /android-app[\/\\]assets/.test(resolved) === false) {
  console.error('ERROR: رفض التعمية — المسار ليس نسخة البناء المؤقتة: ' + resolved);
  process.exit(1);
}

const OPTIONS = {
  compact: true,                          // ضغط الكود
  simplify: true,
  identifierNamesGenerator: 'hexadecimal', // تسمية متغيرات عشوائية
  renameGlobals: false,                   // لا نغير الأسماء العامة (أمان الاستدعاءات)
  selfDefending: false,                   // ثقيل — معطل لحفاظ 60 FPS
  controlFlowFlattening: false,           // ثقيل — معطل لحفاظ 60 FPS
  deadCodeInjection: false,               // ثقيل — معطل
  debugProtection: false,                 // ثقيل — معطل
  disableConsoleOutput: true,             // تعطيل console.log داخل الـ APK
  stringArray: false,                     // كلفة وقت تشغيل — معطلة
  unicodeEscapeSequence: false,           // حتى لا تتضخم النصوص العربية
  splitStrings: false,
  transformObjectKeys: false,
  numbersToExpressions: false,
  sourceMap: false,
  comments: false
};

let count = 0, failed = 0;
function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) { walk(full); continue; }
    if (!name.endsWith('.js')) continue;
    const before = fs.readFileSync(full, 'utf8');
    try {
      const result = JavaScriptObfuscator.obfuscate(before, OPTIONS).getObfuscatedCode();
      fs.writeFileSync(full, result, 'utf8');
      count++;
    } catch (e) {
      failed++;
      console.error('ERROR: فشلت تعمية ' + full + ' — ' + e.message);
    }
  }
}
walk(resolved);

if (failed > 0) {
  console.error('ERROR: توقفت التعمية — ' + failed + ' ملف فشل، ' + count + ' نجح');
  process.exit(1);
}
if (count === 0) {
  console.error('ERROR: لا توجد ملفات JS للتعمية في ' + resolved);
  process.exit(1);
}
console.log('== obfuscated ' + count + ' JS files in ' + resolved + ' (staging only — repo untouched)');
