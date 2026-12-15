/* Dungeon Legends — تعريف الأسلحة (يعمل في المتصفح وعلى خادم Node) */
(function (root) {
  'use strict';

  /*
   * damage: الضرر لكل مقذوف
   * pellets: عدد المقذوفات في الطلقة الواحدة
   * cooldown: المدة بالمللي ثانية بين طلقتين
   * speed: سرعة المقذوف، life: عمره بالإطارات، color: لونه
   */
  const WEAPONS = [
    { id: 0,  name: 'Rusty Pistol',    damage: 1, pellets: 1, cooldown: 300,  speed: 8,  life: 80,  color: '#ffe58a' },
    { id: 1,  name: 'Twin Pistols',    damage: 1, pellets: 2, cooldown: 380,  speed: 8,  life: 80,  color: '#ffe58a' },
    { id: 2,  name: 'Hunter Bow',      damage: 2, pellets: 1, cooldown: 520,  speed: 10, life: 90,  color: '#d8f0a0' },
    { id: 3,  name: 'Fire Wand',       damage: 2, pellets: 1, cooldown: 460,  speed: 7,  life: 80,  color: '#ff9d5c' },
    { id: 4,  name: 'Frost Wand',      damage: 1, pellets: 1, cooldown: 420,  speed: 8,  life: 80,  color: '#9fe8ff' },
    { id: 5,  name: 'Thunder Staff',   damage: 3, pellets: 1, cooldown: 650,  speed: 11, life: 90,  color: '#ffe761' },
    { id: 6,  name: 'Short Shotgun',   damage: 1, pellets: 5, cooldown: 700,  speed: 7,  life: 55,  color: '#ffd08a' },
    { id: 7,  name: 'Long Shotgun',    damage: 2, pellets: 7, cooldown: 850,  speed: 7,  life: 65,  color: '#ffd08a' },
    { id: 8,  name: 'SMG-9',           damage: 1, pellets: 1, cooldown: 100,  speed: 9,  life: 70,  color: '#fff2b0' },
    { id: 9,  name: 'Assault Rifle',   damage: 2, pellets: 1, cooldown: 150,  speed: 10, life: 80,  color: '#fff2b0' },
    { id: 10, name: 'Heavy Rifle',     damage: 3, pellets: 1, cooldown: 300,  speed: 11, life: 90,  color: '#ffe9a8' },
    { id: 11, name: 'Sniper',          damage: 5, pellets: 1, cooldown: 900,  speed: 14, life: 110, color: '#eaf6ff' },
    { id: 12, name: 'Laser Carbine',   damage: 2, pellets: 1, cooldown: 210,  speed: 13, life: 90,  color: '#ff7bd5' },
    { id: 13, name: 'Plasma Gun',      damage: 3, pellets: 1, cooldown: 330,  speed: 9,  life: 85,  color: '#b48bff' },
    { id: 14, name: 'Flame Caster',    damage: 2, pellets: 3, cooldown: 420,  speed: 6,  life: 55,  color: '#ff8a4c' },
    { id: 15, name: 'Ice Blaster',     damage: 2, pellets: 3, cooldown: 440,  speed: 7,  life: 60,  color: '#a8f0ff' },
    { id: 16, name: 'Poison Sprayer',  damage: 1, pellets: 3, cooldown: 350,  speed: 7,  life: 65,  color: '#a9e34b' },
    { id: 17, name: 'Rocket Tube',     damage: 5, pellets: 1, cooldown: 1000, speed: 6,  life: 100, color: '#ffb36b' },
    { id: 18, name: 'Boomerang',       damage: 2, pellets: 1, cooldown: 550,  speed: 9,  life: 95,  color: '#e0d3a0' },
    { id: 19, name: 'Crossbow',        damage: 3, pellets: 1, cooldown: 620,  speed: 12, life: 95,  color: '#d8f0a0' },
    { id: 20, name: 'Magic Orb',       damage: 2, pellets: 1, cooldown: 390,  speed: 8,  life: 85,  color: '#c9a0ff' },
    { id: 21, name: 'Void Scepter',    damage: 4, pellets: 1, cooldown: 720,  speed: 9,  life: 95,  color: '#9a7bff' },
    { id: 22, name: 'Crystal Launcher',damage: 3, pellets: 3, cooldown: 580,  speed: 7,  life: 70,  color: '#8fffe0' },
    { id: 23, name: 'Dragon Breath',   damage: 4, pellets: 4, cooldown: 700,  speed: 6,  life: 55,  color: '#ff7a45' },
    { id: 24, name: 'Golden Revolver', damage: 4, pellets: 1, cooldown: 480,  speed: 11, life: 90,  color: '#ffd700' },
    { id: 25, name: 'Pulse Cannon',    damage: 3, pellets: 1, cooldown: 260,  speed: 10, life: 85,  color: '#7bd5ff' },
    { id: 26, name: 'Meteor Staff',    damage: 5, pellets: 1, cooldown: 1100, speed: 7,  life: 100, color: '#ff9d3c' },
    { id: 27, name: 'Soul Reaper',     damage: 3, pellets: 1, cooldown: 500,  speed: 10, life: 90,  color: '#b0ffd0' },
    { id: 28, name: 'Railgun',         damage: 6, pellets: 1, cooldown: 1250, speed: 18, life: 110, color: '#c4f1ff' },
    { id: 29, name: 'Starfall',        damage: 5, pellets: 3, cooldown: 900,  speed: 9,  life: 95,  color: '#ffe08a' }
  ];

  if (typeof module === 'object' && module.exports) {
    module.exports = { WEAPONS: WEAPONS };
  } else {
    root.DL = root.DL || {};
    root.DL.WEAPONS = WEAPONS;
  }
})(typeof window !== 'undefined' ? window : globalThis);
