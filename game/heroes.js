/* Dungeon Legends — تعريف الأبطال (يعمل في المتصفح وعلى خادم Node) */
(function (root) {
  'use strict';

  const HEROES = {
    knight: {
      id: 'knight', name: 'الفارس', title: 'درع ومتانة',
      hp: 7, speed: 2.9, damage: 1, color: '#63c9f4',
      skill: { name: 'درع مؤقت', cooldown: 240, desc: 'درع يمتص الضرر لمدة 3 ثوانٍ' }
    },
    rogue: {
      id: 'rogue', name: 'المارق', title: 'سرعة واندفاع',
      hp: 5, speed: 3.8, damage: 1, color: '#d39bff',
      skill: { name: 'اندفاع سريع', cooldown: 200, desc: 'اندفاعة سريعة باتجاه التصويب' }
    },
    mage: {
      id: 'mage', name: 'الساحر', title: 'انفجار سحري',
      hp: 5, speed: 3.0, damage: 1.35, color: '#82e6c1',
      skill: { name: 'ضرر سحري', cooldown: 240, desc: 'انفجار يضر كل الأعداء القريبين' }
    },
    engineer: {
      id: 'engineer', name: 'المهندس', title: 'هجوم قريب',
      hp: 6, speed: 2.8, damage: 1.1, color: '#ffc66d',
      skill: { name: 'برج مساعد', cooldown: 220, desc: 'انفجار في المنطقة المجاورة' }
    },
    alchemist: {
      id: 'alchemist', name: 'الكيميائي', title: 'قنابل سامة',
      hp: 5, speed: 3.1, damage: 1.2, color: '#a9dc75',
      skill: { name: 'قنابل سامة', cooldown: 230, desc: 'سحابة سامة تضر الأعداء' }
    },
    paladin: {
      id: 'paladin', name: 'الحارس', title: 'شفاء الفريق',
      hp: 8, speed: 2.6, damage: 1, color: '#f5e29b',
      skill: { name: 'شفاء جماعي', cooldown: 260, desc: 'يشفي جميع اللاعبين' }
    }
  };

  const HERO_LIST = Object.keys(HEROES).map(function (k) { return HEROES[k]; });

  if (typeof module === 'object' && module.exports) {
    module.exports = { HEROES: HEROES, HERO_LIST: HERO_LIST };
  } else {
    root.DL = root.DL || {};
    root.DL.HEROES = HEROES;
    root.DL.HERO_LIST = HERO_LIST;
  }
})(typeof window !== 'undefined' ? window : globalThis);
