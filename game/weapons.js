/* Dungeon Legends — تعريف الأسلحة (يعمل في المتصفح وعلى خادم Node) */
(function (root) {
  'use strict';

  /*
   * أرقام القتال لم تتغير عن الإصدار السابق:
   * damage: الضرر لكل مقذوف، pellets: عدد المقذوفات في الطلقة،
   * cooldown: المدة بالمللي ثانية بين طلقتين،
   * speed: سرعة المقذوف، life: عمره بالإطارات، color: لونه.
   *
   * الحقول الاقتصادية الجديدة (تُستخدمها شاشات المتجر — المرحلة 3 من الخطة):
   *  - nameAr : الاسم العربي (يبقى الإنجليزي في name)
   *  - rarity : common | rare | epic | legendary
   *  - unlock : free | coins | gems (عملة الشراء الوحيدة)
   *  - priceCoins / priceGems : سعر الشراء (0 لغير المعروض بها)
   *  - desc : وصف عربي قصير
   *
   * التوزيع (مطابق تماماً لقوائم المجاني في save.js):
   *  - مجاني 6 (المعرّفات 0–5) — بداية كل لاعب جديد.
   *  - بالعملات 14 (6–19) — الأسعار مشتقة من القوة (انظر PROJECT_NOTES.md §5).
   *  - بالجواهر 10 (20–29) — الأسلحة الأقوى.
   *
   * أسس التسعير (التفاصيل والجدول الكامل في PROJECT_NOTES.md §5):
   *   قوة السلاح = (ضرر×مقذوفات) × (1000÷التهدئة)      ← نبض الضرر
   *              + (ضرر×مقذوفات) × 1.5                 ← ضربة الطلقة الواحدة
   *              + (السرعة×العمر) ÷ 60                  ← المدى/الأمان
   *   سعر العملات ≈ القوة × 40 (مقرباً لـ 25)
   *   سعر الجواهر ≈ القوة × 7 (مقرباً لـ 5)
   */
  const WEAPONS = [
    {
      id: 0, name: 'Rusty Pistol', nameAr: 'المسدس الصدئ',
      rarity: 'common', unlock: 'free', priceCoins: 0, priceGems: 0,
      damage: 1, pellets: 1, cooldown: 300, speed: 8, life: 80, color: '#ffe58a',
      desc: 'مسدس قديم لكنه وفيّ دائماً.'
    },
    {
      id: 1, name: 'Twin Pistols', nameAr: 'المسدسان التوأمان',
      rarity: 'common', unlock: 'free', priceCoins: 0, priceGems: 0,
      damage: 1, pellets: 2, cooldown: 380, speed: 8, life: 80, color: '#ffe58a',
      desc: 'طلقتان في كل ضغطة — نار مضاعفة.'
    },
    {
      id: 2, name: 'Hunter Bow', nameAr: 'قوس الصيّاد',
      rarity: 'common', unlock: 'free', priceCoins: 0, priceGems: 0,
      damage: 2, pellets: 1, cooldown: 520, speed: 10, life: 90, color: '#d8f0a0',
      desc: 'سهام بطيئة لكنها دقيقة وثابتة.'
    },
    {
      id: 3, name: 'Fire Wand', nameAr: 'عصا اللهب',
      rarity: 'common', unlock: 'free', priceCoins: 0, priceGems: 0,
      damage: 2, pellets: 1, cooldown: 460, speed: 7, life: 80, color: '#ff9d5c',
      desc: 'كرة لهب تشتعل في كل ما تصطدم به.'
    },
    {
      id: 4, name: 'Frost Wand', nameAr: 'عصا الصقيع',
      rarity: 'common', unlock: 'free', priceCoins: 0, priceGems: 0,
      damage: 1, pellets: 1, cooldown: 420, speed: 8, life: 80, color: '#9fe8ff',
      desc: 'طلقة جليد خفيفة سريعة التكرار.'
    },
    {
      id: 5, name: 'Thunder Staff', nameAr: 'صاعقة الرعد',
      rarity: 'common', unlock: 'free', priceCoins: 0, priceGems: 0,
      damage: 3, pellets: 1, cooldown: 650, speed: 11, life: 90, color: '#ffe761',
      desc: 'مقذوف كهربائي خاطف بضرر مرتفع.'
    },
    {
      id: 6, name: 'Short Shotgun', nameAr: 'البندقية القصيرة',
      rarity: 'rare', unlock: 'coins', priceCoins: 850, priceGems: 0,
      damage: 1, pellets: 5, cooldown: 700, speed: 7, life: 55, color: '#ffd08a',
      desc: 'خمس خرزات دفعة واحدة — مدمّجة عن قرب.'
    },
    {
      id: 7, name: 'Long Shotgun', nameAr: 'البندقية الطويلة',
      rarity: 'epic', unlock: 'coins', priceCoins: 1800, priceGems: 0,
      damage: 2, pellets: 7, cooldown: 850, speed: 7, life: 65, color: '#ffd08a',
      desc: 'سبع خرزات تمزّق صفوف الأعداء.'
    },
    {
      id: 8, name: 'SMG-9', nameAr: 'الرشاش الخفيف',
      rarity: 'rare', unlock: 'coins', priceCoins: 875, priceGems: 0,
      damage: 1, pellets: 1, cooldown: 100, speed: 9, life: 70, color: '#fff2b0',
      desc: 'أسرع معدل إطلاق في الدنجن كله.'
    },
    {
      id: 9, name: 'Assault Rifle', nameAr: 'البندقية الهجومية',
      rarity: 'epic', unlock: 'coins', priceCoins: 1200, priceGems: 0,
      damage: 2, pellets: 1, cooldown: 150, speed: 10, life: 80, color: '#fff2b0',
      desc: 'توازن ممتاز بين السرعة والضرر والمدى.'
    },
    {
      id: 10, name: 'Heavy Rifle', nameAr: 'البندقية الثقيلة',
      rarity: 'epic', unlock: 'coins', priceCoins: 1250, priceGems: 0,
      damage: 3, pellets: 1, cooldown: 300, speed: 11, life: 90, color: '#ffe9a8',
      desc: 'رصاصات ثقيلة سريعة بعيدة المدى.'
    },
    {
      id: 11, name: 'Sniper', nameAr: 'بندقية القنص',
      rarity: 'epic', unlock: 'coins', priceCoins: 1550, priceGems: 0,
      damage: 5, pellets: 1, cooldown: 900, speed: 14, life: 110, color: '#eaf6ff',
      desc: 'طلقة واحدة… إصابة قاتلة.'
    },
    {
      id: 12, name: 'Laser Carbine', nameAr: 'الكاربين الليزري',
      rarity: 'epic', unlock: 'coins', priceCoins: 1275, priceGems: 0,
      damage: 2, pellets: 1, cooldown: 210, speed: 13, life: 90, color: '#ff7bd5',
      desc: 'شعاع وردي خاطف يخترق المسافات.'
    },
    {
      id: 13, name: 'Plasma Gun', nameAr: 'مدفع البلازما',
      rarity: 'epic', unlock: 'coins', priceCoins: 1050, priceGems: 0,
      damage: 3, pellets: 1, cooldown: 330, speed: 9, life: 85, color: '#b48bff',
      desc: 'كتل بلازما ثقيلة الضرر.'
    },
    {
      id: 14, name: 'Flame Caster', nameAr: 'رامي اللهب',
      rarity: 'epic', unlock: 'coins', priceCoins: 1150, priceGems: 0,
      damage: 2, pellets: 3, cooldown: 420, speed: 6, life: 55, color: '#ff8a4c',
      desc: 'ثلاثة ألسنة لهب في كل طلقة.'
    },
    {
      id: 15, name: 'Ice Blaster', nameAr: 'مدفع الجليد',
      rarity: 'epic', unlock: 'coins', priceCoins: 1175, priceGems: 0,
      damage: 2, pellets: 3, cooldown: 440, speed: 7, life: 60, color: '#a8f0ff',
      desc: 'ثلاث بلورات جليد في كل طلقة.'
    },
    {
      id: 16, name: 'Poison Sprayer', nameAr: 'مرشّ السموم',
      rarity: 'rare', unlock: 'coins', priceCoins: 825, priceGems: 0,
      damage: 1, pellets: 3, cooldown: 350, speed: 7, life: 65, color: '#a9e34b',
      desc: 'رذاذ سام يغطي زاوية واسعة.'
    },
    {
      id: 17, name: 'Rocket Tube', nameAr: 'قاذف الصواريخ',
      rarity: 'rare', unlock: 'coins', priceCoins: 900, priceGems: 0,
      damage: 5, pellets: 1, cooldown: 1000, speed: 6, life: 100, color: '#ffb36b',
      desc: 'صاروخ واحد بضرر هائل.'
    },
    {
      id: 18, name: 'Boomerang', nameAr: 'البوميرانغ',
      rarity: 'rare', unlock: 'coins', priceCoins: 825, priceGems: 0,
      damage: 2, pellets: 1, cooldown: 550, speed: 9, life: 95, color: '#e0d3a0',
      desc: 'قرص دوّار يقبع طويلاً في الساحة.'
    },
    {
      id: 19, name: 'Crossbow', nameAr: 'القوس المتصالب',
      rarity: 'epic', unlock: 'coins', priceCoins: 1125, priceGems: 0,
      damage: 3, pellets: 1, cooldown: 620, speed: 12, life: 95, color: '#d8f0a0',
      desc: 'سهام خاطفة بضرر مرتفع.'
    },
    {
      id: 20, name: 'Magic Orb', nameAr: 'الجوهرة السحرية',
      rarity: 'epic', unlock: 'gems', priceCoins: 0, priceGems: 135,
      damage: 2, pellets: 1, cooldown: 390, speed: 8, life: 85, color: '#c9a0ff',
      desc: 'كرة سحرية نابضة لا تخطئ هدفها.'
    },
    {
      id: 21, name: 'Void Scepter', nameAr: 'صولجان العدم',
      rarity: 'epic', unlock: 'gems', priceCoins: 0, priceGems: 180,
      damage: 4, pellets: 1, cooldown: 720, speed: 9, life: 95, color: '#9a7bff',
      desc: 'نبضة فراغ تسحق من تلمسه.'
    },
    {
      id: 22, name: 'Crystal Launcher', nameAr: 'قاذف البلورات',
      rarity: 'legendary', unlock: 'gems', priceCoins: 0, priceGems: 260,
      damage: 3, pellets: 3, cooldown: 580, speed: 7, life: 70, color: '#8fffe0',
      desc: 'بلورات ثلاث تخترق الصفوف.'
    },
    {
      id: 23, name: 'Dragon Breath', nameAr: 'نَفَس التنين',
      rarity: 'legendary', unlock: 'gems', priceCoins: 0, priceGems: 365,
      damage: 4, pellets: 4, cooldown: 700, speed: 6, life: 55, color: '#ff7a45',
      desc: 'أربع كرات لهب كنَفَس التنين.'
    },
    {
      id: 24, name: 'Golden Revolver', nameAr: 'المسدس الذهبي',
      rarity: 'epic', unlock: 'gems', priceCoins: 0, priceGems: 215,
      damage: 4, pellets: 1, cooldown: 480, speed: 11, life: 90, color: '#ffd700',
      desc: 'مسدس ذهبي بحسن إطلاق لا يخون.'
    },
    {
      id: 25, name: 'Pulse Cannon', nameAr: 'مدفع النبضات',
      rarity: 'epic', unlock: 'gems', priceCoins: 0, priceGems: 210,
      damage: 3, pellets: 1, cooldown: 260, speed: 10, life: 85, color: '#7bd5ff',
      desc: 'نبضات طاقة متسارعة بضرر ثقيل.'
    },
    {
      id: 26, name: 'Meteor Staff', nameAr: 'عصا الشهب',
      rarity: 'epic', unlock: 'gems', priceCoins: 0, priceGems: 165,
      damage: 5, pellets: 1, cooldown: 1100, speed: 7, life: 100, color: '#ff9d3c',
      desc: 'يستدعي شهباً تسقط على الأعداء.'
    },
    {
      id: 27, name: 'Soul Reaper', nameAr: 'حاصد الأرواح',
      rarity: 'epic', unlock: 'gems', priceCoins: 0, priceGems: 180,
      damage: 3, pellets: 1, cooldown: 500, speed: 10, life: 90, color: '#b0ffd0',
      desc: 'منجل يقطف الأرواح بلا توقف.'
    },
    {
      id: 28, name: 'Railgun', nameAr: 'المدفع الفولاذي',
      rarity: 'legendary', unlock: 'gems', priceCoins: 0, priceGems: 330,
      damage: 6, pellets: 1, cooldown: 1250, speed: 18, life: 110, color: '#c4f1ff',
      desc: 'مقذوف فائق السرعة يخترق كل شيء.'
    },
    {
      id: 29, name: 'Starfall', nameAr: 'سقوط النجوم',
      rarity: 'legendary', unlock: 'gems', priceCoins: 0, priceGems: 375,
      damage: 5, pellets: 3, cooldown: 900, speed: 9, life: 95, color: '#ffe08a',
      desc: 'نجوم ثلاث تنهار على رؤوس الأعداء.'
    }
  ];

  if (typeof module === 'object' && module.exports) {
    module.exports = { WEAPONS: WEAPONS };
  } else {
    root.DL = root.DL || {};
    root.DL.WEAPONS = WEAPONS;
  }
})(typeof window !== 'undefined' ? window : globalThis);
