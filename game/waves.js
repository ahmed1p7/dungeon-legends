/* Dungeon Legends — العوالم وتكوين الموجات (يعمل في المتصفح وعلى خادم Node) */
(function (root) {
  'use strict';

  const WORLDS = [
    { name: 'الغابة المنسية',   floor: '#263d32', wall: '#15251f', accent: '#7acb83', enemy: '#b65b55' },
    { name: 'سراديب الجليد',    floor: '#29404c', wall: '#142832', accent: '#8be3ef', enemy: '#78a9dc' },
    { name: 'الصحراء المحترقة', floor: '#59432e', wall: '#302218', accent: '#f0bc65', enemy: '#d77d45' },
    { name: 'مصنع الظلال',     floor: '#353342', wall: '#191923', accent: '#c28cff', enemy: '#9c70c9' },
    { name: 'قلعة التنين',      floor: '#49303a', wall: '#261820', accent: '#ff8d78', enemy: '#d64e5e' }
  ];

  /*
   * تكوين موجة رقم wave:
   * - زعيم كل خمس موجات مع مرافقة قليلة
   * - خليطة أعداء تتوسع مع تقدم الموجات
   */
  function buildWave(wave) {
    const list = [];

    if (wave % 5 === 0) {
      list.push({ boss: true });
      const escorts = Math.min(2 + Math.floor(wave / 5), 6);
      for (let i = 0; i < escorts; i++) list.push({ type: 'grunt' });
      return list;
    }

    const count = Math.min(3 + Math.floor(wave * 1.4), 14);
    for (let i = 0; i < count; i++) {
      let type = 'grunt';
      const r = Math.random();
      if (wave >= 2 && r < 0.22) type = 'runner';
      else if (wave >= 3 && r < 0.38) type = 'spitter';
      else if (wave >= 4 && r < 0.50) type = 'tank';
      list.push({ type: type });
    }
    return list;
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { WORLDS: WORLDS, buildWave: buildWave };
  } else {
    root.DL = root.DL || {};
    root.DL.WORLDS = WORLDS;
    root.DL.buildWave = buildWave;
  }
})(typeof window !== 'undefined' ? window : globalThis);
