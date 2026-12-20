/* اختبار بيانات اقتصاد الأبطال والأسلحة (الخطوة: heroes.js + weapons.js) */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const { HEROES, HERO_LIST, RARITY_ORDER } = require(path.join(__dirname, '..', 'game', 'heroes.js'));
const { WEAPONS } = require(path.join(__dirname, '..', 'game', 'weapons.js'));
require(path.join(__dirname, '..', 'game', 'save.js'));
/* save.js لا يستخدم module.exports — يصدّر عبر globalThis.DL.Save في Node */
const Save = globalThis.DL.Save;

let pass = 0;
let fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; }
  else { fail++; console.log('FAIL: ' + msg); }
}

/* ---------- 1) الأبطال: الأرقام القتالية القديمة لم تتغير ---------- */
const HERO_BASE = {
  knight:   { hp: 7, speed: 2.9, damage: 1,    color: '#63c9f4', skillCd: 240 },
  rogue:    { hp: 5, speed: 3.8, damage: 1,    color: '#d39bff', skillCd: 200 },
  mage:     { hp: 5, speed: 3.0, damage: 1.35, color: '#82e6c1', skillCd: 240 },
  engineer: { hp: 6, speed: 2.8, damage: 1.1,  color: '#ffc66d', skillCd: 220 },
  alchemist:{ hp: 5, speed: 3.1, damage: 1.2,  color: '#a9dc75', skillCd: 230 },
  paladin:  { hp: 8, speed: 2.6, damage: 1,    color: '#f5e29b', skillCd: 260 }
};
Object.keys(HERO_BASE).forEach((k) => {
  const h = HEROES[k];
  const b = HERO_BASE[k];
  ok(h && h.hp === b.hp && h.speed === b.speed && h.damage === b.damage &&
     h.color === b.color && h.skill.cooldown === b.skillCd, 'أرقام ' + k + ' لم تتغير');
});

/* ---------- 2) الأبطال: البنية الاقتصادية ---------- */
const RAR = ['common', 'rare', 'epic', 'legendary'];
ok(RARITY_ORDER && RARITY_ORDER.join() === RAR.join(), 'RARITY_ORDER صحيح');
ok(HERO_LIST.length === 8, 'عدد الأبطال = 8 (6 قديمة + بطلان جديدان)');
ok(['knight', 'rogue', 'mage', 'engineer', 'alchemist', 'paladin', 'samurai', 'stormcaller']
  .every((id) => !!HEROES[id]), 'كل المعرفات موجودة');

HERO_LIST.forEach((h) => {
  ok(RAR.indexOf(h.rarity) >= 0, 'rarity صحيح للبطل ' + h.id);
  ok(['free', 'coins', 'gems'].indexOf(h.unlock) >= 0, 'unlock صحيح للبطل ' + h.id);
  ok(typeof h.desc === 'string' && h.desc.length >= 5, 'desc عربي للبطل ' + h.id);
  ok(Number.isFinite(h.priceCoins) && h.priceCoins >= 0, 'priceCoins للبطل ' + h.id);
  ok(Number.isFinite(h.priceGems) && h.priceGems >= 0, 'priceGems للبطل ' + h.id);
  ok(h.skill && h.skill.name && h.skill.cooldown > 0, 'skill موجودة للبطل ' + h.id);
  ok(Array.isArray(h.skills) && h.skills.length >= 1, 'skills موجودة للبطل ' + h.id);
  /* عملة واحدة فقط: المجاني بلا سعر، والعملات/الجواهر بسعر في عملته فقط */
  if (h.unlock === 'free') ok(h.priceCoins === 0 && h.priceGems === 0, 'المجاني بلا سعر: ' + h.id);
  if (h.unlock === 'coins') ok(h.priceCoins > 0 && h.priceGems === 0, 'سعر عملات فقط: ' + h.id);
  if (h.unlock === 'gems') ok(h.priceGems > 0 && h.priceCoins === 0, 'سعر جواهر فقط: ' + h.id);
});

/* الفارس والمارق مجانيان — مطابق لقائمة save.js */
ok(Save.FREE_HEROES.indexOf('knight') >= 0 && Save.FREE_HEROES.indexOf('rogue') >= 0,
  'المجانيان في save.js هما الفارس والمارق');
HERO_LIST.forEach((h) => {
  const inSave = Save.FREE_HEROES.indexOf(h.id) >= 0;
  ok(inSave === (h.unlock === 'free'), 'اتساق قائمة الأبطال المجانية مع save.js: ' + h.id);
});

/* البطلان الجديدان: مهارتان فريدتان لكل منهما بالجواهر */
['samurai', 'stormcaller'].forEach((id) => {
  const h = HEROES[id];
  ok(h.unlock === 'gems' && h.priceGems > 0, 'بطل جديد بالجواهر: ' + id);
  ok(h.skills.length === 2, 'بطل جديد بمهارتين: ' + id);
  ok(h.skill === h.skills[0], 'المهارة الأولى هي skill المحرك: ' + id);
  ok(h.skills[0].name !== h.skills[1].name, 'المهارتان مختلفتان: ' + id);
  ok(h.skills[0].cooldown > 0 && h.skills[1].cooldown > 0, 'تهدئة المهارتين: ' + id);
});

/* أسعار متدرجة بالعملات */
const coinHeroes = HERO_LIST.filter((h) => h.unlock === 'coins').map((h) => h.priceCoins);
ok(coinHeroes.length === 4, 'أربعة أبطال بالعملات');
ok(coinHeroes[0] < coinHeroes[1] && coinHeroes[1] < coinHeroes[2] && coinHeroes[2] < coinHeroes[3],
  'أسعار أبطال العملات متدرجة: ' + coinHeroes.join(','));
const gemHeroes = HERO_LIST.filter((h) => h.unlock === 'gems').map((h) => h.priceGems);
ok(gemHeroes.length === 2 && gemHeroes[0] < gemHeroes[1], 'بطلان بالجواهر بسعر متدرج');

/* ---------- 3) الأسلحة: الأرقام القتالية القديمة لم تتغير ---------- */
const WBASE = [
  [1, 1, 300, 8, 80], [1, 2, 380, 8, 80], [2, 1, 520, 10, 90], [2, 1, 460, 7, 80],
  [1, 1, 420, 8, 80], [3, 1, 650, 11, 90], [1, 5, 700, 7, 55], [2, 7, 850, 7, 65],
  [1, 1, 100, 9, 70], [2, 1, 150, 10, 80], [3, 1, 300, 11, 90], [5, 1, 900, 14, 110],
  [2, 1, 210, 13, 90], [3, 1, 330, 9, 85], [2, 3, 420, 6, 55], [2, 3, 440, 7, 60],
  [1, 3, 350, 7, 65], [5, 1, 1000, 6, 100], [2, 1, 550, 9, 95], [3, 1, 620, 12, 95],
  [2, 1, 390, 8, 85], [4, 1, 720, 9, 95], [3, 3, 580, 7, 70], [4, 4, 700, 6, 55],
  [4, 1, 480, 11, 90], [3, 1, 260, 10, 85], [5, 1, 1100, 7, 100], [3, 1, 500, 10, 90],
  [6, 1, 1250, 18, 110], [5, 3, 900, 9, 95]
];
ok(WEAPONS.length === 30, 'عدد الأسلحة = 30');
WEAPONS.forEach((w, i) => {
  const b = WBASE[i];
  ok(w.id === i, 'معرّف السلاح = موضعه: ' + i);
  ok(w.damage === b[0] && w.pellets === b[1] && w.cooldown === b[2] &&
     w.speed === b[3] && w.life === b[4], 'أرقام السلاح لم تتغير: ' + w.name);
});

/* ---------- 4) الأسلحة: البنية الاقتصادية ---------- */
WEAPONS.forEach((w) => {
  ok(RAR.indexOf(w.rarity) >= 0, 'rarity صحيح للسلاح ' + w.id);
  ok(['free', 'coins', 'gems'].indexOf(w.unlock) >= 0, 'unlock صحيح للسلاح ' + w.id);
  ok(typeof w.nameAr === 'string' && w.nameAr.length >= 4, 'اسم عربي للسلاح ' + w.id);
  ok(typeof w.desc === 'string' && w.desc.length >= 5, 'وصف عربي للسلاح ' + w.id);
  if (w.unlock === 'free') ok(w.priceCoins === 0 && w.priceGems === 0, 'مجاني بلا سعر: ' + w.id);
  if (w.unlock === 'coins') ok(w.priceCoins > 0 && w.priceGems === 0, 'عملات فقط: ' + w.id);
  if (w.unlock === 'gems') ok(w.priceGems > 0 && w.priceCoins === 0, 'جواهر فقط: ' + w.id);
});

const free = WEAPONS.filter((w) => w.unlock === 'free');
const coins = WEAPONS.filter((w) => w.unlock === 'coins');
const gems = WEAPONS.filter((w) => w.unlock === 'gems');
ok(free.length === 6, 'أسلحة مجانية = 6');
ok(coins.length === 14, 'أسلحة بالعملات = 14');
ok(gems.length === 10, 'أسلحة بالجواهر = 10');

/* المجانية مطابقة تماماً لقائمة save.js */
ok(JSON.stringify(free.map((w) => w.id)) === JSON.stringify(Save.FREE_WEAPONS),
  'قائمة المجانية (0–5) مطابقة لـ save.js');

/* الأسعار بالعملات مشتقة من صيغة القوة الموثقة:
 * قوة = (ضرر×مقذوفات)×(1000÷التهدئة) + (ضرر×مقذوفات)×1.5 + (السرعة×العمر)÷60
 * سعر العملات ≈ القوة×40 (تقريب لأقرب 25)، وسعر الجواهر ≈ القوة×7 (تقريب لأقرب 5) */
function power(w) {
  const burst = w.damage * w.pellets;
  return burst * (1000 / w.cooldown) + burst * 1.5 + (w.speed * w.life) / 60;
}
function mono(list, priceOf, label) {
  let bad = 0;
  for (let i = 0; i < list.length; i++) {
    for (let j = 0; j < list.length; j++) {
      if (list[i].s > list[j].s + 1 && priceOf(list[i]) < priceOf(list[j])) bad++;
    }
  }
  ok(bad === 0, 'رتابة الأسعار مع القوة (' + label + ') خللات=' + bad);
}
const coinsL = coins.map((w) => ({ s: power(w), p: w.priceCoins }));
mono(coinsL, (x) => x.p, 'عملات');
const gemsL = gems.map((w) => ({ s: power(w), p: w.priceGems }));
mono(gemsL, (x) => x.p, 'جواهر');

/* السعر يقترب من القيمة الاسمية للصيغة */
coins.forEach((w) => {
  const nominal = power(w) * 40;
  ok(Math.abs(w.priceCoins - nominal) <= 30, 'سعر العملات قريب من القوة×40: ' + w.nameAr +
    ' (' + w.priceCoins + ' ≈ ' + Math.round(nominal) + ')');
});
gems.forEach((w) => {
  const nominal = power(w) * 7;
  ok(Math.abs(w.priceGems - nominal) <= 6, 'سعر الجواهر قريب من القوة×7: ' + w.nameAr +
    ' (' + w.priceGems + ' ≈ ' + Math.round(nominal) + ')');
});

/* الجواهر للأقوى: متوسط قوة أسلحة الجواهر أعلى من متوسط أسلحة العملات */
const avgG = gems.reduce((s, w) => s + power(w), 0) / gems.length;
const avgC = coins.reduce((s, w) => s + power(w), 0) / coins.length;
ok(avgG > avgC, 'أسلحة الجواهر أقوى في المتوسط (' + avgG.toFixed(1) + ' > ' + avgC.toFixed(1) + ')');
ok(gems.every((w) => power(w) > 19), 'كل سلاح جواهر أقوى من أضعف أسلحة العملات تقريباً');
ok(coins.every((w) => power(w) > 19), 'كل سلاح عملات أقوى من مجموعة المجاني تقريباً');

/* ---------- 5) نمط التصدير المزدوج (Node + المتصفح) ---------- */
function evalBrowser(file) {
  const code = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const win = {};
  new Function('window', code)(win);   /* module غير معرف داخلها => مسار المتصفح */
  return win;
}
const bh = evalBrowser('game/heroes.js');
ok(bh.DL && bh.DL.HEROES && bh.DL.HERO_LIST && bh.DL.RARITY_ORDER, 'تصدير المتصفح للأبطال');
ok(bh.DL.HERO_LIST.length === 8, 'عدد الأبطال في المتصفح = 8');
const bw = evalBrowser('game/weapons.js');
ok(bw.DL && bw.DL.WEAPONS && bw.DL.WEAPONS.length === 30, 'تصدير المتصفح للأسلحة');

/* ---------- 6) المحرك يعمل بالبيانات الجديدة ---------- */
const engine = require(path.join(__dirname, '..', 'game', 'engine.js'));
const g = engine.createGame({ mode: 'offline' });
g.addPlayer('p1', { name: 'أنت', classId: 'samurai', weaponId: 29 });
for (let i = 0; i < 200; i++) {
  g.setInput('p1', { x: 0.5, y: 0, aim: 0, fire: true, skill: true });
  g.update();
}
const st = g.serialize();
ok(st.players.length === 1 && st.players[0].classId === 'samurai', 'بطل جديد يعمل في المحرك');
ok(st.kills > 0 || st.wave > 0, 'اللعب يقدم موجات/قتلى');
g.addPlayer('p2', { name: 'اثنان', classId: 'stormcaller', weaponId: 0 });
for (let i = 0; i < 50; i++) g.update();
ok(g.serialize().players.length === 2, 'البطل الثاني يعمل أيضاً');

console.log('\nالنتيجة: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
