// ข้อมูลแผนที่ต่อเนื่อง 3 โซนในผืนเดียวกัน (หน่วยเป็นเมตรจริง: 1 หน่วย = 1 เมตร)
// 1. ลานวิทยุของวิทยาลัย (Safe Zone: X -22..4)
// 2. ตลาดใต้ราง (ซอยแคบ 2 เส้น + เบรกเกอร์เปิดทางลัด: X 4..30)
// 3. สนามฟุตซอลริมคลอง (ลานบอสนายสถานี + ลำโพง 2 มุม: X 30..52)

import type { Aabb2D, NpcDef, ZoneId } from '../types';

export const WORLD_BOUNDS = {
  minX: -21.5,
  maxX: 51.5,
  minZ: -14.5,
  maxZ: 14.5
} as const;

export const PLAYER_SPAWN = { x: -13.5, z: 9.2 } as const;
export const PLAYER_RESPAWN = { x: -8.5, z: 5.5 } as const;

export const SAFE_ZONE_RECT = {
  minX: -22.0,
  maxX: 3.6,
  minZ: -15.0,
  maxZ: 15.0
} as const;

export function isInSafeZone(x: number, z: number): boolean {
  return (
    x >= SAFE_ZONE_RECT.minX &&
    x <= SAFE_ZONE_RECT.maxX &&
    z >= SAFE_ZONE_RECT.minZ &&
    z <= SAFE_ZONE_RECT.maxZ
  );
}

export function getZoneAt(x: number): ZoneId {
  if (x < 4.0) return 'courtyard';
  if (x < 30.0) return 'market';
  return 'futsal';
}

export function getZoneNameTh(zone: ZoneId): string {
  switch (zone) {
    case 'courtyard': return 'ลานวิทยุของวิทยาลัย (เขตปลอดภัย)';
    case 'market': return 'ตลาดใต้ราง';
    case 'futsal': return 'สนามฟุตซอลริมคลอง';
  }
}

// กล่องสิ่งกีดขวาง AABB ใช้ชุดเดียวกันทั้ง A* Pathfinding, ชนกำแพง Dash และการวางโมเดล 3D!
export const WORLD_OBSTACLES: readonly Aabb2D[] = [
  // === ลานวิทยุของวิทยาลัย ===
  { id: 'radio_booth', minX: -19.5, maxX: -14.2, minZ: 4.5, maxZ: 7.4, label: 'โต๊ะวิทยุและซุ้มควบคุม' },
  { id: 'mek_shop', minX: -20.5, maxX: -15.4, minZ: -3.6, maxZ: 1.6, label: 'ร้านซ่อมลุงเมฆ' },
  { id: 'antenna_base', minX: -16.2, maxX: -12.6, minZ: -11.6, maxZ: -8.2, label: 'ฐานหอเสาอากาศสีแดง' },
  { id: 'locker_bank', minX: -19.8, maxX: -16.5, minZ: 9.4, maxZ: 12.2, label: 'ตู้ฝากของ' },
  { id: 'party_board_stand', minX: -6.2, maxX: -3.2, minZ: -11.5, maxZ: -9.8, label: 'กระดานนัดทีม' },

  // กำแพงรั้วแบ่งลานวิทยุกับตลาดใต้ราง (เปิด 2 ช่อง: ทางเข้าหลัก Z -1..5 และประตูทางลัด Z -9.6..-6.4)
  { id: 'fence_north', minX: 3.4, maxX: 4.4, minZ: -15.0, maxZ: -9.8 },
  { id: 'shortcut_gate', minX: 3.4, maxX: 4.4, minZ: -9.8, maxZ: -6.2, isShortcutGate: true, label: 'ประตูทางลัด' },
  { id: 'fence_mid', minX: 3.4, maxX: 4.4, minZ: -6.2, maxZ: -0.8 },
  { id: 'fence_south', minX: 3.4, maxX: 4.4, minZ: 5.2, maxZ: 15.0 },

  // === ตลาดใต้ราง (แผงเหล็ก + รถเข็น + ซอยแคบ 2 เส้น + เสาตอม่อรถไฟ) ===
  // เกาะกลางแผงเหล็กที่แบ่งซอยเหนือ (Z ≈ -7) และซอยใต้ (Z ≈ +6)
  { id: 'market_island_west', minX: 10.6, maxX: 16.0, minZ: -3.2, maxZ: 2.2, label: 'แผงเหล็กกลางตลาดตะวันตก' },
  { id: 'market_island_east', minX: 17.6, maxX: 22.8, minZ: -3.2, maxZ: 2.2, label: 'แผงเหล็กกลางตลาดตะวันออก' },
  // แผงริมซอยด้านเหนือและด้านใต้ (เว้นช่องให้สับเบรกเกอร์ที่ (20, -11.5))
  { id: 'market_stall_n1', minX: 8.5, maxX: 13.0, minZ: -13.6, maxZ: -10.8, label: 'แผงผ้าใบเหนือ' },
  { id: 'market_stall_n2', minX: 23.0, maxX: 27.2, minZ: -13.6, maxZ: -10.6, label: 'แผงซ่อมอะไหล่' },
  { id: 'market_cart_s1', minX: 12.2, maxX: 15.0, minZ: 10.2, maxZ: 12.6, label: 'รถเข็นตลาด' },
  { id: 'market_stall_s2', minX: 19.0, maxX: 24.4, minZ: 10.2, maxZ: 13.4, label: 'แผงผ้าใบใต้' },
  // เสาตอม่อรถไฟยกระดับ
  { id: 'viaduct_pillar_1', minX: 8.6, maxX: 10.0, minZ: -1.4, maxZ: 0.2 },
  { id: 'viaduct_pillar_2', minX: 24.2, maxX: 25.6, minZ: -6.4, maxZ: -4.8 },

  // รั้วกั้นระหว่างตลาดกับสนามฟุตซอล (เปิดช่องกลางกว้าง Z -4.2..4.2 ให้เห็นสนามฟุตซอลไฟขาวชัด!)
  { id: 'futsal_wall_n', minX: 29.5, maxX: 30.5, minZ: -15.0, maxZ: -4.2 },
  { id: 'futsal_wall_s', minX: 29.5, maxX: 30.5, minZ: 4.2, maxZ: 15.0 }
];

// NPC และจุดโต้ตอบด้วยปุ่ม [F]
export const WORLD_NPCS: readonly NpcDef[] = [
  {
    id: 'npc_bua',
    nameTh: 'พี่บัว',
    roleTh: 'ผู้ดูแลวิทยุชุมชน',
    zone: 'courtyard',
    x: -5.4,
    z: 2.2,
    facingAngle: Math.PI * 0.72,
    interactRadius: 2.8,
    kind: 'npc',
    modelSource: 'casual'
  },
  {
    id: 'npc_mek',
    nameTh: 'ลุงเมฆ',
    roleTh: 'ช่างประกอบอาวุธ',
    zone: 'courtyard',
    x: -14.2,
    z: -1.0,
    facingAngle: Math.PI * 0.35,
    interactRadius: 3.0,
    kind: 'npc',
    modelSource: 'suit'
  },
  {
    id: 'interact_dummy',
    nameTh: 'หุ่นซ้อม & คืนแต้ม',
    roleTh: 'ทดสอบท่าและคืนแต้มฟรี',
    zone: 'courtyard',
    x: -1.2,
    z: -5.5,
    facingAngle: -Math.PI * 0.5,
    interactRadius: 2.6,
    kind: 'dummy'
  },
  {
    id: 'market_breaker',
    nameTh: 'เบรกเกอร์ตลาดใต้ราง',
    roleTh: 'สับเพื่อเปิดประตูทางลัดกลับลานวิทยุ',
    zone: 'market',
    x: 20.0,
    z: -11.6,
    facingAngle: 0,
    interactRadius: 2.7,
    kind: 'breaker'
  },
  {
    id: 'storage_locker',
    nameTh: 'ตู้ฝากของวิทยาลัย',
    roleTh: 'จุดเก็บสัมภาระ (เปิดกระเป๋า [I])',
    zone: 'courtyard',
    x: -15.6,
    z: 10.6,
    facingAngle: Math.PI * 0.5,
    interactRadius: 2.6,
    kind: 'prop'
  },
  {
    id: 'party_board',
    nameTh: 'กระดานนัดทีมอาสา',
    roleTh: 'ช่างสะพาน · นักจดเสียง · หน่วยไฟท้าย',
    zone: 'courtyard',
    x: -4.7,
    z: -8.8,
    facingAngle: 0,
    interactRadius: 2.8,
    kind: 'prop'
  }
];
