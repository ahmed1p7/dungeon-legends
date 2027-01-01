/* Dungeon Legends — Central Balance Config v3.3
 * كل الأرقام القابلة للضبط في مكان واحد — عدّل هنا فقط.
 * مرجع بواسطة sk-data.js (توازن الأسلحة) و sk-engine.js (سلوك المعركة).
 */
(function (root) {
  'use strict';

  const BALANCE = {
    /* ---- Rarity ---- */
    rarityDmgMul: { common: 1.0, rare: 1.15, epic: 1.3, legendary: 1.5 },
    rarityCritBonus: { common: 0, rare: 0.03, epic: 0.06, legendary: 0.10 },

    /* ---- Crit ---- */
    critMultiplier: 1.5,
    critCapTotal: 0.45,

    /* ---- Player ---- */
    playerInvulnFrames: 45,     /* 0.75s at 60fps */
    playerBaseHp: 7,
    buffDmgCap: 2.5,            /* total damage multiplier ceiling from buffs */
    autoAimStationaryPenalty: 60, /* frames — auto-aim range halves after this */

    /* ---- TTK targets (seconds at 60fps) ---- */
    ttkNormalEnemy: { min: 1.0, max: 2.0 },
    ttkEliteEnemy: { min: 4.0, max: 6.0 },
    ttkBossWorld1: { min: 45, max: 60 },
    ttkBossWorld8: { min: 90, max: 120 },
    ttkLegendaryVsBoss: { min: 25 },

    /* ---- Performance ---- */
    maxParticles: 240,          /* hard cap on live particles (60 FPS on mobile) */

    /* ---- Enemy HP scaling ---- */
    enemyHpPerStage: 0.25,      /* +25% HP per stage number */
    enemyHpPerWorld: 0.15,      /* +15% HP per world index */
    eliteHpMul: 2.2,
    miniBossHpMul: 4.2,

    /* ---- Enemy damage ---- */
    trapDamageNormal: 2,
    trapDamageHeavy: 3,
    enemyContactDmg: [1, 2, 2, 2, 3, 3, 3, 3], /* per world index */

    /* ---- Traps ---- */
    trapWarnFrames: 48,         /* 0.8s warning before damage */
    trapRestFrames: 120,        /* 2s rest after damage phase */
    trapDamagePhase: 36,        /* 0.6s damage window */

    /* ---- Buffs ---- */
    buffDmgStep: 0.15,          /* +15% per damage buff (not +20%) */
    duplicateBuffCoins: 30,

    /* ---- Shooter patterns ---- */
    shooterBurstCount: 3,
    shooterBurstGap: 8,         /* frames between burst shots */
    shooterPauseAfterBurst: 60, /* frames pause after burst */

    /* ---- Dasher telegraph ---- */
    dasherTelegraphFrames: 30,  /* 0.5s warning before dash */

    /* ---- Boss ---- */
    bossPhase2HpThreshold: 0.5,
    bossPhase2SpeedMul: 1.35,
    bossMinHp: 800
  };

  root.DL = root.DL || {};
  root.DL.VERSION = '3.7.3';
  root.DL.BALANCE = BALANCE;

  if (typeof module === 'object' && module.exports) {
    module.exports = { BALANCE, VERSION: root.DL.VERSION };
  }
})(typeof window !== 'undefined' ? window : globalThis);
