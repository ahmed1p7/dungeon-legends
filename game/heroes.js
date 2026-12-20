/* Dungeon Legends — تعريف الأبطال (يعمل في المتصفح وعلى خادم Node) */
(function (root) {
  'use strict';

  /*
   * الحقول الاقتصادية (تُستخدمها شاشات المتجر عند بنائها — المرحلة 3 من الخطة):
   *  - rarity : common | rare | epic | legendary
   *  - unlock : free | coins | gems (عملة الشراء الوحيدة)
   *  - priceCoins / priceGems : سعر الشراء (0 لغير المعروض بها)
   *  - desc : وصف عربي قصير
   * أرقام القتال (hp/speed/damage/skill) لم تتغير عن الإصدار السابق.
   *
   * البطلان الجديدان (samurai / stormcaller) يُفتحان بالجواهر ولكل منهما مهارتان
   * فريدتان في `skills` — المهارة الأولى هي `skill` التي يقرؤها المحرك حالياً،
   * وتُفعَّل الثانية في المحرك ضمن مرحلة ربط المهارات القادمة.
   */
  const HEROES = {
    knight: {
      id: 'knight', name: 'الفارس', title: 'درع ومتانة',
      hp: 7, speed: 2.9, damage: 1, color: '#63c9f4',
      rarity: 'common', unlock: 'free', priceCoins: 0, priceGems: 0,
      desc: 'محارب البداية المتوازن — درعه المؤقت يمتص الضرر.',
      skill: { name: 'درع مؤقت', cooldown: 240, desc: 'درع يمتص الضرر لمدة 3 ثوانٍ' }
    },
    rogue: {
      id: 'rogue', name: 'المارق', title: 'سرعة واندفاع',
      hp: 5, speed: 3.8, damage: 1, color: '#d39bff',
      rarity: 'common', unlock: 'free', priceCoins: 0, priceGems: 0,
      desc: 'خفيف الظل وسريع — اندفاعته تخرجه من كل حصار.',
      skill: { name: 'اندفاع سريع', cooldown: 200, desc: 'اندفاعة سريعة باتجاه التصويب' }
    },
    mage: {
      id: 'mage', name: 'الساحر', title: 'انفجار سحري',
      hp: 5, speed: 3.0, damage: 1.35, color: '#82e6c1',
      rarity: 'rare', unlock: 'coins', priceCoins: 800, priceGems: 0,
      desc: 'ضرره الأساسي أعلى — وانفجاره السحري يمسح الجموع.',
      skill: { name: 'ضرر سحري', cooldown: 240, desc: 'انفجار يضر كل الأعداء القريبين' }
    },
    engineer: {
      id: 'engineer', name: 'المهندس', title: 'هجوم قريب',
      hp: 6, speed: 2.8, damage: 1.1, color: '#ffc66d',
      rarity: 'rare', unlock: 'coins', priceCoins: 1000, priceGems: 0,
      desc: 'مخترع بارع — تفجيراته الموضعية تُبطئ الأعداء.',
      skill: { name: 'برج مساعد', cooldown: 220, desc: 'انفجار في المنطقة المجاورة' }
    },
    alchemist: {
      id: 'alchemist', name: 'الكيميائي', title: 'قنابل سامة',
      hp: 5, speed: 3.1, damage: 1.2, color: '#a9dc75',
      rarity: 'epic', unlock: 'coins', priceCoins: 1800, priceGems: 0,
      desc: 'سمومه تنهك الأعداء مع الوقت وتفتح الطريق.',
      skill: { name: 'قنابل سامة', cooldown: 230, desc: 'سحابة سامة تضر الأعداء' }
    },
    paladin: {
      id: 'paladin', name: 'الحارس', title: 'شفاء الفريق',
      hp: 8, speed: 2.6, damage: 1, color: '#f5e29b',
      rarity: 'epic', unlock: 'coins', priceCoins: 2400, priceGems: 0,
      desc: 'صخرة الفريق — يشفي جميع اللاعبين دفعة واحدة.',
      skill: { name: 'شفاء جماعي', cooldown: 260, desc: 'يشفي جميع اللاعبين' }
    },

    /* ---------- بطلان جديدان يُفتحان بالجواهر، لكل منهما مهارتان فريدتان ---------- */
    samurai: {
      id: 'samurai', name: 'الساموراي', title: 'حدّ النصل',
      hp: 6, speed: 3.4, damage: 1.25, color: '#ff8a7a',
      rarity: 'epic', unlock: 'gems', priceCoins: 0, priceGems: 200,
      desc: 'سيّاف صاعق — مهاراته تمزّق صفوف الأعداء.',
      skills: [
        { name: 'ضربة الهلال', cooldown: 210, desc: 'هلال قاطع يمرّ عبر الأعداء باتجاه التصويب' },
        { name: 'عاصفة النصال', cooldown: 280, desc: 'دوامة نصول تدور حوله 3 ثوانٍ وتجرح من يقترب' }
      ]
    },
    stormcaller: {
      id: 'stormcaller', name: 'جالب العاصفة', title: 'غضب السماء',
      hp: 5, speed: 3.1, damage: 1.5, color: '#8fb7ff',
      rarity: 'legendary', unlock: 'gems', priceCoins: 0, priceGems: 350,
      desc: 'سيّد الرعد — يستدعي الصواعق على رؤوس الأعداء.',
      skills: [
        { name: 'صاعقة سماوية', cooldown: 230, desc: 'صاعقة تضرب أقرب ثلاثة أعداء' },
        { name: 'إعصار', cooldown: 300, desc: 'إعصار يجذب الأعداء ويشلّ حركتهم لحظياً' }
      ]
    }
  };

  /* توحيد البنية: كل بطل لديه `skills` (الأبطال القدامى = مهارة واحدة)
   * و`skill` = skills[0] — وهي الحقل الذي يقرؤه المحرك حالياً */
  Object.keys(HEROES).forEach(function (k) {
    const h = HEROES[k];
    if (!h.skills) h.skills = [h.skill];
    if (!h.skill) h.skill = h.skills[0];
  });

  const HERO_LIST = Object.keys(HEROES).map(function (k) { return HEROES[k]; });

  /* ترتيب الندرة للعرض والمتجر */
  const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary'];

  if (typeof module === 'object' && module.exports) {
    module.exports = { HEROES: HEROES, HERO_LIST: HERO_LIST, RARITY_ORDER: RARITY_ORDER };
  } else {
    root.DL = root.DL || {};
    root.DL.HEROES = HEROES;
    root.DL.HERO_LIST = HERO_LIST;
    root.DL.RARITY_ORDER = RARITY_ORDER;
  }
})(typeof window !== 'undefined' ? window : globalThis);
