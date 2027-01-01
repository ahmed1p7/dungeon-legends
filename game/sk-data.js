/* Dungeon Legends — Soul Knight Complete Data Layer (8 Heroes, 42 Weapons, 16 Enemies, 5 Bosses, 4 Biomes, 12 Buffs) */
(function (root) {
  'use strict';

  const RARITIES = {
    common:    { id: 'common',    name: 'Common',    nameAr: 'عادي',   color: '#b8c4d4', dmgMul: 1.0,  critBonus: 0,    price: 40 },
    rare:      { id: 'rare',      name: 'Rare',      nameAr: 'نادر',   color: '#4da6ff', dmgMul: 1.15, critBonus: 0.03, price: 85 },
    epic:      { id: 'epic',      name: 'Epic',      nameAr: 'ملحمي',  color: '#c06eff', dmgMul: 1.3, critBonus: 0.06, price: 140 },
    legendary: { id: 'legendary', name: 'Legendary', nameAr: 'أسطوري', color: '#ffd54f', dmgMul: 1.5, critBonus: 0.10, price: 220 }
  };

  /* Exact 8 Soul Knight Heroes */
  const SK_HEROES = [
    {
      id: 'knight', name: 'Knight', nameAr: 'الفارس',
      hp: 7, armor: 6, energy: 200, crit: 0.05, speed: 3.1,
      color: '#4da6ff', startWeapon: 'pistol', secondWeapon: 'sword',
      skillId: 'shield_bash', skillName: 'Shield Bash', skillNameAr: 'ضربة الدرع',
      skillCd: 7.0, unlockCost: 0,
      desc: 'Balanced. Shield Bash absorbs next hit + knockback.',
      descAr: 'متوازن. ضربة الدرع تمتص الضربة القادمة وتدفع الأعداء.'
    },
    {
      id: 'rogue', name: 'Rogue', nameAr: 'المارق',
      hp: 5, armor: 4, energy: 200, crit: 0.15, speed: 3.9,
      color: '#7986cb', startWeapon: 'dagger', secondWeapon: 'twin_pistols',
      skillId: 'shadow_dash', skillName: 'Shadow Dash', skillNameAr: 'اندفاع الظل',
      skillCd: 3.5, unlockCost: 0,
      desc: 'Fast, low HP, high crit. Dash + 0.5s invincibility.',
      descAr: 'سريع وحرجة عالية. اندفاع مع 0.5 ثانية من الحصانة.'
    },
    {
      id: 'wizard', name: 'Wizard', nameAr: 'الساحر',
      hp: 4, armor: 5, energy: 260, crit: 0.08, speed: 3.1,
      color: '#9c6eff', startWeapon: 'fire_staff', secondWeapon: 'ice_staff',
      skillId: 'arcane_nova', skillName: 'Arcane Nova', skillNameAr: 'نوفا سحرية',
      skillCd: 6.5, unlockCost: 400,
      desc: 'High Energy, low HP. Arcane Nova AoE blast.',
      descAr: 'طاقة عالية. انفجار سحري واسع يصعق الأعداء.'
    },
    {
      id: 'assassin', name: 'Assassin', nameAr: 'القاتل',
      hp: 5, armor: 5, energy: 200, crit: 0.22, speed: 3.7,
      color: '#ff3d5a', startWeapon: 'katana', secondWeapon: 'dagger',
      skillId: 'blade_storm', skillName: 'Blade Storm', skillNameAr: 'عاصفة النصال',
      skillCd: 6.0, unlockCost: 600,
      desc: 'Very high crit. Spin + hit all nearby enemies.',
      descAr: 'حرجة عالية جداً. دوران يضرب كل الأعداء القريبين.'
    },
    {
      id: 'elf', name: 'Elf', nameAr: 'الآلف',
      hp: 6, armor: 5, energy: 200, crit: 0.14, speed: 3.3,
      color: '#2ea86e', startWeapon: 'hunter_bow', secondWeapon: 'spear',
      skillId: 'arrow_rain', skillName: 'Arrow Rain', skillNameAr: 'مطر السهام',
      skillCd: 7.5, unlockCost: 800,
      desc: 'High accuracy, long range. Arrow barrage in an area.',
      descAr: 'دقة ومدى طويل. وابل سهام يمطر على منطقة الأعداء.'
    },
    {
      id: 'priestess', name: 'Priestess', nameAr: 'الكاهنة',
      hp: 4, armor: 6, energy: 220, crit: 0.06, speed: 3.1,
      color: '#ffd15c', startWeapon: 'holy_orb', secondWeapon: 'lightning_staff',
      skillId: 'holy_light', skillName: 'Holy Light', skillNameAr: 'النور المقدس',
      skillCd: 8.5, unlockCost: 1000,
      desc: 'Support. Holy Light heals you + damages enemies.',
      descAr: 'دعم. يعالج صحتك ويلحق الضرر بالأعداء القريبين.'
    },
    {
      id: 'berserker', name: 'Berserker', nameAr: 'الهائج',
      hp: 10, armor: 4, energy: 180, crit: 0.10, speed: 2.75,
      color: '#e53935', startWeapon: 'hammer', secondWeapon: 'dual_blades',
      skillId: 'rage', skillName: 'Rage', skillNameAr: 'الغضب',
      skillCd: 9.0, unlockCost: 1200,
      desc: 'Huge HP & damage. x2 DMG + x1.5 fire rate temporarily.',
      descAr: 'صحة وضرر هائلان. ضرر ×2 وسرعة هجوم ×1.5 مؤقتاً.'
    },
    {
      id: 'engineer', name: 'Engineer', nameAr: 'المهندس',
      hp: 6, armor: 6, energy: 200, crit: 0.08, speed: 3.0,
      color: '#f5b83d', startWeapon: 'shotgun', secondWeapon: 'pistol',
      skillId: 'turret', skillName: 'Turret', skillNameAr: 'برج آلي',
      skillCd: 9.5, unlockCost: 1000,
      desc: 'Places a temporary auto-firing turret.',
      descAr: 'يضع برجاً آلياً مؤقتاً يطلق النار على الأعداء.'
    },
    {
      id: 'marksman', name: 'Marksman', nameAr: 'القناصة',
      hp: 5, armor: 4, energy: 220, crit: 0.30, speed: 3.2,
      color: '#6b8a4f', startWeapon: 'marksman_dmr', secondWeapon: 'crossbow',
      skillId: 'sniper_volley', skillName: 'Sniper Volley', skillNameAr: 'رشقة القناص',
      skillCd: 8.0, unlockCost: 900,
      desc: 'Fires 5 piercing tracer shots in a spread.',
      descAr: 'تطلق 5 طلقات خارقة متفرقة تصل للأبعد.'
    },
    {
      id: 'necromancer', name: 'Necromancer', nameAr: 'مستدعي الهياكل',
      hp: 5, armor: 5, energy: 240, crit: 0.10, speed: 3.0,
      color: '#4a3a66', startWeapon: 'summon_staff', secondWeapon: 'poison_staff',
      skillId: 'raise_skeletons', skillName: 'Raise Skeletons', skillNameAr: 'استدعاء الهياكل',
      skillCd: 10.0, unlockCost: 1200,
      desc: 'Summons 2 skeleton archers that fight beside you.',
      descAr: 'يستدعي هيكلين برماحيين يقاتلان بجانبك.'
    },
    {
      id: 'chrono', name: 'Chrono', nameAr: 'ساحر الزمن',
      hp: 5, armor: 5, energy: 260, crit: 0.08, speed: 3.1,
      color: '#2e6ea8', startWeapon: 'void_staff', secondWeapon: 'glacier_bow',
      skillId: 'time_field', skillName: 'Time Field', skillNameAr: 'حقل الزمن',
      skillCd: 11.0, unlockCost: 1500,
      desc: 'Slows every enemy in the room for 5 seconds.',
      descAr: 'يبطئ كل أعداء الغرفة لخمس ثوانٍ.'
    },
    {
      id: 'phantom', name: 'Phantom', nameAr: 'الشبح',
      hp: 4, armor: 5, energy: 220, crit: 0.18, speed: 3.6,
      color: '#a8b8d0', startWeapon: 'shadow_fang', secondWeapon: 'viper_smg',
      skillId: 'vanish', skillName: 'Vanish', skillNameAr: 'الاختفاء',
      skillCd: 9.0, unlockCost: 1500,
      desc: 'Vanish for 3.5s: enemies lose track of you.',
      descAr: 'تختفي 3.5 ثوانٍ فيفقد الأعداء أثرك.'
    }
  ];

  /* 42 Weapons across 3 categories (melee, ranged, magic) & 4 rarities */
  const SK_WEAPONS = [
    // MELEE (12)
    { id: 'sword', name: 'Iron Sword', nameAr: 'سيف حديدي', category: 'melee', sprite: 'sword', rarity: 'common', damage: 8, energy: 0, rate: 0.36, range: 52, arc: 1.57, knockback: 9, crit: 0.10 },
    { id: 'knight_blade', name: 'Knight Blade', nameAr: 'نصل الفارس', category: 'melee', sprite: 'sword', rarity: 'rare', damage: 11, energy: 0, rate: 0.32, range: 56, arc: 1.75, knockback: 11, crit: 0.14 },
    { id: 'sun_sword', name: 'Solaris Edge', nameAr: 'نصل الشمس', category: 'melee', sprite: 'sword', rarity: 'legendary', damage: 14, energy: 1, rate: 0.22, range: 64, arc: 2.0, knockback: 13, crit: 0.24, fireWave: true },
    { id: 'greatsword', name: 'Greatsword', nameAr: 'سيف عظيم', category: 'melee', sprite: 'greatsword', rarity: 'rare', damage: 18, energy: 0, rate: 0.65, range: 72, arc: 3.14, knockback: 16, crit: 0.12 },
    { id: 'titan_cleaver', name: 'Titan Cleaver', nameAr: 'ساطور العملاق', category: 'melee', sprite: 'greatsword', rarity: 'epic', damage: 20, energy: 0, rate: 0.58, range: 80, arc: 3.14, knockback: 20, crit: 0.15 },
    { id: 'dagger', name: 'Quick Dagger', nameAr: 'خنجر سريع', category: 'melee', sprite: 'dagger', rarity: 'common', damage: 6, energy: 0, rate: 0.18, range: 38, arc: 1.2, knockback: 4, crit: 0.28 },
    { id: 'shadow_fang', name: 'Shadow Fang', nameAr: 'ناب الظل', category: 'melee', sprite: 'dagger', rarity: 'epic', damage: 11, energy: 0, rate: 0.16, range: 44, arc: 1.4, knockback: 5, crit: 0.38 },
    { id: 'spear', name: 'Long Spear', nameAr: 'رمح طويل', category: 'melee', sprite: 'spear', rarity: 'common', damage: 9, energy: 0, rate: 0.38, range: 82, arc: 0.65, knockback: 10, crit: 0.14, linear: true },
    { id: 'frost_pike', name: 'Frost Pike', nameAr: 'رمح الصقيع', category: 'melee', sprite: 'spear', rarity: 'rare', damage: 13, energy: 1, rate: 0.36, range: 88, arc: 0.7, knockback: 11, crit: 0.16, slow: 0.45, linear: true },
    { id: 'hammer', name: 'War Hammer', nameAr: 'مطرقة حرب', category: 'melee', sprite: 'hammer', rarity: 'rare', damage: 16, energy: 0, rate: 0.72, range: 64, arc: 6.28, knockback: 18, crit: 0.10, aoe: 64 },
    { id: 'quake_maul', name: 'Quake Maul', nameAr: 'مطرقة الزلزال', category: 'melee', sprite: 'hammer', rarity: 'legendary', damage: 22, energy: 2, rate: 0.66, range: 84, arc: 6.28, knockback: 22, crit: 0.18, aoe: 84 },
    { id: 'dual_blades', name: 'Dual Blades', nameAr: 'نصلان مزدوجان', category: 'melee', sprite: 'dual_blades', rarity: 'rare', damage: 7, energy: 0, rate: 0.16, range: 46, arc: 2.1, knockback: 6, crit: 0.22 },
    { id: 'katana', name: 'Katana', nameAr: 'كاتانا', category: 'melee', sprite: 'katana', rarity: 'epic', damage: 14, energy: 0, rate: 0.25, range: 66, arc: 1.9, knockback: 8, crit: 0.32, dashStrike: true },
    { id: 'blood_katana', name: 'Crimson Katana', nameAr: 'كاتانا القرمزي', category: 'melee', sprite: 'katana', rarity: 'legendary', damage: 16, energy: 1, rate: 0.19, range: 74, arc: 2.2, knockback: 10, crit: 0.40, dashStrike: true },

    // RANGED (18)
    { id: 'pistol', name: 'Bad Pistol', nameAr: 'مسدس البداية', category: 'ranged', sprite: 'pistol', rarity: 'common', damage: 5, energy: 0, rate: 0.28, speed: 9, pellets: 1, spread: 0.04, crit: 0.08, color: '#ffe58a' },
    { id: 'twin_pistols', name: 'Twin Pistols', nameAr: 'مسدسان توأمان', category: 'ranged', sprite: 'pistol', rarity: 'common', damage: 5, energy: 1, rate: 0.26, speed: 9.5, pellets: 2, spread: 0.12, crit: 0.10, color: '#ffe58a' },
    { id: 'deagle', name: 'Desert Eagle', nameAr: 'نسر الصحراء', category: 'ranged', sprite: 'pistol', rarity: 'rare', damage: 10, energy: 1, rate: 0.32, speed: 11, pellets: 1, spread: 0.03, crit: 0.18, color: '#ffd54f' },
    { id: 'golden_revolver', name: 'Golden Revolver', nameAr: 'مسدس ذهبي', category: 'ranged', sprite: 'pistol', rarity: 'legendary', damage: 16, energy: 1, rate: 0.25, speed: 12.5, pellets: 1, spread: 0.02, crit: 0.30, color: '#ffea00', pierce: true },
    { id: 'rifle', name: 'Burst Rifle', nameAr: 'بندقية رشّ', category: 'ranged', sprite: 'rifle', rarity: 'rare', damage: 6, energy: 2, rate: 0.42, speed: 11, pellets: 3, spread: 0.06, burst: true, crit: 0.12, color: '#ffd08a' },
    { id: 'assault_rifle', name: 'Vanguard Rifle', nameAr: 'بندقية الطليعة', category: 'ranged', sprite: 'rifle', rarity: 'epic', damage: 8, energy: 2, rate: 0.32, speed: 12, pellets: 3, spread: 0.05, burst: true, crit: 0.16, color: '#8be3ef' },
    { id: 'shotgun', name: 'Short Shotgun', nameAr: 'بندقية صيد', category: 'ranged', sprite: 'shotgun', rarity: 'common', damage: 4, energy: 2, rate: 0.62, speed: 8.5, pellets: 5, spread: 0.38, crit: 0.08, color: '#ffab6b' },
    { id: 'heavy_shotgun', name: 'Riot Shotgun', nameAr: 'بندقية ثقيلة', category: 'ranged', sprite: 'shotgun', rarity: 'epic', damage: 5, energy: 3, rate: 0.58, speed: 9, pellets: 7, spread: 0.46, crit: 0.12, color: '#ff8a65' },
    { id: 'sniper', name: 'Scout Sniper', nameAr: 'قناصة كشّاف', category: 'ranged', sprite: 'sniper', rarity: 'rare', damage: 22, energy: 3, rate: 0.85, speed: 16, pellets: 1, spread: 0.0, pierce: true, crit: 0.32, color: '#80deea' },
    { id: 'rail_sniper', name: 'Rail Sniper', nameAr: 'قناصة كهرومغناطيسية', category: 'ranged', sprite: 'sniper', rarity: 'legendary', damage: 30, energy: 3, rate: 0.68, speed: 19, pellets: 1, spread: 0.0, pierce: true, crit: 0.45, color: '#42f5ff' },
    { id: 'hunter_bow', name: 'Hunter Bow', nameAr: 'قوس الصياد', category: 'ranged', sprite: 'bow', rarity: 'common', damage: 11, energy: 1, rate: 0.48, speed: 11.5, pellets: 1, spread: 0.02, crit: 0.22, color: '#d8f0a0', arrow: true },
    { id: 'storm_bow', name: 'Tempest Bow', nameAr: 'قوس العاصفة', category: 'ranged', sprite: 'bow', rarity: 'epic', damage: 14, energy: 2, rate: 0.40, speed: 13, pellets: 3, spread: 0.18, crit: 0.25, color: '#69f0ae', arrow: true },
    { id: 'crossbow', name: 'Iron Crossbow', nameAr: 'نشّاب حديدي', category: 'ranged', sprite: 'crossbow', rarity: 'rare', damage: 14, energy: 2, rate: 0.50, speed: 13, pellets: 1, spread: 0.01, pierce: true, crit: 0.24, color: '#ffe082', arrow: true },
    { id: 'smg', name: 'SMG-9', nameAr: 'رشاش خفيف', category: 'ranged', sprite: 'smg', rarity: 'common', damage: 4, energy: 1, rate: 0.10, speed: 9.5, pellets: 1, spread: 0.20, crit: 0.06, color: '#fff59d' },
    { id: 'viper_smg', name: 'Viper SMG', nameAr: 'رشاش الأفعى', category: 'ranged', sprite: 'smg', rarity: 'epic', damage: 6, energy: 1, rate: 0.085, speed: 10.5, pellets: 1, spread: 0.16, crit: 0.14, color: '#a5ff73' },
    { id: 'rocket_launcher', name: 'Rocket Launcher', nameAr: 'قاذف صواريخ', category: 'ranged', sprite: 'rocket', rarity: 'epic', damage: 24, energy: 5, rate: 0.90, speed: 7.5, pellets: 1, spread: 0.03, explosive: 72, crit: 0.10, color: '#ff6e40' },
    { id: 'omega_launcher', name: 'Doom Bazooka', nameAr: 'بازوكا الدمار', category: 'ranged', sprite: 'rocket', rarity: 'legendary', damage: 28, energy: 5, rate: 0.72, speed: 8.5, pellets: 1, spread: 0.02, explosive: 96, crit: 0.16, color: '#ff3d00' },
    { id: 'laser_gun', name: 'Laser Gun', nameAr: 'مسدس الليزر', category: 'ranged', sprite: 'laser', rarity: 'rare', damage: 5, energy: 1, rate: 0.085, speed: 19, pellets: 1, spread: 0.01, laser: true, pierce: true, crit: 0.14, color: '#42f5ff' },

    // MAGIC (10)
    { id: 'fire_staff', name: 'Fire Staff', nameAr: 'عصا النار', category: 'magic', sprite: 'fire_staff', rarity: 'common', damage: 8, energy: 3, rate: 0.44, speed: 8.5, pellets: 1, spread: 0.05, explosive: 48, crit: 0.10, color: '#ff7043' },
    { id: 'inferno_staff', name: 'Inferno Staff', nameAr: 'عصا الجحيم', category: 'magic', sprite: 'fire_staff', rarity: 'legendary', damage: 13, energy: 4, rate: 0.36, speed: 9.5, pellets: 3, spread: 0.25, explosive: 56, crit: 0.16, color: '#ff3d00' },
    { id: 'ice_staff', name: 'Ice Staff', nameAr: 'عصا الجليد', category: 'magic', sprite: 'ice_staff', rarity: 'common', damage: 6, energy: 3, rate: 0.40, speed: 9, pellets: 2, spread: 0.16, slow: 0.55, freezeChance: 0.30, crit: 0.10, color: '#6ee7ff' },
    { id: 'glacier_staff', name: 'Glacier Staff', nameAr: 'عصا الصقيع الأعظم', category: 'magic', sprite: 'ice_staff', rarity: 'epic', damage: 10, energy: 4, rate: 0.38, speed: 10, pellets: 4, spread: 0.30, slow: 0.65, freezeChance: 0.45, crit: 0.16, color: '#29b6f6' },
    { id: 'lightning_staff', name: 'Lightning Staff', nameAr: 'عصا البرق', category: 'magic', sprite: 'lightning_staff', rarity: 'rare', damage: 9, energy: 3, rate: 0.42, speed: 12, pellets: 1, spread: 0.04, chain: 3, crit: 0.18, color: '#ffea00' },
    { id: 'storm_staff', name: 'Zeus Scepter', nameAr: 'صولجان الرعد', category: 'magic', sprite: 'lightning_staff', rarity: 'legendary', damage: 17, energy: 4, rate: 0.32, speed: 13.5, pellets: 1, spread: 0.03, chain: 6, stun: true, crit: 0.26, color: '#fff176' },
    { id: 'poison_staff', name: 'Poison Staff', nameAr: 'عصا السم', category: 'magic', sprite: 'poison_staff', rarity: 'rare', damage: 6, energy: 3, rate: 0.42, speed: 8.5, pellets: 2, spread: 0.20, dot: 3, crit: 0.08, color: '#7ef059' },
    { id: 'summon_staff', name: 'Summon Staff', nameAr: 'عصا الاستدعاء', category: 'magic', sprite: 'summon_staff', rarity: 'epic', damage: 8, energy: 6, rate: 0.90, speed: 8, pellets: 1, spread: 0.0, summon: true, crit: 0.10, color: '#ce93d8' },
    { id: 'void_staff', name: 'Void Staff', nameAr: 'عصا الفراغ', category: 'magic', sprite: 'void_staff', rarity: 'epic', damage: 9, energy: 4, rate: 0.56, speed: 7.5, pellets: 1, spread: 0.0, pull: 90, crit: 0.16, color: '#b388ff' },
    { id: 'holy_orb', name: 'Holy Orb', nameAr: 'الكرة المقدسة', category: 'magic', sprite: 'holy_orb', rarity: 'rare', damage: 8, energy: 2, rate: 0.36, speed: 10, pellets: 1, spread: 0.04, healOnCrit: true, crit: 0.16, color: '#ffe66d' },

    // EXPANSION (v2.1) — 10 additional weapons
    { id: 'reaper_scythe', name: 'Reaper Scythe', nameAr: 'منجل الحاصد', category: 'melee', sprite: 'scythe', rarity: 'epic', damage: 22, energy: 1, rate: 0.55, range: 78, arc: 2.6, knockback: 14, crit: 0.20, lifesteal: true, color: '#b388ff' },
    { id: 'tide_trident', name: 'Tide Trident', nameAr: 'رمح المد', category: 'melee', sprite: 'trident', rarity: 'rare', damage: 15, energy: 0, rate: 0.34, range: 92, arc: 0.7, knockback: 12, crit: 0.16, slow: 0.4, linear: true, color: '#4fc3f7' },
    { id: 'storm_chakram', name: 'Storm Chakram', nameAr: 'قرص العاصفة', category: 'melee', sprite: 'chakram', rarity: 'epic', damage: 12, energy: 1, rate: 0.22, range: 60, arc: 6.28, knockback: 7, crit: 0.26, aoe: 56, color: '#5ce1ff' },
    { id: 'rune_greatblade', name: 'Rune Greatblade', nameAr: 'نصل الرّون', category: 'melee', sprite: 'greatsword', rarity: 'legendary', damage: 24, energy: 2, rate: 0.62, range: 86, arc: 3.2, knockback: 22, crit: 0.20, fireWave: true, color: '#ce93d8' },
    { id: 'marksman_dmr', name: 'Marksman DMR', nameAr: 'بندقية القناص الثقيلة', category: 'ranged', sprite: 'rifle', rarity: 'epic', damage: 15, energy: 2, rate: 0.48, speed: 14, pellets: 1, spread: 0.02, pierce: true, crit: 0.28, color: '#ffd780' },
    { id: 'twin_smg', name: 'Twin SMG', nameAr: 'رشاش مزدوج', category: 'ranged', sprite: 'smg', rarity: 'rare', damage: 5, energy: 1, rate: 0.09, speed: 10, pellets: 1, spread: 0.18, crit: 0.10, color: '#ffe082' },
    { id: 'flare_launcher', name: 'Flare Launcher', nameAr: 'قاذف الشهب', category: 'ranged', sprite: 'rocket', rarity: 'legendary', damage: 32, energy: 5, rate: 0.78, speed: 8.5, pellets: 1, spread: 0.02, explosive: 104, crit: 0.18, color: '#ffab40' },
    { id: 'plasma_lancer', name: 'Plasma Lancer', nameAr: 'رماح البلازما', category: 'ranged', sprite: 'laser', rarity: 'epic', damage: 7, energy: 2, rate: 0.11, speed: 17, pellets: 1, spread: 0.02, laser: true, pierce: true, crit: 0.16, color: '#ff80ab' },
    { id: 'venom_mist_staff', name: 'Venom Mist Staff', nameAr: 'عصا ضباب السم', category: 'magic', sprite: 'poison_staff', rarity: 'epic', damage: 9, energy: 4, rate: 0.40, speed: 8, pellets: 4, spread: 0.34, dot: 4, crit: 0.12, color: '#a5ff73' },
    { id: 'astral_orb', name: 'Astral Orb', nameAr: 'كرة النجوم', category: 'magic', sprite: 'holy_orb', rarity: 'legendary', damage: 14, energy: 3, rate: 0.34, speed: 11, pellets: 2, spread: 0.10, chain: 3, healOnCrit: true, crit: 0.22, color: '#b3e5fc' },

    // v2.3 — expansion batch: elemental & trick weapons
    { id: 'glacier_bow', name: 'Glacier Bow', nameAr: 'قوس الجليدي', category: 'ranged', sprite: 'bow', rarity: 'epic', damage: 13, energy: 2, rate: 0.46, speed: 12, pellets: 2, spread: 0.14, slow: 0.65, freezeChance: 0.35, crit: 0.20, arrow: true, color: '#8ee9ff' },
    { id: 'flamethrower', name: 'Flamethrower', nameAr: 'قاذفة اللهب', category: 'ranged', sprite: 'rocket', rarity: 'epic', damage: 4, energy: 1, rate: 0.07, speed: 6.5, pellets: 2, spread: 0.5, dot: 3, crit: 0.05, color: '#ff7043' },
    { id: 'boomerang_spear', name: 'Returning Spear', nameAr: 'الرمح الذي يرجع', category: 'ranged', sprite: 'spear', rarity: 'rare', damage: 16, energy: 1, rate: 0.55, speed: 10, pellets: 1, spread: 0.02, returning: true, pierce: true, crit: 0.18, color: '#a8f0ff' },
    { id: 'sticky_bombs', name: 'Sticky Bombs', nameAr: 'القنابل اللاصقة', category: 'ranged', sprite: 'rocket', rarity: 'rare', damage: 10, energy: 2, rate: 0.62, speed: 8, pellets: 1, spread: 0.05, sticky: true, crit: 0.12, color: '#ffa726' },
    { id: 'reflect_shield', name: 'Aegis Shield', nameAr: 'درع الانعكاس', category: 'melee', sprite: 'dual_blades', rarity: 'epic', damage: 10, energy: 0, rate: 0.42, range: 58, arc: 2.4, knockback: 12, reflect: true, crit: 0.10, color: '#ffe082' },
    { id: 'void_reaper', name: 'Void Reaper', nameAr: 'حاصد الفراغ', category: 'melee', sprite: 'scythe', rarity: 'legendary', damage: 24, energy: 2, rate: 0.45, range: 82, arc: 2.8, knockback: 16, lifesteal: true, pull: 110, crit: 0.24, color: '#9d4edd' },
    { id: 'starfall_bow', name: 'Starfall Bow', nameAr: 'قوس نجمي', category: 'ranged', sprite: 'bow', rarity: 'legendary', damage: 16, energy: 2, rate: 0.45, speed: 14, pellets: 3, spread: 0.2, explosive: 60, crit: 0.28, arrow: true, color: '#ffe28a' }
  ];

  /* 15 enemies across 3 worlds — 5 archetypes each (melee rusher / shooter / dasher / bomber / summoner).
     sprite = key in the enemy sheet; elite variants are grown at runtime (bigger, stronger, crowned). */
  const SK_ENEMIES = {
    // ===== World 1 — الغابة الهامسة (Whispering Woods) =====
    mossling:       { id: 'mossling',       biome: 'forest',  ai: 'rusher',   sprite: 'slime',            hp: 16, dmg: 1, speed: 1.15, radius: 13, coins: 2, split: true,  color: '#5be36b' },
    vine_archer:    { id: 'vine_archer',    biome: 'forest',  ai: 'shooter',  sprite: 'archer',           hp: 18, dmg: 1, speed: 1.05, radius: 13, coins: 3, color: '#6bd164', bulletColor: '#d8f0a0' },
    tusk_boar:      { id: 'tusk_boar',      biome: 'forest',  ai: 'charger',  sprite: 'boar',             hp: 30, dmg: 2, speed: 1.25, radius: 15, coins: 4, color: '#8d563c' },
    spore_bomber:   { id: 'spore_bomber',   biome: 'forest',  ai: 'bomber',   sprite: 'bomber_forest',    hp: 14, dmg: 2, speed: 1.55, radius: 12, coins: 4, blast: 78, color: '#a5d64f' },
    moss_shaman:    { id: 'moss_shaman',    biome: 'forest',  ai: 'summoner', sprite: 'summoner_forest',  hp: 26, dmg: 1, speed: 1.00, radius: 13, coins: 5, minion: 'mossling',      color: '#7ef08a', bulletColor: '#a8ff60' },
    // ===== World 1 — الأعداء الجدد (تصميم 2.5Q تشيبي + إضاءة نيون) =====
    goblin_scout:   { id: 'goblin_scout',   biome: 'forest',  ai: 'slasher',  sprite: 'goblin_scout',   hp: 18, dmg: 1, speed: 1.30, radius: 13, coins: 3, color: '#7ec850' },
    skeleton_archer:{ id: 'skeleton_archer',biome: 'forest',  ai: 'kiter',    sprite: 'skeleton_archer',hp: 16, dmg: 1, speed: 1.10, radius: 12, coins: 3, color: '#e8ecf2', bulletColor: '#e8f0ff' },
    wild_boar:      { id: 'wild_boar',      biome: 'forest',  ai: 'boar',     sprite: 'wild_boar',     hp: 32, dmg: 2, speed: 1.15, radius: 15, coins: 4, color: '#8d563c' },
    forest_shaman:  { id: 'forest_shaman',  biome: 'forest',  ai: 'shaman',   sprite: 'forest_shaman', hp: 28, dmg: 1, speed: 0.95, radius: 13, coins: 6, minion: 'forest_imp', color: '#7ef08a', bulletColor: '#a8ff60' },
    barrel_bomber:  { id: 'barrel_bomber',  biome: 'forest',  ai: 'lobber',   sprite: 'barrel_bomber', hp: 20, dmg: 2, speed: 1.10, radius: 13, coins: 5, color: '#c98b4a' },
    forest_imp:     { id: 'forest_imp',     biome: 'forest',  ai: 'rusher',   sprite: 'forest_imp',    hp: 8,  dmg: 1, speed: 1.55, radius: 9,  coins: 1, color: '#b388ff' },
    // ===== World 2 — قلعة العاصفة (Stormhold Castle) =====
    iron_squire:    { id: 'iron_squire',    biome: 'castle',  ai: 'rusher',   sprite: 'armored_knight',   hp: 34, dmg: 2, speed: 1.40, radius: 15, coins: 4, shield: 10, color: '#97a6ba' },
    hex_mage:       { id: 'hex_mage',       biome: 'castle',  ai: 'shooter',  sprite: 'castle_wizard',    hp: 26, dmg: 2, speed: 1.10, radius: 14, coins: 5, teleport: true, color: '#b388ff', bulletColor: '#e040fb' },
    gargoyle:       { id: 'gargoyle',       biome: 'castle',  ai: 'charger',  sprite: 'gargoyle',         hp: 42, dmg: 2, speed: 1.20, radius: 15, coins: 5, color: '#8a92a1' },
    keg_gremlin:    { id: 'keg_gremlin',    biome: 'castle',  ai: 'bomber',   sprite: 'bomber_castle',    hp: 18, dmg: 2, speed: 1.65, radius: 12, coins: 5, blast: 84, color: '#6d88a8' },
    grave_summoner: { id: 'grave_summoner', biome: 'castle',  ai: 'summoner', sprite: 'summoner_castle',  hp: 34, dmg: 2, speed: 1.00, radius: 14, coins: 7, minion: 'iron_squire',   color: '#9c6eff', bulletColor: '#ce93d8' },
    grave_healer:   { id: 'grave_healer',   biome: 'castle',  ai: 'healer',   sprite: 'grave_healer',     hp: 40, dmg: 1, speed: 0.90, radius: 14, coins: 6, healAmount: 4, color: '#7ef08a' },
    shieldbearer:   { id: 'shieldbearer',   biome: 'castle',  ai: 'shielder', sprite: 'shieldbearer',     hp: 60, dmg: 2, speed: 1.00, radius: 16, coins: 8, color: '#8a99ad' },
    coin_thief:     { id: 'coin_thief',     biome: 'castle',  ai: 'thief',    sprite: 'coin_thief',       hp: 22, dmg: 1, speed: 2.30, radius: 12, coins: 6, color: '#ffd54f' },
    split_squire:   { id: 'split_squire',   biome: 'castle',  ai: 'rusher',   sprite: 'armored_knight',   hp: 36, dmg: 2, speed: 1.30, radius: 14, coins: 4, split: true, color: '#97a6ba' },
    cinder_split:   { id: 'cinder_split',   biome: 'volcano', ai: 'rusher',   sprite: 'imp',              hp: 32, dmg: 2, speed: 1.40, radius: 13, coins: 4, split: true, color: '#ff7043' },
    // ===== World 3 — جوف الحمم (Molten Hollow) =====
    cinder_imp:     { id: 'cinder_imp',     biome: 'volcano', ai: 'rusher',   sprite: 'imp',              hp: 30, dmg: 2, speed: 1.55, radius: 13, coins: 5, color: '#f04538' },
    ember_caster:   { id: 'ember_caster',   biome: 'volcano', ai: 'shooter',  sprite: 'ember_caster',     hp: 28, dmg: 2, speed: 1.10, radius: 14, coins: 5, color: '#ff8a50', bulletColor: '#ff7043' },
    ash_hound:      { id: 'ash_hound',      biome: 'volcano', ai: 'charger',  sprite: 'hellhound',        hp: 44, dmg: 2, speed: 1.35, radius: 15, coins: 6, color: '#ff5722' },
    magma_bomber:   { id: 'magma_bomber',   biome: 'volcano', ai: 'bomber',   sprite: 'bomber_volcano',   hp: 22, dmg: 3, speed: 1.70, radius: 12, coins: 6, blast: 92, color: '#ff6430' },
    flame_cultist:  { id: 'flame_cultist',  biome: 'volcano', ai: 'summoner', sprite: 'summoner_volcano', hp: 40, dmg: 2, speed: 1.05, radius: 14, coins: 8, minion: 'cinder_imp',    color: '#ffab40', bulletColor: '#ff9100' },
    // ===== Ice world =====
    ice_slime:      { id: 'ice_slime',      biome: 'ice',     ai: 'rusher',   sprite: 'ice_slime',        hp: 24, dmg: 1, speed: 1.10, radius: 13, coins: 3, slowHit: true, color: '#6ee7ff' },
    penguin_knight: { id: 'penguin_knight', biome: 'ice',     ai: 'rusher',   sprite: 'penguin_knight',   hp: 36, dmg: 2, speed: 1.45, radius: 14, coins: 4, shield: 12, color: '#5ce1ff' },
    snow_mage:      { id: 'snow_mage',      biome: 'ice',     ai: 'shooter',  sprite: 'snow_mage',        hp: 26, dmg: 1, speed: 1.00, radius: 13, coins: 4, freezeHit: true, color: '#80deea', bulletColor: '#6ee7ff' },
    polar_bear:     { id: 'polar_bear',     biome: 'ice',     ai: 'charger',  sprite: 'polar_bear',       hp: 52, dmg: 2, speed: 1.20, radius: 18, coins: 6, color: '#edf7ff' },
    frost_bomber:   { id: 'frost_bomber',   biome: 'ice',     ai: 'bomber',   sprite: 'bomber_forest',    hp: 18, dmg: 2, speed: 1.55, radius: 12, coins: 4, blast: 80, color: '#9be7ff' },
    // ===== Desert world =====
    sand_stalker:   { id: 'sand_stalker',   biome: 'desert',  ai: 'rusher',   sprite: 'goblin',           hp: 30, dmg: 2, speed: 1.60, radius: 13, coins: 4, color: '#c2a35e' },
    cobra_spitter:  { id: 'cobra_spitter',  biome: 'desert',  ai: 'shooter',  sprite: 'archer',           hp: 26, dmg: 2, speed: 1.05, radius: 13, coins: 4, color: '#d0b06a', bulletColor: '#ffe082' },
    dune_runner:    { id: 'dune_runner',    biome: 'desert',  ai: 'charger',  sprite: 'boar',             hp: 46, dmg: 2, speed: 1.30, radius: 15, coins: 5, color: '#b8985a' },
    scarab_bomber:  { id: 'scarab_bomber',  biome: 'desert',  ai: 'bomber',   sprite: 'bomber_forest',    hp: 20, dmg: 2, speed: 1.65, radius: 12, coins: 5, blast: 86, color: '#e0b050' },
    mirage_shaman:  { id: 'mirage_shaman',  biome: 'desert',  ai: 'summoner', sprite: 'summoner_forest',  hp: 34, dmg: 2, speed: 1.00, radius: 14, coins: 6, minion: 'sand_stalker', color: '#ffe082', bulletColor: '#ffcf5e' },
    // ===== Underwater world =====
    bubble_fish:    { id: 'bubble_fish',    biome: 'underwater', ai: 'rusher',   sprite: 'slime',          hp: 28, dmg: 2, speed: 1.35, radius: 13, coins: 4, color: '#4fc3f7' },
    trident_guard:  { id: 'trident_guard',  biome: 'underwater', ai: 'rusher',   sprite: 'armored_knight', hp: 44, dmg: 2, speed: 1.35, radius: 15, coins: 5, shield: 12, color: '#26a69a' },
    jelly_zapper:   { id: 'jelly_zapper',   biome: 'underwater', ai: 'shooter',  sprite: 'snow_mage',      hp: 28, dmg: 2, speed: 1.00, radius: 13, coins: 4, slowHit: true, color: '#80deea', bulletColor: '#4fc3f7' },
    eel_dasher:     { id: 'eel_dasher',     biome: 'underwater', ai: 'charger',  sprite: 'hellhound',      hp: 46, dmg: 2, speed: 1.30, radius: 15, coins: 5, color: '#00897b' },
    abyss_cultist:  { id: 'abyss_cultist',  biome: 'underwater', ai: 'summoner', sprite: 'summoner_volcano', hp: 36, dmg: 2, speed: 1.05, radius: 14, coins: 6, minion: 'bubble_fish', color: '#26c6da', bulletColor: '#4fc3f7' },
    // ===== Space world =====
    drone_rusher:   { id: 'drone_rusher',   biome: 'space',   ai: 'rusher',   sprite: 'slime',            hp: 30, dmg: 2, speed: 1.55, radius: 13, coins: 5, color: '#9c6eff' },
    alien_gunner:   { id: 'alien_gunner',   biome: 'space',   ai: 'shooter',  sprite: 'archer',           hp: 30, dmg: 2, speed: 1.10, radius: 13, coins: 5, color: '#7ef0d0', bulletColor: '#42f5ff' },
    meteor_bomber:  { id: 'meteor_bomber',  biome: 'space',   ai: 'bomber',   sprite: 'bomber_castle',    hp: 22, dmg: 3, speed: 1.70, radius: 12, coins: 6, blast: 92, color: '#ff8a50' },
    rover_charger:  { id: 'rover_charger',  biome: 'space',   ai: 'charger',  sprite: 'boar',             hp: 50, dmg: 3, speed: 1.30, radius: 16, coins: 6, color: '#b0bec5' },
    void_summoner:  { id: 'void_summoner',  biome: 'space',   ai: 'summoner', sprite: 'summoner_castle',  hp: 38, dmg: 2, speed: 1.05, radius: 14, coins: 7, minion: 'drone_rusher', color: '#ce93d8', bulletColor: '#9c6eff' },
    // ===== Haunted palace =====
    ghost_wisp:     { id: 'ghost_wisp',     biome: 'haunted', ai: 'rusher',   sprite: 'slime',            hp: 26, dmg: 2, speed: 1.45, radius: 13, coins: 5, color: '#c06eff' },
    cursed_squire:  { id: 'cursed_squire',  biome: 'haunted', ai: 'rusher',   sprite: 'armored_knight',   hp: 42, dmg: 2, speed: 1.35, radius: 15, coins: 5, shield: 10, color: '#8a92c8' },
    banshee:        { id: 'banshee',        biome: 'haunted', ai: 'shooter',  sprite: 'castle_wizard',    hp: 30, dmg: 2, speed: 1.10, radius: 14, coins: 5, teleport: true, color: '#ce93d8', bulletColor: '#c06eff' },
    phantom_hound:  { id: 'phantom_hound',  biome: 'haunted', ai: 'charger',  sprite: 'hellhound',        hp: 48, dmg: 3, speed: 1.35, radius: 15, coins: 6, color: '#7986cb' },
    cult_priest:    { id: 'cult_priest',    biome: 'haunted', ai: 'summoner', sprite: 'summoner_forest',  hp: 38, dmg: 2, speed: 1.05, radius: 14, coins: 7, minion: 'ghost_wisp', color: '#e040fb', bulletColor: '#c06eff' }
  };

  /* Bosses — one guardian per world (3 patterns each + enrage phase under 50% HP).
     frozen_colossus & ancient_dragon remain as bonus encounters (New Game+ variants). */
  const SK_BOSSES = {
    goblin_king:     { id: 'goblin_king',     biome: 'forest',  name: 'Goblin King',     nameAr: 'ملك الغوبلن',   hp: 420, color: '#ff5252', summon: 'goblin_scout', phaseAt: [0.65, 0.30], size: 3 },
    crypt_guardian:  { id: 'crypt_guardian',  biome: 'castle',  name: 'Crypt Guardian', nameAr: 'حارس السرداب',   hp: 880, color: '#42f5ff', summon: 'forest_imp',   phaseAt: [0.60, 0.25], size: 3 },
    trench_leviathan:{ id: 'trench_leviathan',biome: 'underwater', name: 'Trench Leviathan', nameAr: 'ليفياثان الخندق', hp: 560, color: '#26c6da', summon: 'bubble_fish', phaseAt: [0.55, 0.25], size: 3 },
    dune_sovereign:  { id: 'dune_sovereign',  biome: 'desert',  name: 'Dune Sovereign', nameAr: 'سيّد الكثبان',   hp: 520, color: '#ffb300', summon: 'sand_stalker', phaseAt: [0.55, 0.25], size: 3 },
    phantom_sovereign:{ id: 'phantom_sovereign', biome: 'haunted', name: 'Phantom Sovereign', nameAr: 'السيّد الشبح', hp: 760, color: '#ce93d8', summon: 'ghost_wisp', phaseAt: [0.55, 0.25], size: 3 },
    forest_warden:   { id: 'forest_warden',   biome: 'forest',  name: 'Verdant Warden',  nameAr: 'حارس الغابة الأخضر', hp: 340, color: '#5be36b', summon: 'mossling' },
    frozen_colossus: { id: 'frozen_colossus', biome: 'ice',     name: 'Frozen Colossus', nameAr: 'عملاق الصقيع',       hp: 480, color: '#6ee7ff', summon: 'ice_slime' },
    demon_lord:      { id: 'demon_lord',      biome: 'volcano', name: 'Ash Sovereign',   nameAr: 'سيّد الرماد',        hp: 640, color: '#ff5722', summon: 'cinder_imp', phaseAt: [0.5, 0.22] },
    armored_king:    { id: 'armored_king',    biome: 'castle',  name: 'Stormhold King',  nameAr: 'ملك القلعة',         hp: 820, color: '#ffd54f', summon: 'iron_squire' },
    ancient_dragon:  { id: 'ancient_dragon',  biome: 'volcano', name: 'Magma Dragon',    nameAr: 'تنين الحمم',         hp: 1080, color: '#ff1744', summon: 'cinder_imp' },
    mirror_lord:     { id: 'mirror_lord',     biome: 'castle',  name: 'Mirror Lord',     nameAr: 'سيّد المرايا',       hp: 760, color: '#5ce1ff', summon: null, mirror: true },
    secret_watcher:  { id: 'secret_watcher',  biome: null,      name: 'The Watcher',     nameAr: 'المراقب السري',      hp: 920, color: '#42f5ff', summon: null, secret: true }
  };

  /* 3 Worlds × 5 Stages each (1-1 … 3-5). tileRow maps each world to its tile row in the sheet. */
  const SK_BIOMES = [
    { id: 'forest',  index: 0, tileRow: 0, stages: 5, name: 'Whispering Woods', nameAr: 'الغابة الهامسة', bossId: 'goblin_king', bonusBoss: 'forest_warden', enemies: ['goblin_scout', 'skeleton_archer', 'wild_boar', 'forest_shaman', 'barrel_bomber'], bg: '#16291e', accent: '#7ef08a', neon: ['#00f7ff', '#ffe600'], music: 'forest', trapKinds: ['spike', 'poison'] },
    { id: 'castle',  index: 1, tileRow: 3, stages: 5, name: 'Stormhold Castle', nameAr: 'قلعة العاصفة',   bossId: 'crypt_guardian', bonusBoss: 'armored_king', neon: ['#b388ff', '#ffd54f'], enemies: ['iron_squire', 'hex_mage', 'gargoyle', 'keg_gremlin', 'grave_summoner', 'grave_healer', 'shieldbearer', 'coin_thief', 'split_squire'], bg: '#1c1d29', accent: '#ffd54f', music: 'castle', trapKinds: ['spike', 'poison'] },
    { id: 'volcano', index: 2, tileRow: 2, stages: 5, name: 'Molten Hollow',    nameAr: 'جوف الحمم',      bossId: 'demon_lord',      enemies: ['cinder_imp', 'ember_caster', 'ash_hound', 'magma_bomber', 'flame_cultist', 'coin_thief', 'cinder_split'], bg: '#2b1212', accent: '#ff7043', neon: ['#ff9100', '#ffe600'], music: 'inferno', trapKinds: ['lava', 'spike'], bonusBoss: 'ancient_dragon' },
    { id: 'ice',        index: 3, tileRow: 1, stages: 5, name: 'Frozen Depths',   nameAr: 'الأعماق الجليدية', bossId: 'frozen_colossus', enemies: ['ice_slime', 'penguin_knight', 'snow_mage', 'polar_bear', 'frost_bomber'], bg: '#122633', accent: '#80eaff', neon: ['#00f7ff', '#ffffff'], music: 'ice', trapKinds: ['spike'], slippery: true },
    { id: 'desert',     index: 4, tileRow: 4, stages: 5, name: 'Sunscorch Dunes', nameAr: 'كثبان الحرق',      bossId: 'dune_sovereign', bonusBoss: 'armored_king', neon: ['#ffb300', '#ffe600'], enemies: ['sand_stalker', 'cobra_spitter', 'dune_runner', 'scarab_bomber', 'mirage_shaman'], bg: '#5e4a20', accent: '#ffe082', music: 'inferno', trapKinds: ['spike', 'lava'] },
    { id: 'underwater', index: 5, tileRow: 5, stages: 5, name: 'Abyss Trench',    nameAr: 'خندق الهاوية',     bossId: 'trench_leviathan', bonusBoss: 'frozen_colossus', neon: ['#00f7ff', '#7ef08a'], enemies: ['bubble_fish', 'trident_guard', 'jelly_zapper', 'eel_dasher', 'abyss_cultist'], bg: '#0e2a38', accent: '#4fc3f7', music: 'ice', trapKinds: ['poison'], slippery: true },
    { id: 'space',      index: 6, tileRow: 6, stages: 5, name: 'Void Sector',     nameAr: 'قطاع الفراغ',      bossId: 'mirror_lord',     enemies: ['drone_rusher', 'alien_gunner', 'meteor_bomber', 'rover_charger', 'void_summoner'], bg: '#141024', accent: '#9c6eff', neon: ['#c06eff', '#00f7ff'], music: 'castle', trapKinds: ['lava', 'spike'] },
    { id: 'haunted',    index: 7, tileRow: 7, stages: 5, name: 'Haunted Palace',  nameAr: 'القصر المسكون',    bossId: 'phantom_sovereign', bonusBoss: 'demon_lord', enemies: ['ghost_wisp', 'cursed_squire', 'banshee', 'phantom_hound', 'cult_priest'], bg: '#1a1626', accent: '#c06eff', neon: ['#c06eff', '#ffe600'], music: 'inferno', trapKinds: ['poison', 'spike'], darkChance: 0.5, bonusBoss: 'secret_watcher' }
  ];

  /* 12 Run Buffs (Pick 1 of 3 after each boss) */
  const SK_BUFFS = [
    { id: 'cursed_glass',  name: '⚔ Blood Pact (CURSED)',      nameAr: '☠ عقد الدم — +40% ضرر، -2 صحة قصوى',   icon: '☠', cursed: true, apply: { dmg: 1.4, maxHp: -2 } },
    { id: 'cursed_sloth',  name: '🛡 Iron Skin (CURSED)',      nameAr: '☠ جلد حديدي — +2 درع، -15% سرعة',      icon: '☠', cursed: true, apply: { armor: 2, speed: -0.15 } },
    { id: 'cursed_greed',  name: '◈ Greed (CURSED)',           nameAr: '☠ الجشع — +50% عملات، -1 درع أقصى',    icon: '☠', cursed: true, apply: { coins: 1.5, maxArmor: -1 } },
  ];
  // Regular buffs (cursed ones appear rarely in offers)
  const SK_BUFFS_MORE = [
    { id: 'dmg_20',     name: '+20% Damage',       nameAr: '+20% ضرر',             icon: '⚔' },
    { id: 'armor_1',    name: '+1 Armor',          nameAr: '+1 درع',               icon: '🛡' },
    { id: 'max_hp_3',   name: '+3 Max HP',         nameAr: '+3 أقصى صحة',          icon: '❤' },
    { id: 'crit_10',    name: 'Crit +10%',         nameAr: '+10% ضربة حرجة',       icon: '✦' },
    { id: 'fire_15',    name: 'Fire Rate +15%',    nameAr: '+15% سرعة إطلاق',      icon: '⚡' },
    { id: 'lifesteal',  name: 'Life Steal 10%',    nameAr: 'سرقة حياة 10%',        icon: '🩸' },
    { id: 'pierce',     name: 'Bullet Pierce',     nameAr: 'رصاص خارق',            icon: '➹' },
    { id: 'auto_heal',  name: 'Auto Heal',         nameAr: 'شفاء تلقائي',          icon: '✚' },
    { id: 'energy_50',  name: 'Energy Regen +50%', nameAr: '+50% تجدد الطاقة',     icon: '★' },
    { id: 'speed_15',   name: 'Move Speed +15%',   nameAr: '+15% سرعة حركة',       icon: '»' },
    { id: 'extra_life', name: 'Extra Life',        nameAr: 'حياة إضافية',          icon: '♥' },
    { id: 'magnet',     name: 'Coin Magnet',       nameAr: 'مغناطيس العملات',      icon: '◎' }
  ];

  /* Hero skins — palette-swapped sprite variants (sprite: hero_<heroId>_<skinId>).
     Purchased with gems earned from bosses, victories and missions. */
  const SK_SKINS = [
    { id: 'crimson',   heroId: 'knight',    name: 'Crimson Knight',    nameAr: 'الفارس القرمزي',   price: 40 },
    { id: 'jade',      heroId: 'knight',    name: 'Jade Knight',       nameAr: 'فارس اليشم',       price: 60 },
    { id: 'shadow',    heroId: 'rogue',     name: 'Shadow Rogue',      nameAr: 'مارق الظل',        price: 40 },
    { id: 'gilded',    heroId: 'rogue',     name: 'Gilded Rogue',      nameAr: 'المارق المذهّب',   price: 60 },
    { id: 'frost',     heroId: 'wizard',    name: 'Frost Wizard',      nameAr: 'ساحر الصقيع',      price: 40 },
    { id: 'ember',     heroId: 'wizard',    name: 'Ember Wizard',      nameAr: 'ساحر الجمر',       price: 60 },
    { id: 'venom',     heroId: 'assassin',  name: 'Venom Assassin',    nameAr: 'قاتل السم',        price: 40 },
    { id: 'royal',     heroId: 'assassin',  name: 'Royal Assassin',    nameAr: 'القاتل الملكي',    price: 60 },
    { id: 'moon',      heroId: 'elf',       name: 'Moonlight Elf',     nameAr: 'آلف ضوء القمر',    price: 40 },
    { id: 'sunset',    heroId: 'elf',       name: 'Sunset Elf',        nameAr: 'آلف الغروب',       price: 60 },
    { id: 'dawn',      heroId: 'priestess', name: 'Dawn Priestess',    nameAr: 'كاهنة الفجر',      price: 40 },
    { id: 'twilight',  heroId: 'priestess', name: 'Twilight Priestess', nameAr: 'كاهنة الشفق',     price: 60 },
    { id: 'obsidian',  heroId: 'berserker', name: 'Obsidian Berserker', nameAr: 'الهائج الحجري',   price: 40 },
    { id: 'goldhide',  heroId: 'berserker', name: 'Golden Berserker',  nameAr: 'الهائج الذهبي',    price: 60 },
    { id: 'toxic',     heroId: 'engineer',  name: 'Toxic Engineer',    nameAr: 'المهندس السام',    price: 40 },
    { id: 'arctic',    heroId: 'engineer',  name: 'Arctic Engineer',   nameAr: 'مهندس القطب',      price: 60 },
    { id: 'blaze',     heroId: 'knight',    name: 'Blaze Knight',      nameAr: 'الفارس الملتهب',   price: 80 },
    { id: 'ninja',     heroId: 'rogue',     name: 'Ninja',             nameAr: 'النينجا',          price: 80 },
    { id: 'pharaoh',   heroId: 'priestess', name: 'Pharaoh',           nameAr: 'الفرعوني',         price: 80 },
    { id: 'astro',      heroId: 'engineer',  name: 'Astronaut',         nameAr: 'رائد الفضاء',      price: 80 }
  ];

  /* Weapon skins — recolor bullets & slashes (cosmetic) */
  const WEAPON_SKINS = [
    { id: 'ember',  name: 'Ember',      nameAr: 'الجمر',    color: '#ff7043', price: 20 },
    { id: 'venom',  name: 'Venom',      nameAr: 'السم',     color: '#a5ff73', price: 20 },
    { id: 'frost',  name: 'Frost',      nameAr: 'الصقيع',   color: '#6ee7ff', price: 20 },
    { id: 'aurum',  name: 'Aurum',      nameAr: 'الذهبي',   color: '#ffd54f', price: 35 },
    { id: 'void',   name: 'Void',       nameAr: 'الفراغ',   color: '#9d4edd', price: 35 }
  ];

  /* Pet skins (tinted variants of the base pets) */
  const PET_SKINS = [
    { id: 'gold_cat',     basePet: 'cat',        name: 'Golden Cat',    nameAr: 'القط الذهبي',    price: 30 },
    { id: 'shadow_slime', basePet: 'slime_pet',  name: 'Shadow Slime',  nameAr: 'سلايم الظل',     price: 30 },
    { id: 'snow_whelp',   basePet: 'dragon_pet', name: 'Snow Whelp',    nameAr: 'تنين الثلج',     price: 30 }
  ];

  /* Walk trails (particles under the hero) */
  const TRAILS = [
    { id: 'spark', name: 'Sparks',  nameAr: 'الشرر',    color: '#ffd54f', price: 25 },
    { id: 'frost', name: 'Frost',   nameAr: 'الجليد',   color: '#6ee7ff', price: 25 },
    { id: 'flame', name: 'Flames',  nameAr: 'اللهب',    color: '#ff7043', price: 25 }
  ];

  /* Hero accessories (drawn over the sprite) */
  const ACCESSORIES = [
    { id: 'crown',  name: 'Crown',      nameAr: 'التاج',      price: 40 },
    { id: 'halo',   name: 'Halo',       nameAr: 'الهالة',     price: 40 },
    { id: 'scarf',  name: 'Red Scarf',  nameAr: 'الوشاح الأحمر', price: 25 }
  ];

  /* Account frames (menu portrait border) */
  const FRAMES = [
    { id: 'bronze', name: 'Bronze', nameAr: 'برونزي', color: '#cd7f32', price: 0 },
    { id: 'gold',   name: 'Gold',   nameAr: 'ذهبي',   color: '#ffd54f', price: 30 },
    { id: 'neon',   name: 'Neon',   nameAr: 'نيون',   color: '#42f5ff', price: 60 }
  ];

  /* Shop pricing — both currencies are earned purely from gameplay */
  const WEAPON_PRICES = {
    common:    { coins: 60,  gems: 0 },
    rare:      { coins: 150, gems: 0 },
    epic:      { coins: 0,  gems: 45 },
    legendary: { coins: 0,  gems: 90 }
  };

  const SK_PETS = [
    { id: 'cat',        name: 'Lucky Cat',   nameAr: 'القط المحظوظ', price: 0,   dmg: 5, speed: 3.1 },
    { id: 'slime_pet',  name: 'Aqua Slime',  nameAr: 'سلايم الماء',  price: 250, dmg: 7, speed: 2.9 },
    { id: 'dragon_pet', name: 'Fire Whelp',  nameAr: 'تنين صغير',    price: 600, dmg: 12, speed: 3.4 }
  ];

  const WEAPON_MAP = {};
  SK_WEAPONS.forEach(function (w) { WEAPON_MAP[w.id] = w; });
  const HERO_MAP = {};
  SK_HEROES.forEach(function (h) { HERO_MAP[h.id] = h; });

  const SKILL_TREE_NODES = [
    { id: 'dmg',  icon: '⚔', maxLv: 3, cost: function (lv) { return 80 + lv * 90; },  nameAr: 'قوة المهارة (+30% لكل مستوى)',  nameEn: 'Skill Power (+30%/lv)' },
    { id: 'cd',   icon: '⚡', maxLv: 3, cost: function (lv) { return 70 + lv * 80; },  nameAr: 'تبريد أسرع (-10% لكل مستوى)',   nameEn: 'Faster Cooldown (-10%/lv)' },
    { id: 'stat', icon: '❤', maxLv: 3, cost: function (lv) { return 60 + lv * 70; },  nameAr: 'صحة البطل (+1 لكل مستوى)',      nameEn: 'Hero HP (+1/lv)' }
  ];
  const SECOND_SKILLS = [
    { id: 'lifeguard', icon: '✚', nameAr: 'المراقب — شفاء 1 كل دقيقة',   nameEn: 'Lifeguard — heal 1/min', cost: 250 },
    { id: 'thorns',    icon: '🌵', nameAr: 'الأشواك — من يلمسك يتلقى ضرر', nameEn: 'Thorns — touchers take damage', cost: 220 },
    { id: 'scavenge',  icon: '◈', nameAr: 'الكَشّ — +10% عملات',          nameEn: 'Scavenge — +10% coins', cost: 200 }
  ];

  const SKData = {
    RARITIES,
    HEROES: SK_HEROES,
    HERO_MAP,
    WEAPONS: SK_WEAPONS,
    WEAPON_MAP,
    ENEMIES: SK_ENEMIES,
    BOSSES: SK_BOSSES,
    BIOMES: SK_BIOMES,
    BUFFS: SK_BUFFS.concat(SK_BUFFS_MORE),
    CURSED_BUFFS: SK_BUFFS,
    SKINS: SK_SKINS,
    WEAPON_SKINS: WEAPON_SKINS,
    PET_SKINS: PET_SKINS,
    TRAILS: TRAILS,
    ACCESSORIES: ACCESSORIES,
    FRAMES: FRAMES,
    SKILL_TREE_NODES: SKILL_TREE_NODES,
    SECOND_SKILLS: SECOND_SKILLS,
    WEAPON_PRICES: WEAPON_PRICES,
    PETS: SK_PETS,
    getHero: function (id) { return HERO_MAP[id] || HERO_MAP.knight; },
    getWeapon: function (id) { return WEAPON_MAP[id] || WEAPON_MAP.pistol; },
    getBiome: function (idx) { return SK_BIOMES[Math.max(0, Math.min(SK_BIOMES.length - 1, idx || 0))]; }
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = SKData;
  } else {
    root.DL = root.DL || {};
    root.DL.SKData = SKData;
  }
})(typeof window !== 'undefined' ? window : globalThis);
