// ข้อมูลอาวุธครบทั้ง 4 สาย × 4 สกิล (กระบองพับคู่ / เครื่องยิงหมุดแม่เหล็ก / โล่ล้อเหล็ก / ส้อมเสียงยาว)
// แยกข้อมูลตัวเลขและรูปทรงการโจมตีออกจากภาพ 3D เพื่อให้ Hitbox กับ VFX ตรงกัน 100%

import type { AttackSpec, SkillModId, WeaponKind } from '../types';

export const PLAYER_BASE_MAX_HP = 120;
export const PLAYER_BASE_MAX_STAMINA = 100;
export const PLAYER_STAMINA_REGEN_PER_SEC = 12;
export const PLAYER_STAMINA_REGEN_DELAY = 1.0;

export const DASH_STAMINA_COST = 20;
export const DASH_DISTANCE_M = 3.0;
export const DASH_DURATION_SEC = 0.25;
export const DASH_IFRAME_SEC = 0.15;

export const COMBO_RESET_WINDOW_SEC = 1.2;
export const LOCAL_HEAVY_HITSTOP_SEC = 0.05;

export const SOUND_TRACE_BASE_DURATION = 3.0;
export const SOUND_TRACE_LONG_MOD_BONUS = 1.0;
export const SOUND_TRACE_ARM_WARNING_SEC = 0.4;
export const SOUND_TRACE_REPLAY_RATIO = 0.6;

export interface WeaponKit {
  kind: WeaponKind;
  nameTh: string;
  roleTh: string;
  autoApproachRange: number;
  combo: readonly [AttackSpec, AttackSpec, AttackSpec];
  skills: readonly [AttackSpec, AttackSpec, AttackSpec, AttackSpec];
}

// ===== 1. กระบองพับคู่ — สายประชิดและจัดตำแหน่ง =====
export const BATON_COMBO_SPECS: readonly [AttackSpec, AttackSpec, AttackSpec] = [
  {
    id: 'baton_hit_1',
    nameTh: 'ปัดซ้าย',
    weaponKind: 'baton',
    shape: 'fan',
    damage: 12,
    staminaCost: 0,
    cooldown: 0,
    reach: 1.6,
    arcDeg: 95,
    width: 0,
    pushBack: 0.15,
    windup: 0.11,
    active: 0.08,
    recovery: 0.16,
    heavy: false,
    createsTrace: false,
    interrupts: false,
    lungeDist: 0.28,
    animKey: 'baton_l'
  },
  {
    id: 'baton_hit_2',
    nameTh: 'ตีกลับขวา',
    weaponKind: 'baton',
    shape: 'fan',
    damage: 14,
    staminaCost: 0,
    cooldown: 0,
    reach: 1.75,
    arcDeg: 105,
    width: 0,
    pushBack: 0.2,
    windup: 0.11,
    active: 0.08,
    recovery: 0.18,
    heavy: false,
    createsTrace: false,
    interrupts: false,
    lungeDist: 0.32,
    animKey: 'baton_r'
  },
  {
    id: 'baton_hit_3',
    nameTh: 'หมุนสะโพกฟาดคู่',
    weaponKind: 'baton',
    shape: 'fan',
    damage: 24,
    staminaCost: 0,
    cooldown: 0,
    reach: 2.2,
    arcDeg: 120,
    width: 0,
    pushBack: 0.55,
    windup: 0.22,
    active: 0.1,
    recovery: 0.28,
    heavy: true,
    createsTrace: true,
    interrupts: false,
    lungeDist: 0.48,
    animKey: 'baton_heavy'
  }
];

export const SKILL_1_INTERRUPT: AttackSpec = {
  id: 'skill_interrupt',
  nameTh: 'ตัดจังหวะ',
  descTh: 'ก้าวเข้าศอก 2.5m ขัดท่าศัตรูทั่วไป',
  weaponKind: 'baton',
  shape: 'fan',
  damage: 18,
  staminaCost: 15,
  cooldown: 5.0,
  reach: 2.5,
  arcDeg: 80,
  width: 0,
  pushBack: 0.45,
  windup: 0.14,
  active: 0.1,
  recovery: 0.22,
  heavy: false,
  createsTrace: false,
  interrupts: true,
  lungeDist: 1.65,
  animKey: 'skill_elbow'
};

export const SKILL_2_ALLEY_SWEEP: AttackSpec = {
  id: 'skill_sweep',
  nameTh: 'กวาดปากซอย',
  descTh: 'ฟาดพัด 150° ระยะ 3m ผลัก 0.8m + สร้างรอยเสียง',
  weaponKind: 'baton',
  shape: 'fan',
  damage: 35,
  staminaCost: 25,
  cooldown: 7.0,
  reach: 3.0,
  arcDeg: 150,
  width: 0,
  pushBack: 0.8,
  windup: 0.28,
  active: 0.12,
  recovery: 0.35,
  heavy: true,
  createsTrace: true,
  interrupts: false,
  lungeDist: 0.25,
  animKey: 'skill_sweep'
};

export const BATON_SKILL_3_PARRY: AttackSpec = {
  id: 'baton_parry',
  nameTh: 'รับแล้วคืน',
  descTh: 'ยกแขนไขว้ 0.6 วิ ถ้ารับทันสวนกลับทันทีและคืนกำลัง +30',
  weaponKind: 'baton',
  shape: 'circle',
  damage: 0,
  staminaCost: 15,
  cooldown: 8.0,
  reach: 2.6,
  arcDeg: 360,
  width: 0,
  pushBack: 0,
  windup: 0.05,
  active: 0.05,
  recovery: 0.55,
  heavy: false,
  createsTrace: false,
  interrupts: false,
  lungeDist: 0,
  animKey: 'skill_parry',
  parryDuration: 0.6
};

export const BATON_SKILL_4_CLOSE_CIRCLE: AttackSpec = {
  id: 'baton_close_circle',
  nameTh: 'ปิดวง',
  descTh: 'กวาดรอบตัวสองครั้ง ครั้งสุดท้ายดึงศัตรูเข้าศูนย์กลาง + สร้างรอยเสียง',
  weaponKind: 'baton',
  shape: 'circle',
  damage: 22,
  staminaCost: 30,
  cooldown: 10.0,
  reach: 3.2,
  arcDeg: 360,
  width: 0,
  pushBack: 0,
  windup: 0.2,
  active: 0.3,
  recovery: 0.3,
  heavy: true,
  createsTrace: true,
  interrupts: false,
  lungeDist: 0.2,
  animKey: 'skill_spin',
  doubleHit: true,
  pullInward: 1.5
};

// ===== 2. เครื่องยิงหมุดแม่เหล็ก — สายระยะไกล 12 เมตรและวางแนว =====
const RAIL_COMBO: readonly [AttackSpec, AttackSpec, AttackSpec] = [
  {
    id: 'rail_hit_1',
    nameTh: 'ยิงหมุดนัด 1',
    weaponKind: 'railgun',
    shape: 'rect',
    damage: 11,
    staminaCost: 0,
    cooldown: 0,
    reach: 12.0,
    arcDeg: 0,
    width: 0.85,
    pushBack: 0.1,
    windup: 0.13,
    active: 0.07,
    recovery: 0.2,
    heavy: false,
    createsTrace: false,
    interrupts: false,
    lungeDist: 0,
    animKey: 'rail_shot',
    maxTargets: 1,
    stopsAtWall: true
  },
  {
    id: 'rail_hit_2',
    nameTh: 'ยิงหมุดนัด 2',
    weaponKind: 'railgun',
    shape: 'rect',
    damage: 13,
    staminaCost: 0,
    cooldown: 0,
    reach: 12.0,
    arcDeg: 0,
    width: 0.85,
    pushBack: 0.12,
    windup: 0.13,
    active: 0.07,
    recovery: 0.2,
    heavy: false,
    createsTrace: false,
    interrupts: false,
    lungeDist: 0,
    animKey: 'rail_shot',
    maxTargets: 1,
    stopsAtWall: true
  },
  {
    id: 'rail_hit_3',
    nameTh: 'หมุดทะลุแนว',
    weaponKind: 'railgun',
    shape: 'rect',
    damage: 22,
    staminaCost: 0,
    cooldown: 0,
    reach: 10.0,
    arcDeg: 0,
    width: 1.0,
    pushBack: 0.35,
    windup: 0.22,
    active: 0.09,
    recovery: 0.28,
    heavy: true,
    createsTrace: true,
    interrupts: false,
    lungeDist: 0,
    animKey: 'rail_pierce',
    maxTargets: 5,
    stopsAtWall: true
  }
];

const RAIL_SKILLS: readonly [AttackSpec, AttackSpec, AttackSpec, AttackSpec] = [
  {
    id: 'rail_slow',
    nameTh: 'หมุดหน่วง',
    descTh: 'ยิงไกล 12m ลดความเร็วเป้า 35% นาน 2 วิ',
    weaponKind: 'railgun',
    shape: 'rect',
    damage: 16,
    staminaCost: 15,
    cooldown: 5.0,
    reach: 12.0,
    arcDeg: 0,
    width: 0.95,
    pushBack: 0.15,
    windup: 0.14,
    active: 0.08,
    recovery: 0.2,
    heavy: false,
    createsTrace: false,
    interrupts: false,
    lungeDist: 0,
    animKey: 'rail_shot',
    maxTargets: 2,
    stopsAtWall: true,
    slowRatio: 0.35,
    slowDuration: 2.0
  },
  {
    id: 'rail_pierce',
    nameTh: 'เจาะแนว',
    descTh: 'ชาร์จ 0.65 วิ ยิงทะลุ 5 ตัว (10m×1.1m) + สร้างรอยเส้นตรง',
    weaponKind: 'railgun',
    shape: 'rect',
    damage: 38,
    staminaCost: 25,
    cooldown: 7.0,
    reach: 10.0,
    arcDeg: 0,
    width: 1.1,
    pushBack: 0.5,
    windup: 0.65,
    active: 0.12,
    recovery: 0.3,
    heavy: true,
    createsTrace: true,
    interrupts: true,
    lungeDist: 0,
    animKey: 'rail_pierce',
    maxTargets: 5,
    stopsAtWall: true
  },
  {
    id: 'rail_tripwire',
    nameTh: 'สายสะดุด',
    descTh: 'ปักหมุด 2 จุดขวางทางสร้างแนวชะลอศัตรู 6 วิ',
    weaponKind: 'railgun',
    shape: 'circle',
    damage: 0,
    staminaCost: 20,
    cooldown: 9.0,
    reach: 5.5,
    arcDeg: 360,
    width: 0,
    pushBack: 0,
    windup: 0.18,
    active: 0.08,
    recovery: 0.2,
    heavy: false,
    createsTrace: false,
    interrupts: false,
    lungeDist: 0,
    animKey: 'rail_shot',
    spawnsTripwire: true
  },
  {
    id: 'rail_recall',
    nameTh: 'ถอนหมุด',
    descTh: 'ดึงหมุดสายสะดุดกลับมาทำความเสียหาย 28 ตามแนวเส้นกลับ',
    weaponKind: 'railgun',
    shape: 'rect',
    damage: 28,
    staminaCost: 25,
    cooldown: 10.0,
    reach: 12.0,
    arcDeg: 0,
    width: 1.8,
    pushBack: 0.35,
    windup: 0.18,
    active: 0.14,
    recovery: 0.26,
    heavy: true,
    createsTrace: false,
    interrupts: false,
    lungeDist: 0,
    animKey: 'rail_pierce',
    recallsSpikes: true
  }
];

// ===== 3. โล่ล้อเหล็ก — สายแนวหน้าและคุ้มกัน =====
const SHIELD_COMBO: readonly [AttackSpec, AttackSpec, AttackSpec] = [
  {
    id: 'shield_hit_1',
    nameTh: 'ขอบโล่กระแทก 1',
    weaponKind: 'shield',
    shape: 'fan',
    damage: 13,
    staminaCost: 0,
    cooldown: 0,
    reach: 1.7,
    arcDeg: 100,
    width: 0,
    pushBack: 0.35,
    windup: 0.14,
    active: 0.09,
    recovery: 0.18,
    heavy: false,
    createsTrace: false,
    interrupts: false,
    lungeDist: 0.25,
    animKey: 'shield_bash'
  },
  {
    id: 'shield_hit_2',
    nameTh: 'ขอบโล่กระแทก 2',
    weaponKind: 'shield',
    shape: 'fan',
    damage: 15,
    staminaCost: 0,
    cooldown: 0,
    reach: 1.85,
    arcDeg: 110,
    width: 0,
    pushBack: 0.45,
    windup: 0.14,
    active: 0.09,
    recovery: 0.2,
    heavy: false,
    createsTrace: false,
    interrupts: false,
    lungeDist: 0.3,
    animKey: 'shield_bash'
  },
  {
    id: 'shield_hit_3',
    nameTh: 'กระแทกพื้นล้อเหล็ก',
    weaponKind: 'shield',
    shape: 'circle',
    damage: 26,
    staminaCost: 0,
    cooldown: 0,
    reach: 2.5,
    arcDeg: 360,
    width: 0,
    pushBack: 0.7,
    windup: 0.26,
    active: 0.12,
    recovery: 0.32,
    heavy: true,
    createsTrace: true,
    interrupts: false,
    lungeDist: 0.35,
    animKey: 'shield_slam'
  }
];

const SHIELD_SKILLS: readonly [AttackSpec, AttackSpec, AttackSpec, AttackSpec] = [
  {
    id: 'shield_shove',
    nameTh: 'เบียดทาง',
    descTh: 'พุ่งเบียด 2.6m ดันฝูงศัตรูออกจากเพื่อน + ขัดท่า',
    weaponKind: 'shield',
    shape: 'fan',
    damage: 20,
    staminaCost: 15,
    cooldown: 6.0,
    reach: 2.6,
    arcDeg: 115,
    width: 0,
    pushBack: 2.2,
    windup: 0.15,
    active: 0.12,
    recovery: 0.24,
    heavy: false,
    createsTrace: false,
    interrupts: true,
    lungeDist: 1.8,
    animKey: 'shield_bash'
  },
  {
    id: 'shield_guard',
    nameTh: 'ตั้งแนว',
    descTh: 'ยกโล่ตั้งแนว 2.2 วิ ลดดาเมจหน้า 75% และสะท้อน 12',
    weaponKind: 'shield',
    shape: 'circle',
    damage: 0,
    staminaCost: 20,
    cooldown: 7.0,
    reach: 2.2,
    arcDeg: 360,
    width: 0,
    pushBack: 0,
    windup: 0.08,
    active: 0.08,
    recovery: 0.2,
    heavy: false,
    createsTrace: false,
    interrupts: false,
    lungeDist: 0,
    animKey: 'shield_guard',
    guardDuration: 2.2,
    guardBlockRatio: 0.75,
    guardReflect: 12
  },
  {
    id: 'shield_taunt',
    nameTh: 'เรียกสายตา',
    descTh: 'เคาะโล่ดึงความสนใจศัตรูในรัศมี 6.5m นาน 4.5 วิ + เกราะ +25',
    weaponKind: 'shield',
    shape: 'circle',
    damage: 10,
    staminaCost: 15,
    cooldown: 8.0,
    reach: 6.5,
    arcDeg: 360,
    width: 0,
    pushBack: 0,
    windup: 0.16,
    active: 0.1,
    recovery: 0.22,
    heavy: false,
    createsTrace: false,
    interrupts: false,
    lungeDist: 0,
    animKey: 'shield_slam',
    tauntRadius: 6.5,
    tauntDuration: 4.5,
    selfShield: 25
  },
  {
    id: 'shield_bastion',
    nameTh: 'ป้อมเคลื่อนที่',
    descTh: 'กางแนวป้องกัน 4 วิ ลดดาเมจให้ตัวเองและเพื่อนที่เดินตาม -50%',
    weaponKind: 'shield',
    shape: 'circle',
    damage: 16,
    staminaCost: 30,
    cooldown: 12.0,
    reach: 3.0,
    arcDeg: 360,
    width: 0,
    pushBack: 0.9,
    windup: 0.22,
    active: 0.12,
    recovery: 0.28,
    heavy: true,
    createsTrace: true,
    interrupts: false,
    lungeDist: 0.2,
    animKey: 'shield_guard',
    bastionDuration: 4.0,
    partyShieldAmount: 24,
    partyShieldDuration: 4.0
  }
];

// ===== 4. ส้อมเสียงยาว — สายสนับสนุนและควบคุม =====
const FORK_COMBO: readonly [AttackSpec, AttackSpec, AttackSpec] = [
  {
    id: 'fork_hit_1',
    nameTh: 'เคาะคลื่น 1',
    weaponKind: 'tuning_fork',
    shape: 'rect',
    damage: 11,
    staminaCost: 0,
    cooldown: 0,
    reach: 8.5,
    arcDeg: 0,
    width: 1.0,
    pushBack: 0.1,
    windup: 0.14,
    active: 0.08,
    recovery: 0.18,
    heavy: false,
    createsTrace: false,
    interrupts: false,
    lungeDist: 0,
    animKey: 'fork_pulse',
    maxTargets: 2,
    stopsAtWall: true
  },
  {
    id: 'fork_hit_2',
    nameTh: 'เคาะคลื่น 2',
    weaponKind: 'tuning_fork',
    shape: 'rect',
    damage: 12,
    staminaCost: 0,
    cooldown: 0,
    reach: 8.5,
    arcDeg: 0,
    width: 1.0,
    pushBack: 0.12,
    windup: 0.14,
    active: 0.08,
    recovery: 0.18,
    heavy: false,
    createsTrace: false,
    interrupts: false,
    lungeDist: 0,
    animKey: 'fork_pulse',
    maxTargets: 2,
    stopsAtWall: true
  },
  {
    id: 'fork_hit_3',
    nameTh: 'วงคลื่นใต้เป้าหมาย',
    weaponKind: 'tuning_fork',
    shape: 'circle',
    damage: 22,
    staminaCost: 0,
    cooldown: 0,
    reach: 2.0, // วงรัศมี 2 เมตร ใต้เป้าหมายระยะไม่เกิน 9 เมตร!
    arcDeg: 360,
    width: 9.0, // เก็บระยะยิงสูงสุดไว้ใน width
    pushBack: 0.25,
    windup: 0.24,
    active: 0.12,
    recovery: 0.28,
    heavy: true,
    createsTrace: true,
    interrupts: false,
    lungeDist: 0,
    animKey: 'fork_cast',
    targetCentered: true
  }
];

const FORK_SKILLS: readonly [AttackSpec, AttackSpec, AttackSpec, AttackSpec] = [
  {
    id: 'fork_heal',
    nameTh: 'ปรับคลื่น',
    descTh: 'ฟื้นพลังชีวิตตัวเองและเพื่อนรอบตัว 6m (+34 HP)',
    weaponKind: 'tuning_fork',
    shape: 'circle',
    damage: 0,
    staminaCost: 20,
    cooldown: 6.0,
    reach: 6.0,
    arcDeg: 360,
    width: 0,
    pushBack: 0,
    windup: 0.18,
    active: 0.1,
    recovery: 0.22,
    heavy: false,
    createsTrace: false,
    interrupts: false,
    lungeDist: 0,
    animKey: 'fork_cast',
    healPartyAmount: 34
  },
  {
    id: 'fork_cleanse',
    nameTh: 'ตัดสัญญาณ',
    descTh: 'ล้างสถานะเพื่อน + ขัดท่าศัตรูในรัศมี 5.5m',
    weaponKind: 'tuning_fork',
    shape: 'circle',
    damage: 16,
    staminaCost: 15,
    cooldown: 7.0,
    reach: 5.5,
    arcDeg: 360,
    width: 0,
    pushBack: 0.3,
    windup: 0.16,
    active: 0.1,
    recovery: 0.24,
    heavy: false,
    createsTrace: false,
    interrupts: true,
    lungeDist: 0,
    animKey: 'fork_pulse',
    cleanseRadius: 5.5
  },
  {
    id: 'fork_weaken',
    nameTh: 'เสียงต่ำ',
    descTh: 'ส่งคลื่นต่ำรัศมี 4.5m ลดพลังโจมตีศัตรู -35% นาน 4 วิ',
    weaponKind: 'tuning_fork',
    shape: 'circle',
    damage: 18,
    staminaCost: 20,
    cooldown: 8.0,
    reach: 4.5,
    arcDeg: 360,
    width: 0,
    pushBack: 0,
    windup: 0.2,
    active: 0.12,
    recovery: 0.24,
    heavy: false,
    createsTrace: false,
    interrupts: false,
    lungeDist: 0,
    animKey: 'fork_cast',
    weakenRatio: 0.35,
    weakenDuration: 4.0
  },
  {
    id: 'fork_resonance',
    nameTh: 'ประสาน',
    descTh: 'มอบโล่คลื่น +35 ให้เพื่อนทุกคนในวง 5.5m นาน 5 วิ + รอยเสียง',
    weaponKind: 'tuning_fork',
    shape: 'circle',
    damage: 24,
    staminaCost: 28,
    cooldown: 11.0,
    reach: 5.5,
    arcDeg: 360,
    width: 0,
    pushBack: 0.4,
    windup: 0.24,
    active: 0.12,
    recovery: 0.28,
    heavy: true,
    createsTrace: true,
    interrupts: false,
    lungeDist: 0,
    animKey: 'fork_cast',
    partyShieldAmount: 35,
    partyShieldDuration: 5.0
  }
];

export function getAlleySweepSpec(mod: SkillModId): AttackSpec {
  if (mod === 'wide_arc') {
    return {
      ...SKILL_2_ALLEY_SWEEP,
      arcDeg: SKILL_2_ALLEY_SWEEP.arcDeg + 30
    };
  }
  return SKILL_2_ALLEY_SWEEP;
}

export function getTraceDuration(mod: SkillModId): number {
  return mod === 'long_trace'
    ? SOUND_TRACE_BASE_DURATION + SOUND_TRACE_LONG_MOD_BONUS
    : SOUND_TRACE_BASE_DURATION;
}

export function getWeaponKit(kind: WeaponKind, sweepMod: SkillModId = 'none'): WeaponKit {
  switch (kind) {
    case 'railgun':
      return {
        kind: 'railgun',
        nameTh: 'เครื่องยิงหมุดแม่เหล็ก',
        roleTh: 'ระยะไกล 12m · เจาะแนว · วางสายสะดุด',
        autoApproachRange: 10.5,
        combo: RAIL_COMBO,
        skills: RAIL_SKILLS
      };
    case 'shield':
      return {
        kind: 'shield',
        nameTh: 'โล่ล้อเหล็ก',
        roleTh: 'แนวหน้า · เบียดฝูง · เรียกสายตา · ป้อมคุ้มกัน',
        autoApproachRange: 1.6,
        combo: SHIELD_COMBO,
        skills: SHIELD_SKILLS
      };
    case 'tuning_fork':
      return {
        kind: 'tuning_fork',
        nameTh: 'ส้อมเสียงยาว',
        roleTh: 'สนับสนุน · ฟื้นพลังปาร์ตี้ · ล้างสถานะ · โล่คลื่น',
        autoApproachRange: 7.5,
        combo: FORK_COMBO,
        skills: FORK_SKILLS
      };
    case 'baton':
    default:
      return {
        kind: 'baton',
        nameTh: 'กระบองพับคู่',
        roleTh: 'ประชิด · คอมโบไว · สวนกลับ · ปิดวง',
        autoApproachRange: 1.5,
        combo: BATON_COMBO_SPECS,
        skills: [
          SKILL_1_INTERRUPT,
          getAlleySweepSpec(sweepMod),
          BATON_SKILL_3_PARRY,
          BATON_SKILL_4_CLOSE_CIRCLE
        ]
      };
  }
}
