// ข้อมูลศัตรู Phase 1 + โซนท่าเรือศิลาเวหา Phase 2 (เงาลักลอบท่าเรือ + มินิบอสคนคุมเครน)

import type { EnemyArchetype, MaterialKind, ZoneId } from '../types';

export interface EnemyTemplate {
  archetype: EnemyArchetype;
  nameTh: string;
  maxHp: number;
  armor: number;
  radius: number;
  moveSpeed: number;
  aggroRange: number;
  leashRange: number;
  attackRange: number;
  damage: number;
  expReward: number;
  material: MaterialKind;
  frontalBlockRatio: number;
  respawnSec: number;
}

export const ENEMY_TEMPLATES: Record<EnemyArchetype, EnemyTemplate> = {
  dummy: {
    archetype: 'dummy',
    nameTh: 'หุ่นซ้อมวิทยุ',
    maxHp: 9999,
    armor: 0,
    radius: 0.65,
    moveSpeed: 0,
    aggroRange: 0,
    leashRange: 0,
    attackRange: 0,
    damage: 0,
    expReward: 0,
    material: 'wood',
    frontalBlockRatio: 0,
    respawnSec: 0
  },
  courier: {
    archetype: 'courier',
    nameTh: 'เงาคนส่งของ',
    maxHp: 60,
    armor: 0,
    radius: 0.55,
    moveSpeed: 4.1,
    aggroRange: 8.5,
    leashRange: 14.5,
    attackRange: 4.8,
    damage: 14,
    expReward: 55,
    material: 'flesh',
    frontalBlockRatio: 0,
    respawnSec: 18
  },
  welder: {
    archetype: 'welder',
    nameTh: 'เงาช่างเชื่อม',
    maxHp: 95,
    armor: 2,
    radius: 0.68,
    moveSpeed: 2.5,
    aggroRange: 7.5,
    leashRange: 13.0,
    attackRange: 2.3,
    damage: 19,
    expReward: 85,
    material: 'metal',
    frontalBlockRatio: 0.7,
    respawnSec: 22
  },
  announcer: {
    archetype: 'announcer',
    nameTh: 'เงาคนประกาศ',
    maxHp: 55,
    armor: 0,
    radius: 0.55,
    moveSpeed: 2.9,
    aggroRange: 10.0,
    leashRange: 15.0,
    attackRange: 7.5,
    damage: 11,
    expReward: 75,
    material: 'flesh',
    frontalBlockRatio: 0,
    respawnSec: 20
  },
  boss_stationmaster: {
    archetype: 'boss_stationmaster',
    nameTh: 'นายสถานีเที่ยวสุดท้าย',
    maxHp: 650,
    armor: 3,
    radius: 0.95,
    moveSpeed: 3.1,
    aggroRange: 14.5,
    leashRange: 22.0,
    attackRange: 11.5,
    damage: 26,
    expReward: 260,
    material: 'metal',
    frontalBlockRatio: 0,
    respawnSec: 0
  },
  boss_speaker: {
    archetype: 'boss_speaker',
    nameTh: 'ลำโพงมุมสนาม',
    maxHp: 85,
    armor: 0,
    radius: 0.75,
    moveSpeed: 0,
    aggroRange: 0,
    leashRange: 0,
    attackRange: 0,
    damage: 0,
    expReward: 35,
    material: 'metal',
    frontalBlockRatio: 0,
    respawnSec: 0
  },
  pier_smuggler: {
    archetype: 'pier_smuggler',
    nameTh: 'เงากะลาสีท่าเรือ',
    maxHp: 115,
    armor: 2,
    radius: 0.62,
    moveSpeed: 3.4,
    aggroRange: 9.5,
    leashRange: 15.0,
    attackRange: 2.8,
    damage: 21,
    expReward: 95,
    material: 'flesh',
    frontalBlockRatio: 0,
    respawnSec: 22
  },
  signal_guard: {
    archetype: 'signal_guard', nameTh: 'เงาผู้ตรวจตั๋ว', maxHp: 320, armor: 5, radius: 0.64,
    moveSpeed: 3.5, aggroRange: 8, leashRange: 12, attackRange: 2.6,
    damage: 29, expReward: 160, material: 'metal', frontalBlockRatio: 0.4, respawnSec: 18
  },
  pier_crane_boss: {
    archetype: 'pier_crane_boss',
    nameTh: 'เงาคนคุมเครนท่าเรือ',
    maxHp: 480,
    armor: 3,
    radius: 0.9,
    moveSpeed: 2.8,
    aggroRange: 12.0,
    leashRange: 16.0,
    attackRange: 6.5,
    damage: 25,
    expReward: 220,
    material: 'metal',
    frontalBlockRatio: 0.35,
    respawnSec: 0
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

  // ตลาดใต้ราง
  { id: 'market_courier_1', archetype: 'courier', zone: 'market', x: 10.5, z: 6.2, patrolX: 16.5, patrolZ: 6.2 },
  { id: 'market_courier_2', archetype: 'courier', zone: 'market', x: 19.5, z: 7.4, patrolX: 24.0, patrolZ: 5.2 },
  { id: 'market_welder_1', archetype: 'welder', zone: 'market', x: 14.5, z: -7.0, patrolX: 18.5, patrolZ: -7.0 },
  { id: 'market_welder_2', archetype: 'welder', zone: 'market', x: 23.0, z: -8.5, patrolX: 20.5, patrolZ: -6.0 },
  { id: 'market_announcer_1', archetype: 'announcer', zone: 'market', x: 26.2, z: 0.4, patrolX: 26.2, patrolZ: -2.2 },
  { id: 'market_courier_3', archetype: 'courier', zone: 'market', x: 24.8, z: 2.8, patrolX: 22.0, patrolZ: 3.4 },

  // สนามฟุตซอลริมคลอง
  { id: 'boss_stationmaster', archetype: 'boss_stationmaster', zone: 'futsal', x: 44.5, z: 0.0, patrolX: 42.0, patrolZ: 0.0 },
  { id: 'boss_speaker_nw', archetype: 'boss_speaker', zone: 'futsal', x: 34.5, z: -10.2, patrolX: 34.5, patrolZ: -10.2, isDestructibleProp: true },
  { id: 'boss_speaker_se', archetype: 'boss_speaker', zone: 'futsal', x: 48.2, z: 10.2, patrolX: 48.2, patrolZ: 10.2, isDestructibleProp: true },

  // โซน 4: ท่าเรือศิลาเวหา (Phase 2)
  { id: 'pier_smuggler_1', archetype: 'pier_smuggler', zone: 'pier', x: 58.0, z: 4.0, patrolX: 60.5, patrolZ: -1.5 },
  { id: 'pier_announcer_1', archetype: 'announcer', zone: 'pier', x: 73.2, z: -5.0, patrolX: 73.2, patrolZ: -8.0 },
  { id: 'pier_crane_boss', archetype: 'pier_crane_boss', zone: 'pier', x: 74.5, z: 0.5, patrolX: 73.0, patrolZ: 3.5 },
  { id: 'platform_guard_w', archetype: 'signal_guard', zone: 'platform', x: 86, z: 1, patrolX: 89, patrolZ: -2 },
  { id: 'platform_runner', archetype: 'courier', zone: 'platform', x: 90, z: 9, patrolX: 82, patrolZ: 9 },
  { id: 'platform_guard_e', archetype: 'signal_guard', zone: 'platform', x: 97, z: -3, patrolX: 94, patrolZ: -7 },
  { id: 'platform_voice', archetype: 'announcer', zone: 'platform', x: 99, z: 4, patrolX: 99, patrolZ: 1 }
];
