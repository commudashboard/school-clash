// ข้อมูลศัตรูครบ 5 โซน ช่วงเลเวล LV 1–100 (Normal · Elite · Rare · Boss)

import type { EnemyArchetype, EnemyTier, MaterialKind, ZoneId } from '../types';

export interface EnemyTemplate {
  archetype: EnemyArchetype;
  nameTh: string;
  level: number;
  tier: EnemyTier;
  maxHp: number;
  armor: number;
  radius: number;
  moveSpeed: number;
  aggroRange: number;
  leashRange: number;
  attackRange: number;
  damage: number;
  expReward: number;
  creditReward: number;
  evasion: number;
  accuracy: number;
  material: MaterialKind;
  frontalBlockRatio: number;
  respawnSec: number;
}

export const ENEMY_TEMPLATES: Record<EnemyArchetype, EnemyTemplate> = {
  dummy: {
    archetype: 'dummy',
    nameTh: 'หุ่นซ้อมวิทยุ',
    level: 1,
    tier: 'normal',
    maxHp: 9999,
    armor: 0,
    radius: 0.65,
    moveSpeed: 0,
    aggroRange: 0,
    leashRange: 0,
    attackRange: 0,
    damage: 0,
    expReward: 0,
    creditReward: 0,
    evasion: 0,
    accuracy: 5,
    material: 'wood',
    frontalBlockRatio: 0,
    respawnSec: 0
  },
  courier: {
    archetype: 'courier',
    nameTh: 'เงาคนส่งของ',
    level: 3,
    tier: 'normal',
    maxHp: 60,
    armor: 0,
    radius: 0.55,
    moveSpeed: 4.1,
    aggroRange: 8.5,
    leashRange: 14.5,
    attackRange: 4.8,
    damage: 14,
    expReward: 55,
    creditReward: 18,
    evasion: 0,
    accuracy: 6,
    material: 'flesh',
    frontalBlockRatio: 0,
    respawnSec: 18
  },
  welder: {
    archetype: 'welder',
    nameTh: 'เงาช่างเชื่อม',
    level: 6,
    tier: 'normal',
    maxHp: 95,
    armor: 2,
    radius: 0.68,
    moveSpeed: 2.5,
    aggroRange: 7.5,
    leashRange: 13.0,
    attackRange: 2.3,
    damage: 19,
    expReward: 85,
    creditReward: 28,
    evasion: 2,
    accuracy: 8,
    material: 'metal',
    frontalBlockRatio: 0.7,
    respawnSec: 22
  },
  announcer: {
    archetype: 'announcer',
    nameTh: 'เงาคนประกาศ',
    level: 8,
    tier: 'normal',
    maxHp: 55,
    armor: 0,
    radius: 0.55,
    moveSpeed: 2.9,
    aggroRange: 10.0,
    leashRange: 15.0,
    attackRange: 7.5,
    damage: 11,
    expReward: 75,
    creditReward: 25,
    evasion: 4,
    accuracy: 8,
    material: 'flesh',
    frontalBlockRatio: 0,
    respawnSec: 20
  },
  market_elite_bruiser: {
    archetype: 'market_elite_bruiser',
    nameTh: '⭐ เงาหัวโจกตลาดใต้ราง',
    level: 14,
    tier: 'elite',
    maxHp: 240,
    armor: 3,
    radius: 0.76,
    moveSpeed: 3.1,
    aggroRange: 8.5,
    leashRange: 14.0,
    attackRange: 2.8,
    damage: 23,
    expReward: 195,
    creditReward: 85,
    evasion: 8,
    accuracy: 10,
    material: 'metal',
    frontalBlockRatio: 0.35,
    respawnSec: 36
  },
  boss_stationmaster: {
    archetype: 'boss_stationmaster',
    nameTh: 'นายสถานีเที่ยวสุดท้าย',
    level: 20,
    tier: 'boss',
    maxHp: 650,
    armor: 3,
    radius: 0.95,
    moveSpeed: 3.1,
    aggroRange: 14.5,
    leashRange: 22.0,
    attackRange: 11.5,
    damage: 26,
    expReward: 260,
    creditReward: 320,
    evasion: 6,
    accuracy: 12,
    material: 'metal',
    frontalBlockRatio: 0,
    respawnSec: 0
  },
  boss_speaker: {
    archetype: 'boss_speaker',
    nameTh: 'ลำโพงมุมสนาม',
    level: 20,
    tier: 'normal',
    maxHp: 85,
    armor: 0,
    radius: 0.75,
    moveSpeed: 0,
    aggroRange: 0,
    leashRange: 0,
    attackRange: 0,
    damage: 0,
    expReward: 35,
    creditReward: 15,
    evasion: 0,
    accuracy: 5,
    material: 'metal',
    frontalBlockRatio: 0,
    respawnSec: 0
  },
  pier_smuggler: {
    archetype: 'pier_smuggler',
    nameTh: 'เงากะลาสีท่าเรือ',
    level: 28,
    tier: 'normal',
    maxHp: 115,
    armor: 2,
    radius: 0.62,
    moveSpeed: 3.4,
    aggroRange: 9.5,
    leashRange: 15.0,
    attackRange: 2.8,
    damage: 21,
    expReward: 135,
    creditReward: 48,
    evasion: 8,
    accuracy: 11,
    material: 'flesh',
    frontalBlockRatio: 0,
    respawnSec: 22
  },
  pier_elite_captain: {
    archetype: 'pier_elite_captain',
    nameTh: '⭐ เงากัปตันเรือคลื่น',
    level: 42,
    tier: 'elite',
    maxHp: 520,
    armor: 5,
    radius: 0.8,
    moveSpeed: 3.3,
    aggroRange: 9.5,
    leashRange: 15.0,
    attackRange: 3.2,
    damage: 30,
    expReward: 440,
    creditReward: 165,
    evasion: 14,
    accuracy: 14,
    material: 'metal',
    frontalBlockRatio: 0.35,
    respawnSec: 40
  },
  pier_crane_boss: {
    archetype: 'pier_crane_boss',
    nameTh: 'เงาคนคุมเครนท่าเรือ',
    level: 45,
    tier: 'boss',
    maxHp: 480,
    armor: 3,
    radius: 0.9,
    moveSpeed: 2.8,
    aggroRange: 12.0,
    leashRange: 16.0,
    attackRange: 6.5,
    damage: 25,
    expReward: 480,
    creditReward: 420,
    evasion: 10,
    accuracy: 15,
    material: 'metal',
    frontalBlockRatio: 0.35,
    respawnSec: 0
  },
  signal_guard: {
    archetype: 'signal_guard',
    nameTh: 'เงาผู้ตรวจตั๋ว',
    level: 60,
    tier: 'normal',
    maxHp: 320,
    armor: 5,
    radius: 0.64,
    moveSpeed: 3.5,
    aggroRange: 8,
    leashRange: 12,
    attackRange: 2.6,
    damage: 29,
    expReward: 340,
    creditReward: 95,
    evasion: 14,
    accuracy: 16,
    material: 'metal',
    frontalBlockRatio: 0.4,
    respawnSec: 18
  },
  platform_conductor_elite: {
    archetype: 'platform_conductor_elite',
    nameTh: '⭐ เงาพนักงานคุมขบวน',
    level: 78,
    tier: 'elite',
    maxHp: 820,
    armor: 8,
    radius: 0.78,
    moveSpeed: 3.6,
    aggroRange: 8.5,
    leashRange: 13.5,
    attackRange: 3.3,
    damage: 36,
    expReward: 920,
    creditReward: 250,
    evasion: 20,
    accuracy: 18,
    material: 'metal',
    frontalBlockRatio: 0.4,
    respawnSec: 42
  },
  platform_phantom_rare: {
    archetype: 'platform_phantom_rare',
    nameTh: '💎 เงาคลื่น 22.17 หายาก',
    level: 95,
    tier: 'rare',
    maxHp: 1380,
    armor: 10,
    radius: 0.88,
    moveSpeed: 3.8,
    aggroRange: 9.0,
    leashRange: 15.0,
    attackRange: 3.8,
    damage: 42,
    expReward: 1950,
    creditReward: 520,
    evasion: 26,
    accuracy: 22,
    material: 'metal',
    frontalBlockRatio: 0.25,
    respawnSec: 55
  }
};

export interface EnemySpawnPoint {
  id: string;
  archetype: EnemyArchetype;
  zone: ZoneId;
  x: number;
  z: number;
  patrolX: number;
  patrolZ: number;
  isDestructibleProp?: boolean;
}

export const INITIAL_ENEMY_SPAWNS: readonly EnemySpawnPoint[] = [
  // หุ่นซ้อมในลานวิทยุ (Safe Zone)
  { id: 'enemy_dummy', archetype: 'dummy', zone: 'courtyard', x: -1.2, z: -5.5, patrolX: -1.2, patrolZ: -5.5 },

  // โซน 2: ตลาดใต้ราง (LV 1–15)
  { id: 'market_courier_1', archetype: 'courier', zone: 'market', x: 10.5, z: 6.2, patrolX: 16.5, patrolZ: 6.2 },
  { id: 'market_courier_2', archetype: 'courier', zone: 'market', x: 19.5, z: 7.4, patrolX: 24.0, patrolZ: 5.2 },
  { id: 'market_welder_1', archetype: 'welder', zone: 'market', x: 14.5, z: -7.0, patrolX: 18.5, patrolZ: -7.0 },
  { id: 'market_welder_2', archetype: 'welder', zone: 'market', x: 23.0, z: -8.5, patrolX: 20.5, patrolZ: -6.0 },
  { id: 'market_announcer_1', archetype: 'announcer', zone: 'market', x: 26.2, z: 0.4, patrolX: 26.2, patrolZ: -2.2 },
  { id: 'market_courier_3', archetype: 'courier', zone: 'market', x: 24.8, z: 2.8, patrolX: 22.0, patrolZ: 3.4 },
  { id: 'market_elite_1', archetype: 'market_elite_bruiser', zone: 'market', x: 26.8, z: -9.5, patrolX: 23.5, patrolZ: -9.5 },

  // โซน 3: สนามฟุตซอลริมคลอง (LV 15–30)
  { id: 'boss_stationmaster', archetype: 'boss_stationmaster', zone: 'futsal', x: 44.5, z: 0.0, patrolX: 42.0, patrolZ: 0.0 },
  { id: 'boss_speaker_nw', archetype: 'boss_speaker', zone: 'futsal', x: 34.5, z: -10.2, patrolX: 34.5, patrolZ: -10.2, isDestructibleProp: true },
  { id: 'boss_speaker_se', archetype: 'boss_speaker', zone: 'futsal', x: 48.2, z: 10.2, patrolX: 48.2, patrolZ: 10.2, isDestructibleProp: true },

  // โซน 4: ท่าเรือศิลาเวหา (LV 25–55)
  { id: 'pier_smuggler_1', archetype: 'pier_smuggler', zone: 'pier', x: 58.0, z: 4.0, patrolX: 60.5, patrolZ: -1.5 },
  { id: 'pier_smuggler_2', archetype: 'pier_smuggler', zone: 'pier', x: 57.5, z: -2.5, patrolX: 60.0, patrolZ: 2.0 },
  { id: 'pier_announcer_1', archetype: 'announcer', zone: 'pier', x: 73.2, z: -5.0, patrolX: 73.2, patrolZ: -8.0 },
  { id: 'pier_elite_1', archetype: 'pier_elite_captain', zone: 'pier', x: 73.2, z: 9.2, patrolX: 72.5, patrolZ: 5.5 },
  { id: 'pier_crane_boss', archetype: 'pier_crane_boss', zone: 'pier', x: 74.5, z: 0.5, patrolX: 73.0, patrolZ: 3.5 },

  // โซน 5: ชานชาลาร้าง · สาย 05 (LV 55–100)
  { id: 'platform_guard_w', archetype: 'signal_guard', zone: 'platform', x: 86, z: 1, patrolX: 89, patrolZ: -2 },
  { id: 'platform_runner', archetype: 'courier', zone: 'platform', x: 90, z: 9, patrolX: 82, patrolZ: 9 },
  { id: 'platform_guard_e', archetype: 'signal_guard', zone: 'platform', x: 97, z: -3, patrolX: 94, patrolZ: -7 },
  { id: 'platform_voice', archetype: 'announcer', zone: 'platform', x: 99, z: 4, patrolX: 99, patrolZ: 1 },
  { id: 'platform_elite_1', archetype: 'platform_conductor_elite', zone: 'platform', x: 92.5, z: -8.5, patrolX: 95.5, patrolZ: -8.5 },
  { id: 'platform_rare_1', archetype: 'platform_phantom_rare', zone: 'platform', x: 98.0, z: 9.5, patrolX: 94.5, patrolZ: 10.5 }
];
