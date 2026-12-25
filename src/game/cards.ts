// แคตตาล็อกการ์ดสกิลทั้งหมดของ RAN Academy: Overdrive
// รองรับการ์ดพื้นฐาน 6 แบบ, การ์ด Rare ดราฟต์ 4 แบบ, โหมดอัปเกรด (+) แรงขึ้น +40% และการ์ดทอง Overdrive

import type { CardDef, CardId, CardInstance } from './types';

export const UPGRADE_MULTIPLIER = 1.4;

export const CARD_CATALOG: Record<CardId, CardDef> = {
  chain_volt: {
    id: 'chain_volt',
    nameTh: 'ฟ้าผ่าลูกโซ่',
    nameEn: 'CHAIN VOLT',
    cost: 2,
    element: 'volt',
    rarity: 'starter',
    icon: '⚡',
    accentHex: '#38bdf8',
    descriptionTh: 'ชิ่งสายฟ้าสูงสุด 4 ตัว สร้างดาเมจ {P} + ช็อตสตัน 0.5 วิ',
    basePower: 34,
    secondaryValue: 4
  },
  crimson_cyclone: {
    id: 'crimson_cyclone',
    nameTh: 'พายุฟันกวาด',
    nameEn: 'CRIMSON CYCLONE',
    cost: 2,
    element: 'crimson',
    rarity: 'starter',
    icon: '⚔️',
    accentHex: '#f43f5e',
    descriptionTh: 'ฟันหมุน 360° รอบตัว สร้างดาเมจ {P} + ซัดศัตรูกระเด็น',
    basePower: 42,
    secondaryValue: 168
  },
  phantom_piercer: {
    id: 'phantom_piercer',
    nameTh: 'พุ่งแทงทะลุ',
    nameEn: 'PHANTOM PIERCER',
    cost: 1,
    element: 'speed',
    rarity: 'starter',
    icon: '🌀',
    accentHex: '#a855f7',
    descriptionTh: 'พุ่งทะลุ 240 px (อมตะชั่วครู่) สร้างดาเมจ {P} ทุกตัวที่ผ่าน',
    basePower: 30,
    secondaryValue: 240
  },
  iron_counter: {
    id: 'iron_counter',
    nameTh: 'โล่สะท้อน',
    nameEn: 'IRON COUNTER',
    cost: 1,
    element: 'iron',
    rarity: 'starter',
    icon: '🛡️',
    accentHex: '#22d3ee',
    descriptionTh: 'รับเกราะ {P} นาน 4 วิ + สะท้อนดาเมจกลับเมื่อโดนโจมตี',
    basePower: 28,
    secondaryValue: 18
  },
  blaze_arc: {
    id: 'blaze_arc',
    nameTh: 'ใบมีดเพลิง',
    nameEn: 'BLAZE ARC',
    cost: 2,
    element: 'blaze',
    rarity: 'starter',
    icon: '🔥',
    accentHex: '#fb923c',
    descriptionTh: 'ปล่อยคลื่นดาบไฟ 340 px ดาเมจ {P} + เผาไหม้ต่อเนื่อง 3 วิ',
    basePower: 38,
    secondaryValue: 18
  },
  adrenaline: {
    id: 'adrenaline',
    nameTh: 'เร่งเครื่องคลั่ง',
    nameEn: 'ADRENALINE',
    cost: 1,
    element: 'boost',
    rarity: 'starter',
    icon: '💨',
    accentHex: '#4ade80',
    descriptionTh: 'เร็วขึ้น +35% นาน 4 วิ + ฟื้น SP +{S} และรีเฟรชการ์ดในมือ',
    basePower: 35,
    secondaryValue: 1
  },
  thunder_step: {
    id: 'thunder_step',
    nameTh: 'ย่างก้าวสายฟ้า',
    nameEn: 'THUNDER STEP',
    cost: 1,
    element: 'volt',
    rarity: 'rare',
    icon: '🌩️',
    accentHex: '#60a5fa',
    descriptionTh: 'วาร์ปพุ่งไปข้างหน้า + ระเบิดฟ้าผ่าปลายทาง {P} + สตัน 0.45 วิ',
    basePower: 36,
    secondaryValue: 140
  },
  blood_fang: {
    id: 'blood_fang',
    nameTh: 'เขี้ยวดูดโลหิต',
    nameEn: 'BLOOD FANG',
    cost: 2,
    element: 'crimson',
    rarity: 'rare',
    icon: '🩸',
    accentHex: '#e11d48',
    descriptionTh: 'ฟันแฉกวงกว้างด้านหน้า {P} ดาเมจ + ฟื้น HP ตัวเอง {S} หน่วย',
    basePower: 46,
    secondaryValue: 12
  },
  blade_storm: {
    id: 'blade_storm',
    nameTh: 'พายุศาสตรา',
    nameEn: 'BLADE STORM',
    cost: 3,
    element: 'blaze',
    rarity: 'rare',
    icon: '🌪️',
    accentHex: '#f59e0b',
    descriptionTh: 'ปลดปล่อยพายุฟันกวาดกว้างมาก {P} ดาเมจ + ชาร์จ Overdrive +18%',
    basePower: 72,
    secondaryValue: 18
  },
  overcharge: {
    id: 'overcharge',
    nameTh: 'อัดประจุโอเวอร์',
    nameEn: 'OVERCHARGE',
    cost: 1,
    element: 'boost',
    rarity: 'rare',
    icon: '🔋',
    accentHex: '#facc15',
    descriptionTh: 'ชาร์จ Overdrive +{P}% + รับเกราะ {S} + เติมมือทันที',
    basePower: 28,
    secondaryValue: 16
  },
  overdrive_ult: {
    id: 'overdrive_ult',
    nameTh: 'อัสนีบาตทลายสถาบัน',
    nameEn: 'OVERDRIVE ULTIMATE',
    cost: 0,
    element: 'ultimate',
    rarity: 'ultimate',
    icon: '⚡',
    accentHex: '#facc15',
    descriptionTh: 'หยุดเวลา 0.7 วิ ขึ้น Cut-in เต็มจอ → กวาดทั้งลาน {P} + สตัน 1.5 วิ!',
    basePower: 110,
    secondaryValue: 1.5
  }
};

// เด็คเริ่มต้น 10 ใบตามสเปก
export const STARTER_DECK_IDS: readonly CardId[] = [
  'chain_volt',
  'chain_volt',
  'crimson_cyclone',
  'crimson_cyclone',
  'phantom_piercer',
  'phantom_piercer',
  'iron_counter',
  'iron_counter',
  'blaze_arc',
  'adrenaline'
];

// รายชื่อการ์ดที่สามารถสุ่มขึ้นในหน้าจอ 3-Card Draft
export const DRAFT_POOL_COMMON: readonly CardId[] = [
  'chain_volt',
  'crimson_cyclone',
  'phantom_piercer',
  'iron_counter',
  'blaze_arc',
  'adrenaline'
];

export const DRAFT_POOL_RARE: readonly CardId[] = [
  'thunder_step',
  'blood_fang',
  'blade_storm',
  'overcharge'
];

export function getCardPower(card: Pick<CardInstance, 'defId' | 'upgraded'>): number {
  const def = CARD_CATALOG[card.defId];
  return card.upgraded ? Math.round(def.basePower * UPGRADE_MULTIPLIER) : def.basePower;
}

export function getCardSecondary(card: Pick<CardInstance, 'defId' | 'upgraded'>): number {
  const def = CARD_CATALOG[card.defId];
  if (card.defId === 'blood_fang' || card.defId === 'iron_counter' || card.defId === 'blaze_arc' || card.defId === 'overcharge') {
    return card.upgraded ? Math.round(def.secondaryValue * UPGRADE_MULTIPLIER) : def.secondaryValue;
  }
  return def.secondaryValue;
}

export function formatCardDescription(card: Pick<CardInstance, 'defId' | 'upgraded'>): string {
  const def = CARD_CATALOG[card.defId];
  return def.descriptionTh
    .replace('{P}', String(getCardPower(card)))
    .replace('{S}', String(getCardSecondary(card)));
}
