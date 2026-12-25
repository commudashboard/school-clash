// ข้อมูลอาวุธและช่วงเวลาออกท่า (Windup / Active / Recovery) แยกขาดจากการวาดภาพ
// ใช้รูปทรงและระยะชุดเดียวกันทั้งการตรวจโดนและวาดเอฟเฟกต์/รอยเสียง

import type { AttackSpec, SkillModId } from '../types';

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

// กระบองพับคู่ — สายประชิดและจัดตำแหน่ง (ระยะที่ 1)
export const BATON_COMBO_SPECS: readonly [AttackSpec, AttackSpec, AttackSpec] = [
  {
    id: 'baton_hit_1',
    nameTh: 'ปัดซ้าย',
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

// สกิล 1: ตัดจังหวะ — ก้าวเข้าศอก 2.5 เมตร ขัดท่าศัตรูทั่วไป คูลดาวน์ 5 วินาที ใช้กำลัง 15
export const SKILL_1_INTERRUPT: AttackSpec = {
  id: 'skill_interrupt',
  nameTh: 'ตัดจังหวะ',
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

// สกิล 2: กวาดปากซอย — ตั้งเท้าแล้วฟาดเป็นพัด 150 องศา ระยะ 3 เมตร ผลัก 0.8 เมตร สร้างรอยเสียง คูลดาวน์ 7 วิ ใช้กำลัง 25
export const SKILL_2_ALLEY_SWEEP: AttackSpec = {
  id: 'skill_sweep',
  nameTh: 'กวาดปากซอย',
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

export function getAlleySweepSpec(mod: SkillModId): AttackSpec {
  if (mod === 'wide_arc') {
    return {
      ...SKILL_2_ALLEY_SWEEP,
      arcDeg: SKILL_2_ALLEY_SWEEP.arcDeg + 30 // 180 องศา
    };
  }
  return SKILL_2_ALLEY_SWEEP;
}

export function getTraceDuration(mod: SkillModId): number {
  return mod === 'long_trace'
    ? SOUND_TRACE_BASE_DURATION + SOUND_TRACE_LONG_MOD_BONUS
    : SOUND_TRACE_BASE_DURATION;
}
