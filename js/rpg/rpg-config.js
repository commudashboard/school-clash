// ค่าตั้งต้นและสูตรเกม ศึกโรงเรียน 3D Action RPG (สไตล์ RAN Online)
// ชั้นตรรกะล้วน: ห้ามอ้างอิง THREE / Phaser และห้ามใช้ Math.random()
(function (root) {
  'use strict';

  const MAX_LEVEL = 30;
  const MAX_UPGRADE = 9;
  const PLAYER_RADIUS = 0.52;
  const DODGE_DURATION = 0.28;
  const DODGE_IFRAME = 0.25;
  const DODGE_COOLDOWN = 1.05;
  const DODGE_SP_COST = 18;
  const DODGE_SPEED_MULT = 2.15;
  const HIT_STOP_SEC = 0.04;
  const DOOR_LOCK_SEC = 0.45;
  const DOOR_FADE_OUT_SEC = 0.18;
  const DOOR_FADE_IN_SEC = 0.22;

  // สูตร EXP ที่ต้องใช้ขึ้นเลเวลถัดไป (เลเวล 1→2 = 100 เพื่อให้ผู้เล่นรู้สึกเติบโตเร็วในฉากแรก)
  function expToNextLevel(level) {
    const lv = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level || 1)));
    return Math.round(100 * Math.pow(lv, 1.38));
  }

  // ตาราง 3 สายอาวุธ (ใช้เลเวลตัวละครร่วมกัน สลับอาวุธแล้วสกิลเปลี่ยนทันที)
  const WEAPONS = Object.freeze({
    fist: Object.freeze({
      id: 'fist',
      name: 'หมัดนักเรียน',
      shortName: 'หมัด',
      emoji: '🥊',
      role: 'ประชิดไว คอมโบ 4 ฮิต',
      baseAtk: 24,
      atkPerUpgrade: 5,
      range: 2.25,
      arcDeg: 115,
      cooldown: 0.34,
      knockback: 1.4,
      armorPen: 0.08,
      critBonus: 0.06,
      comboMults: Object.freeze([1.0, 1.06, 1.16, 1.48]),
      sfx: 'punch',
      color: '#f59e0b',
      skillQ: Object.freeze({
        id: 'fist_q',
        key: 'Q',
        name: 'พุ่งต่อยทะลวง',
        desc: 'พุ่งประชิด + สตัน 0.9 วิ',
        mpCost: 14,
        cooldown: 4.0,
        mult: 1.85,
        dashDist: 3.4,
        range: 2.55,
        arcDeg: 125,
        stunSec: 0.9,
        knockback: 2.2,
        vfx: 'fist_dash',
        sfx: 'skill'
      }),
      skillW: Object.freeze({
        id: 'fist_w',
        key: 'E',
        name: 'รัวหมัดพายุไฟ',
        desc: 'รัวหมัดไฟ 150° ดาเมจเดี่ยวรุนแรง',
        mpCost: 24,
        cooldown: 7.0,
        mult: 2.85,
        range: 2.65,
        arcDeg: 150,
        knockback: 2.7,
        vfx: 'fist_flurry',
        sfx: 'baseballBat'
      })
    }),
    sword: Object.freeze({
      id: 'sword',
      name: 'ดาบเหล็กโรงเรียน',
      shortName: 'ดาบ',
      emoji: '⚔️',
      role: 'ฟันกวาดกว้าง 145° โดนหลายตัว',
      baseAtk: 30,
      atkPerUpgrade: 6,
      range: 2.95,
      arcDeg: 145,
      cooldown: 0.45,
      knockback: 2.0,
      armorPen: 0.12,
      critBonus: 0.02,
      comboMults: Object.freeze([1.0, 1.15, 1.45]),
      sfx: 'wood',
      color: '#38bdf8',
      skillQ: Object.freeze({
        id: 'sword_q',
        key: 'Q',
        name: 'ดาบคลื่นฟ้า',
        desc: 'ฟันคลื่นสีฟ้ากว้าง + ผลักถอย',
        mpCost: 16,
        cooldown: 4.5,
        mult: 1.95,
        range: 4.5,
        arcDeg: 145,
        knockback: 3.2,
        vfx: 'sword_wave',
        sfx: 'skill'
      }),
      skillW: Object.freeze({
        id: 'sword_w',
        key: 'E',
        name: 'พายุใบมีดเพลิง',
        desc: 'ฟันไฟ 360° รอบตัวเคลียร์ฝูง',
        mpCost: 26,
        cooldown: 7.5,
        mult: 2.55,
        radius: 3.7,
        knockback: 3.6,
        vfx: 'sword_spin',
        sfx: 'baseHit'
      })
    }),
    spear: Object.freeze({
      id: 'spear',
      name: 'หอกสายฟ้าโรงเรียน',
      shortName: 'หอก',
      emoji: '🔱',
      role: 'แทงไกล 3.6 ช่อง เจาะเกราะ',
      baseAtk: 28,
      atkPerUpgrade: 6,
      range: 3.6,
      lineWidth: 1.55,
      arcDeg: 80,
      cooldown: 0.44,
      knockback: 2.3,
      armorPen: 0.25,
      critBonus: 0.03,
      comboMults: Object.freeze([1.0, 1.14, 1.42]),
      sfx: 'baton',
      color: '#a855f7',
      skillQ: Object.freeze({
        id: 'spear_q',
        key: 'Q',
        name: 'แทงสายฟ้าเส้นตรง',
        desc: 'พุ่งแทงทะลุแนวตรงไกล + เจาะเกราะ',
        mpCost: 16,
        cooldown: 4.5,
        mult: 2.15,
        range: 5.5,
        lineWidth: 1.75,
        armorPen: 0.5,
        knockback: 2.8,
        vfx: 'spear_pierce',
        sfx: 'skill'
      }),
      skillW: Object.freeze({
        id: 'spear_w',
        key: 'E',
        name: 'กวาดวงแหวนกันชน',
        desc: 'กวาด 360° ดันศัตรูออกนอกระยะ',
        mpCost: 22,
        cooldown: 6.5,
        mult: 1.9,
        radius: 3.85,
        knockback: 4.6,
        vfx: 'spear_ring',
        sfx: 'broom'
      })
    })
  });

  const WEAPON_ORDER = Object.freeze(['fist', 'sword', 'spear']);

  // ตารางชุดนักเรียน/เสื้อเกราะ 3 ระดับ
  const ARMORS = Object.freeze({
    uniform_std: Object.freeze({
      id: 'uniform_std',
      name: 'ชุดนักเรียนมาตรฐาน',
      hpBonus: 0,
      defBonus: 0,
      costGold: 0,
      shirtColor: '#f8fafc',
      accentColor: '#1d4ed8'
    }),
    jacket_shop: Object.freeze({
      id: 'jacket_shop',
      name: 'เสื้อช็อปสายช่าง',
      hpBonus: 65,
      defBonus: 7,
      costGold: 120,
      shirtColor: '#334155',
      accentColor: '#f59e0b'
    }),
    kendo_elite: Object.freeze({
      id: 'kendo_elite',
      name: 'เกราะอกสภานักเรียน',
      hpBonus: 145,
      defBonus: 15,
      costGold: 320,
      shirtColor: '#1e1b4b',
      accentColor: '#ef4444'
    })
  });

  const ARMOR_ORDER = Object.freeze(['uniform_std', 'jacket_shop', 'kendo_elite']);

  // ตารางตีบวกเรืองแสง +0 ถึง +9 (ไม่แตก ไม่ลดขั้น มี Pity การันตี)
  const UPGRADE_TABLE = Object.freeze([
    Object.freeze({ from: 0, to: 1, chance: 1.00, stones: 1, gold: 25, pityMax: 1 }),
    Object.freeze({ from: 1, to: 2, chance: 1.00, stones: 1, gold: 40, pityMax: 1 }),
    Object.freeze({ from: 2, to: 3, chance: 1.00, stones: 1, gold: 60, pityMax: 1 }),
    Object.freeze({ from: 3, to: 4, chance: 0.75, stones: 2, gold: 90, pityMax: 3 }),
    Object.freeze({ from: 4, to: 5, chance: 0.62, stones: 2, gold: 130, pityMax: 3 }),
    Object.freeze({ from: 5, to: 6, chance: 0.50, stones: 3, gold: 180, pityMax: 4 }),
    Object.freeze({ from: 6, to: 7, chance: 0.35, stones: 4, gold: 250, pityMax: 4 }),
    Object.freeze({ from: 7, to: 8, chance: 0.27, stones: 5, gold: 340, pityMax: 5 }),
    Object.freeze({ from: 8, to: 9, chance: 0.20, stones: 6, gold: 460, pityMax: 5 })
  ]);

  // คืนข้อมูลสีออร่าอาวุธตามขั้นตีบวกแบบ RAN Online
  function getUpgradeAura(level) {
    const lv = Math.max(0, Math.min(MAX_UPGRADE, Math.floor(level || 0)));
    if (lv <= 0) return { tier: 'none', label: 'ปกติ', color: '#94a3b8', intensity: 0 };
    if (lv <= 3) return { tier: 'blue_white', label: 'ฟ้า-ขาว', color: '#7dd3fc', intensity: 0.45 + lv * 0.12 };
    if (lv <= 6) return { tier: 'gold', label: 'ทองสว่าง', color: '#facc15', intensity: 0.85 + (lv - 3) * 0.14 };
    if (lv <= 8) return { tier: 'flame_red', label: 'แดงเพลิง', color: '#ef4444', intensity: 1.35 + (lv - 6) * 0.18 };
    return { tier: 'lightning_purple', label: 'สายฟ้าม่วง-ทอง', color: '#c084fc', intensity: 1.9 };
  }

  // ยาฟื้นฟู (คีย์ลัด 1 / 2)
  const CONSUMABLES = Object.freeze({
    hp_potion: Object.freeze({
      id: 'hp_potion',
      name: 'น้ำแดงฟื้น HP',
      hpRestore: 110,
      mpRestore: 0,
      cooldown: 1.5,
      costGold: 20
    }),
    mp_potion: Object.freeze({
      id: 'mp_potion',
      name: 'น้ำฟ้าฟื้น MP',
      hpRestore: 0,
      mpRestore: 45,
      cooldown: 1.5,
      costGold: 20
    })
  });

  // ตารางมอนสเตอร์และหุ่นไม้ฝึก
  const ENEMIES = Object.freeze({
    wood_doll: Object.freeze({
      id: 'wood_doll',
      name: 'หุ่นไม้ฝึก (Wood Doll)',
      level: 1,
      maxHp: 320,
      atk: 0,
      def: 4,
      xp: 24,
      gold: 12,
      stoneChance: 0.45,
      potionChance: 0.20,
      radius: 0.62,
      moveSpeed: 0,
      aggroRadius: 0,
      leashRadius: 0,
      respawnSec: 3.5,
      isDummy: true,
      isElite: false
    }),
    junior_punk: Object.freeze({
      id: 'junior_punk',
      name: 'เด็กแสบห้อง 2/1',
      level: 2,
      maxHp: 190,
      atk: 18,
      def: 5,
      xp: 48,
      gold: 24,
      stoneChance: 0.50,
      potionChance: 0.30,
      radius: 0.55,
      moveSpeed: 3.25,
      aggroRadius: 6.0,
      leashRadius: 9.0,
      attackRange: 1.8,
      attackCooldown: 1.65,
      telegraphSec: 0.50,
      recoverySec: 0.55,
      respawnSec: 11.0,
      isDummy: false,
      isElite: false
    }),
    senior_bully: Object.freeze({
      id: 'senior_bully',
      name: 'รุ่นพี่เกเรเฝ้าห้อง 2/1',
      level: 4,
      maxHp: 460,
      atk: 30,
      def: 9,
      xp: 140,
      gold: 70,
      stoneChance: 0.90,
      potionChance: 0.65,
      radius: 0.72,
      moveSpeed: 3.45,
      aggroRadius: 7.5,
      leashRadius: 11.0,
      // ท่าที่ 1: พุ่งชนไหล่ (Shoulder Charge) — แถบแดง 3.8 ช่อง นาน 0.65 วิ → พุ่ง → ค้างเหนื่อย 0.90 วิ
      chargeTelegraphSec: 0.65,
      chargeLen: 3.8,
      chargeWidth: 1.55,
      chargeDurationSec: 0.28,
      chargeRecoverySec: 0.90,
      chargeDmgMult: 1.35,
      // ท่าที่ 2: เหวี่ยงเก้าอี้รอบตัว (Chair Spin) — วงแดงรัศมี 2.35 ช่อง นาน 0.75 วิ
      spinTelegraphSec: 0.75,
      spinTriggerDist: 2.5,
      spinRadius: 2.35,
      spinDurationSec: 0.24,
      spinRecoverySec: 0.65,
      spinDmgMult: 1.15,
      attackCooldown: 1.15,
      respawnSec: 15.0,
      isDummy: false,
      isElite: true
    })
  });

  // คำนวณค่าพลังรวมของตัวละครจากเลเวล, แต้มสเตตัส, อาวุธ, ขั้นตีบวก และชุดเกราะ
  function computeDerivedStats(player) {
    const level = Math.max(1, Math.floor(player.level || 1));
    const stats = player.stats || { str: 10, dex: 10, vit: 10, int: 8 };
    const weaponId = WEAPONS[player.weaponId] ? player.weaponId : 'sword';
    const weapon = WEAPONS[weaponId];
    const upgradeLv = Math.max(0, Math.min(MAX_UPGRADE, Math.floor((player.upgrades && player.upgrades[weaponId]) || 0)));
    const armor = ARMORS[player.armorId] || ARMORS.uniform_std;

    const highTierBonus = upgradeLv >= 7 ? (upgradeLv - 6) * 7 : 0;
    const weaponAtk = weapon.baseAtk + upgradeLv * weapon.atkPerUpgrade + highTierBonus;

    const maxHp = Math.round(180 + stats.vit * 16 + (level - 1) * 24 + armor.hpBonus);
    const maxMp = Math.round(70 + stats.int * 10 + (level - 1) * 8);
    const maxSp = Math.round(100 + stats.dex * 3);
    const atk = Math.round(weaponAtk + stats.str * 2.4 + stats.dex * 0.6);
    const skillPower = 1 + stats.int * 0.015;
    const def = Math.round(8 + stats.vit * 1.2 + armor.defBonus);
    const critChance = Math.min(0.48, 0.08 + stats.dex * 0.008 + (weapon.critBonus || 0) + upgradeLv * 0.01);
    const critMult = 1.65;
    const moveSpeed = 6.2 + Math.min(1.5, stats.dex * 0.02);

    return {
      maxHp: maxHp,
      maxMp: maxMp,
      maxSp: maxSp,
      atk: atk,
      skillPower: skillPower,
      def: def,
      critChance: critChance,
      critMult: critMult,
      moveSpeed: moveSpeed,
      upgradeLv: upgradeLv,
      aura: getUpgradeAura(upgradeLv)
    };
  }

  const api = Object.freeze({
    MAX_LEVEL: MAX_LEVEL,
    MAX_UPGRADE: MAX_UPGRADE,
    PLAYER_RADIUS: PLAYER_RADIUS,
    DODGE_DURATION: DODGE_DURATION,
    DODGE_IFRAME: DODGE_IFRAME,
    DODGE_COOLDOWN: DODGE_COOLDOWN,
    DODGE_SP_COST: DODGE_SP_COST,
    DODGE_SPEED_MULT: DODGE_SPEED_MULT,
    HIT_STOP_SEC: HIT_STOP_SEC,
    DOOR_LOCK_SEC: DOOR_LOCK_SEC,
    DOOR_FADE_OUT_SEC: DOOR_FADE_OUT_SEC,
    DOOR_FADE_IN_SEC: DOOR_FADE_IN_SEC,
    WEAPONS: WEAPONS,
    WEAPON_ORDER: WEAPON_ORDER,
    ARMORS: ARMORS,
    ARMOR_ORDER: ARMOR_ORDER,
    UPGRADE_TABLE: UPGRADE_TABLE,
    CONSUMABLES: CONSUMABLES,
    ENEMIES: ENEMIES,
    expToNextLevel: expToNextLevel,
    getUpgradeAura: getUpgradeAura,
    computeDerivedStats: computeDerivedStats
  });

  root.SchoolClashRpgConfig = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
