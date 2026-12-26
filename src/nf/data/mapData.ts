// แผนที่ต่อเนื่อง 5 โซนในผืนเดียวกัน (124m × 30m: X -22..102, Z -15..15)
// 1. ลานวิทยุของวิทยาลัย (Safe Zone: X -22..4)
// 2. ตลาดใต้ราง (ซอยแคบ 2 เส้น + เบรกเกอร์เปิดทางลัด: X 4..30)
// 3. สนามฟุตซอลริมคลอง (บอสนายสถานี + ลำโพง 2 มุม: X 30..52)
// 4. ท่าเรือศิลาเวหา (Phase 2 — ทางเดินริมน้ำเปลี่ยนตามระดับน้ำขึ้น-ลง + NPC ฝน + มินิบอสเครน: X 52..78)

import type { Aabb2D, NpcDef, ZoneId } from '../types';

export const WORLD_BOUNDS = {
  minX: -21.5,
  maxX: 101.5,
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

// รอบระดับน้ำขึ้น-ลงที่ท่าเรือศิลาเวหา (24 วินาทีต่อรอบ)
export const TIDE_CYCLE_SEC = 24.0;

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
  if (x < 52.0) return 'futsal';
  return x < 78 ? 'pier' : 'platform';
}

export function getZoneNameTh(zone: ZoneId): string {
  switch (zone) {
    case 'courtyard': return 'ลานวิทยุของวิทยาลัย (เขตปลอดภัย)';
    case 'market': return 'ตลาดใต้ราง';
    case 'futsal': return 'สนามฟุตซอลริมคลอง';
    case 'pier': return 'ท่าเรือศิลาเวหา';
    case 'platform': return 'ชานชาลาร้าง · สาย 05';
  }
}

export const WORLD_OBSTACLES: readonly Aabb2D[] = [
  { id: 'platform_bench_n', minX: 84, maxX: 89, minZ: -6, maxZ: -5 },
  { id: 'platform_bench_s', minX: 92, maxX: 97, minZ: 5, maxZ: 6 },
  { id: 'platform_train', minX: 81, maxX: 101.5, minZ: -14.5, maxZ: -11.5 },
  // === โซน 1: ลานวิทยุของวิทยาลัย ===
  { id: 'radio_booth', minX: -19.5, maxX: -14.2, minZ: 4.5, maxZ: 7.4, label: 'โต๊ะวิทยุและซุ้มควบคุม' },
  { id: 'mek_shop', minX: -20.5, maxX: -15.4, minZ: -3.6, maxZ: 1.6, label: 'ร้านซ่อมลุงเมฆ' },
  { id: 'antenna_base', minX: -16.2, maxX: -12.6, minZ: -11.6, maxZ: -8.2, label: 'ฐานหอเสาอากาศสีแดง' },
  { id: 'locker_bank', minX: -19.8, maxX: -16.5, minZ: 9.4, maxZ: 12.2, label: 'ตู้ฝากของ' },
  { id: 'party_board_stand', minX: -6.2, maxX: -3.2, minZ: -11.5, maxZ: -9.8, label: 'กระดานนัดทีม' },

  // กำแพงรั้วแบ่งลานวิทยุกับตลาดใต้ราง
  { id: 'fence_north', minX: 3.4, maxX: 4.4, minZ: -15.0, maxZ: -9.8 },
  { id: 'shortcut_gate', minX: 3.4, maxX: 4.4, minZ: -9.8, maxZ: -6.2, isShortcutGate: true, label: 'ประตูทางลัด' },
  { id: 'fence_mid', minX: 3.4, maxX: 4.4, minZ: -6.2, maxZ: -0.8 },
  { id: 'fence_south', minX: 3.4, maxX: 4.4, minZ: 5.2, maxZ: 15.0 },

  // === โซน 2: ตลาดใต้ราง ===
  { id: 'market_island_west', minX: 10.6, maxX: 16.0, minZ: -3.2, maxZ: 2.2, label: 'แผงเหล็กกลางตลาดตะวันตก' },
  { id: 'market_island_east', minX: 17.6, maxX: 22.8, minZ: -3.2, maxZ: 2.2, label: 'แผงเหล็กกลางตลาดตะวันออก' },
  { id: 'market_stall_n1', minX: 8.5, maxX: 13.0, minZ: -13.6, maxZ: -10.8, label: 'แผงผ้าใบเหนือ' },
  { id: 'market_stall_n2', minX: 23.0, maxX: 27.2, minZ: -13.6, maxZ: -10.6, label: 'แผงซ่อมอะไหล่' },
  { id: 'market_cart_s1', minX: 12.2, maxX: 15.0, minZ: 10.2, maxZ: 12.6, label: 'รถเข็นตลาด' },
  { id: 'market_stall_s2', minX: 19.0, maxX: 24.4, minZ: 10.2, maxZ: 13.4, label: 'แผงผ้าใบใต้' },
  { id: 'viaduct_pillar_1', minX: 8.6, maxX: 10.0, minZ: -1.4, maxZ: 0.2 },
  { id: 'viaduct_pillar_2', minX: 24.2, maxX: 25.6, minZ: -6.4, maxZ: -4.8 },

  // รั้วกั้นตลาดกับสนามฟุตซอล
  { id: 'futsal_wall_n', minX: 29.5, maxX: 30.5, minZ: -15.0, maxZ: -4.2 },
  { id: 'futsal_wall_s', minX: 29.5, maxX: 30.5, minZ: 4.2, maxZ: 15.0 },

  // === โซน 4: ท่าเรือศิลาเวหา (Phase 2 — สะพานคอนกรีตสูง + ทางเดินไม้ต่ำเปลี่ยนตามน้ำขึ้นน้ำลง!) ===
  // รั้วฝั่งตะวันออกสนามฟุตซอล (เปิดช่องกลาง Z -3.8..3.8 เดินเชื่อมไปท่าเรือได้ทันที!)
  { id: 'pier_gate_n', minX: 51.5, maxX: 52.4, minZ: -15.0, maxZ: -3.8 },
  { id: 'pier_gate_s', minX: 51.5, maxX: 52.4, minZ: 3.8, maxZ: 15.0 },

  // โกดังและตู้คอนเทนเนอร์ริมท่า (X 52..61)
  { id: 'pier_warehouse', minX: 53.5, maxX: 58.2, minZ: -13.4, maxZ: -9.4, label: 'โกดังท่าเรือ' },
  { id: 'pier_container_s', minX: 54.0, maxX: 59.5, minZ: 8.8, maxZ: 12.6, label: 'ตู้คอนเทนเนอร์ส้ม' },

  // ช่องน้ำทะเลถาวรระหว่างสะพานกลาง (Z -2.6..2.6) กับทางเดินต่ำเหนือ/ใต้ (X 62..71)
  { id: 'pier_water_gap_n', minX: 62.0, maxX: 70.6, minZ: -6.4, maxZ: -2.6, label: 'ร่องน้ำเหนือ' },
  { id: 'pier_water_gap_s', minX: 62.0, maxX: 70.6, minZ: 2.6, maxZ: 6.4, label: 'ร่องน้ำใต้' },

  // ทางเดินไม้ระดับต่ำเหนือ-ใต้: เดินผ่านได้ช่วง "น้ำลง" และถูกน้ำทะเลท่วมถึงขอบท่าเมื่อ "น้ำขึ้น" (isTidalSubmerged: true)!
  { id: 'pier_tidal_low_n', minX: 62.0, maxX: 70.6, minZ: -15.0, maxZ: -6.4, isTidalSubmerged: true, label: 'ทางเดินไม้ต่ำเหนือ (จมน้ำช่วงน้ำขึ้น)' },
  { id: 'pier_tidal_low_s', minX: 62.0, maxX: 70.6, minZ: 6.4, maxZ: 15.0, isTidalSubmerged: true, label: 'ทางเดินไม้ต่ำใต้ (จมน้ำช่วงน้ำขึ้น)' }
];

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
    roleTh: 'ช่างประกอบอาวุธ (4 สาย)',
    zone: 'courtyard',
    x: -14.2,
    z: -1.0,
    facingAngle: Math.PI * 0.35,
    interactRadius: 3.0,
    kind: 'npc',
    modelSource: 'suit'
  },
  {
    id: 'npc_fon',
    nameTh: 'ฝน',
    roleTh: 'นักวิ่งส่งเทป (ท่าเรือศิลาเวหา)',
    zone: 'pier',
    x: 58.6,
    z: -7.2,
    facingAngle: Math.PI * 0.65,
    interactRadius: 3.0,
    kind: 'npc',
    modelSource: 'punk'
  },
  {
    id: 'interact_dummy',
    nameTh: 'หุ่นซ้อม & คืนแต้ม',
    roleTh: 'ทดสอบอาวุธ 4 สายและคืนแต้มฟรี',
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
    roleTh: 'ฝาก–ถอนไอเทมส่วนตัว [F]',
    zone: 'courtyard',
    x: -15.6,
    z: 10.6,
    facingAngle: Math.PI * 0.5,
    interactRadius: 2.6,
    kind: 'prop'
  },
  {
    id: 'party_board',
    nameTh: 'กระดานนัดทีม Co-op [P]',
    roleTh: 'สร้าง/เข้าห้องปาร์ตี้ 2–8 คน',
    zone: 'courtyard',
    x: -4.7,
    z: -8.8,
    facingAngle: 0,
    interactRadius: 2.8,
    kind: 'prop'
  },
  {
    id: 'platform_switch_n',
    nameTh: 'สวิตช์รางฝั่งเหนือ',
    roleTh: 'สับพร้อมฝั่งใต้ภายใน 8 วิ เพื่อเปิดคลังสัญญาณ [F]',
    zone: 'platform',
    x: 84.5,
    z: -8.5,
    facingAngle: 0,
    interactRadius: 2.6,
    kind: 'breaker'
  },
  {
    id: 'platform_switch_s',
    nameTh: 'สวิตช์รางฝั่งใต้',
    roleTh: 'สับพร้อมฝั่งเหนือภายใน 8 วิ เพื่อเปิดคลังสัญญาณ [F]',
    zone: 'platform',
    x: 84.5,
    z: 8.5,
    facingAngle: 0,
    interactRadius: 2.6,
    kind: 'breaker'
  }
];

export const ZONE_WARP_POINTS: Record<ZoneId, { x: number; z: number; labelTh: string; minLevel: number }> = {
  courtyard: { x: -8.5, z: 5.5, labelTh: '1. ลานวิทยุ (Safe)', minLevel: 1 },
  market: { x: 6.2, z: 2.5, labelTh: '2. ตลาดใต้ราง (LV 1–15)', minLevel: 1 },
  futsal: { x: 32.2, z: 0.0, labelTh: '3. สนามฟุตซอล (LV 15–30)', minLevel: 5 },
  pier: { x: 54.5, z: -2.5, labelTh: '4. ท่าเรือศิลาเวหา (LV 25–55)', minLevel: 15 },
  platform: { x: 80.5, z: 0.5, labelTh: '5. ชานชาลาร้าง (LV 55–100)', minLevel: 30 }
};
