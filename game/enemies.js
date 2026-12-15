/* Dungeon Legends — أنواع الأعداء والزعماء (يعمل في المتصفح وعلى خادم Node) */
(function (root) {
  'use strict';

  const ENEMY_TYPES = {
    grunt: {
      id: 'grunt', name: 'غول', hp: 3, speed: 0.8, damage: 1,
      radius: 16, coins: 1, color: '#b65b55'
    },
    runner: {
      id: 'runner', name: 'عدّاء', hp: 2, speed: 1.35, damage: 1,
      radius: 13, coins: 1, color: '#d39bff'
    },
    tank: {
      id: 'tank', name: 'مدرّع', hp: 9, speed: 0.45, damage: 2,
      radius: 22, coins: 3, color: '#8a9bb0'
    },
    spitter: {
      id: 'spitter', name: 'باصق', hp: 4, speed: 0.6, damage: 1,
      radius: 15, coins: 2, color: '#a9dc75',
      ranged: true, fireEvery: 100
    }
  };

  /* زعيم مختلف لكل عالم */
  const BOSSES = [
    { name: 'حارس الجذور',   color: '#7acb83' },
    { name: 'ملك الصقيع',    color: '#8be3ef' },
    { name: 'دودة الرمال',    color: '#f0bc65' },
    { name: 'المدمر الآلي',  color: '#c28cff' },
    { name: 'التنين الأخير', color: '#ff8d78' }
  ];

  if (typeof module === 'object' && module.exports) {
    module.exports = { ENEMY_TYPES: ENEMY_TYPES, BOSSES: BOSSES };
  } else {
    root.DL = root.DL || {};
    root.DL.ENEMY_TYPES = ENEMY_TYPES;
    root.DL.BOSSES = BOSSES;
  }
})(typeof window !== 'undefined' ? window : globalThis);
