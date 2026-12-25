// คลังไอเทม อุปกรณ์สวมใส่ 6 ช่องที่เปลี่ยนรูปร่าง 3D จริงบนตัวละคร และไอเทมภารกิจ
// ชิ้นส่วน top / bottom / shoes / back แมปเข้ากับ SkinnedMesh จริงของโมเดล Quaternius Modular 5 ชุด

import type { FactionId, ItemDef } from '../types';

export interface FactionMeta {
  id: FactionId;
  nameTh: string;
  baseTh: string;
  emblemTh: string;
  accentColor: string;
  descTh: string;
  starterTopId: string;
}

export const FACTIONS: readonly FactionMeta[] = [
  {
    id: 'bridge_crew',
    nameTh: 'ช่างสะพาน',
    baseTh: 'ฐานใต้ทางรถไฟ',
    emblemTh: '🔧 ตราประแจ · ผ้าโพกแขนส้ม',
    accentColor: '#f97316',
    descTh: 'เชื่อว่าควรปิดต้นกำเนิดคลื่นทันที ไม่มีโบนัสพลังถาวร',
    starterTopId: 'top_workshop_shirt'
  },
  {
    id: 'sound_archivists',
    nameTh: 'นักจดเสียง',
    baseTh: 'ร้านแผ่นเสียงศิลาเวหา',
    emblemTh: '📼 ตราม้วนเทป · เสื้อกั๊กคราม',
    accentColor: '#38bdf8',
    descTh: 'เก็บหลักฐานเสียงเพื่อพิสูจน์ว่าใครหายไป ไม่มีโบนัสพลังถาวร',
    starterTopId: 'top_indigo_vest'
  },
  {
    id: 'taillight_unit',
    nameTh: 'หน่วยไฟท้าย',
    baseTh: 'ฐานท่าเรือศิลาเวหา',
    emblemTh: '🏮 ตราโคม · แถบสะท้อนเขียว',
    accentColor: '#4ade80',
    descTh: 'เปิดทางอพยพให้ครบทุกซอยก่อนตัดสัญญาณ ไม่มีโบนัสพลังถาวร',
    starterTopId: 'top_taillight_jacket'
  }
];

export const ITEM_CATALOG: Record<string, ItemDef> = {
  // ===== อาวุธ (Weapon — กระบองพับคู่ 3 ระดับ) =====
  weapon_baton_base: {
    id: 'weapon_baton_base',
    nameTh: 'กระบองพับคู่มาตรฐาน',
    descTh: 'กระบองเหล็กพับได้คู่ใจนักศึกษาฝึกงาน คุมจังหวะระยะประชิดได้คล่อง',
    category: 'equipment',
    slot: 'weapon',
    rarity: 'common',
    stats: { atk: 0 },
    weaponGlowHex: 0xf59e0b,
    weaponTier: 0
  },
  weapon_baton_mek: {
    id: 'weapon_baton_mek',
    nameTh: 'กระบองพับคู่เสริมเหล็ก +1 (ลุงเมฆ)',
    descTh: 'เสริมแกนเหล็กจากเศษโลหะ 5 ชิ้น แรงฟาดหนักขึ้นและประกายอำพันชัดกว่าเดิม',
    category: 'equipment',
    slot: 'weapon',
    rarity: 'rare',
    stats: { atk: 5 },
    weaponGlowHex: 0xf59e0b,
    weaponTier: 1
  },
  weapon_baton_echo: {
    id: 'weapon_baton_echo',
    nameTh: 'กระบองพับคู่แกนคลื่น +2',
    descTh: 'ติดตั้งชิ้นส่วนแกนคลื่นจากนายสถานี ส่งแรงสั่นสะเทือนทะลุเกราะได้ดีเยี่ยม',
    category: 'equipment',
    slot: 'weapon',
    rarity: 'epic',
    stats: { atk: 11, staminaRegen: 2 },
    weaponGlowHex: 0xfbbf24,
    weaponTier: 2
  },

  // ===== เสื้อ (Top — สลับ SkinnedMesh *_Body จริงบนตัวละคร!) =====
  top_workshop_shirt: {
    id: 'top_workshop_shirt',
    nameTh: 'เสื้อช็อปช่างสะพาน',
    descTh: 'เสื้อเชิ้ตช่างทนงานหนักพร้อมผ้าโพกแขนสีส้มประจำกลุ่มช่างสะพาน',
    category: 'equipment',
    slot: 'top',
    rarity: 'common',
    stats: { maxHp: 5 },
    partSource: 'casual',
    primaryColor: '#3b4a5e',
    secondaryColor: '#f97316',
    accentColor: '#e2e8f0'
  },
  top_indigo_vest: {
    id: 'top_indigo_vest',
    nameTh: 'เสื้อกั๊กครามนักจดเสียง',
    descTh: 'เสื้อกั๊กวิทยาลัยสีครามเข้มพร้อมกระเป๋าใส่ม้วนเทป',
    category: 'equipment',
    slot: 'top',
    rarity: 'common',
    stats: { maxHp: 5 },
    partSource: 'suit',
    primaryColor: '#1e3a5f',
    secondaryColor: '#f8fafc',
    accentColor: '#38bdf8'
  },
  top_taillight_jacket: {
    id: 'top_taillight_jacket',
    nameTh: 'แจ็กเก็ตชมรมไฟท้าย',
    descTh: 'แจ็กเก็ตกันฝนแถบสะท้อนแสงสีเขียว มองเห็นชัดในซอยมืด',
    category: 'equipment',
    slot: 'top',
    rarity: 'common',
    stats: { maxHp: 5 },
    partSource: 'punk',
    primaryColor: '#1f2937',
    secondaryColor: '#4ade80',
    accentColor: '#cbd5e1'
  },
  top_welder_armor: {
    id: 'top_welder_armor',
    nameTh: 'เสื้อเกราะกันสะเก็ดตลาดใต้ราง',
    descTh: 'เกราะอกบุแผ่นเหล็กอ่อนจากตลาดใต้ราง ลดความเสียหายจากการปะทะได้ดี',
    category: 'equipment',
    slot: 'top',
    rarity: 'rare',
    stats: { def: 3, maxHp: 20 },
    partSource: 'swat',
    primaryColor: '#2d3748',
    secondaryColor: '#f59e0b',
    accentColor: '#94a3b8'
  },
  top_station_coat: {
    id: 'top_station_coat',
    nameTh: 'เสื้อคลุมนายสถานีเที่ยวสุดท้าย',
    descTh: 'เสื้อคลุมยาวกันฝนสีเข้มขอบทอง ที่ระลึกจากการหยุดคลื่นสนามฟุตซอล',
    category: 'equipment',
    slot: 'top',
    rarity: 'epic',
    stats: { def: 4, maxHp: 30, atk: 3 },
    partSource: 'adventurer',
    primaryColor: '#1b2234',
    secondaryColor: '#facc15',
    accentColor: '#e11d48'
  },

  // ===== กางเกง (Bottom — สลับ SkinnedMesh *_Legs จริง!) =====
  bottom_campus_jeans: {
    id: 'bottom_campus_jeans',
    nameTh: 'กางเกงยีนส์วิทยาลัย',
    descTh: 'กางเกงยีนส์สีกรมท่าคล่องตัว เดินข้ามซอยใต้รางได้สบาย',
    category: 'equipment',
    slot: 'bottom',
    rarity: 'common',
    stats: { def: 1 },
    partSource: 'casual',
    primaryColor: '#27364f',
    secondaryColor: '#1e293b'
  },
  bottom_slack_navy: {
    id: 'bottom_slack_navy',
    nameTh: 'กางเกงสแล็คภาคค่ำ',
    descTh: 'กางเกงนักศึกษาภาคค่ำสีเทาเข้ม เรียบร้อยแต่ก้าวหลบไว',
    category: 'equipment',
    slot: 'bottom',
    rarity: 'common',
    stats: { moveSpeed: 0.15 },
    partSource: 'suit',
    primaryColor: '#1e2536',
    secondaryColor: '#0f172a'
  },
  bottom_punk_cargo: {
    id: 'bottom_punk_cargo',
    nameTh: 'กางเกงคาร์โก้ตลาดใต้ราง',
    descTh: 'กางเกงผ้าหนาหลายกระเป๋า กันรอยขูดจากแผงเหล็กได้ดี',
    category: 'equipment',
    slot: 'bottom',
    rarity: 'rare',
    stats: { def: 2, maxHp: 12 },
    partSource: 'punk',
    primaryColor: '#292524',
    secondaryColor: '#f97316'
  },
  bottom_tactical_guards: {
    id: 'bottom_tactical_guards',
    nameTh: 'กางเกงสนับเข่าช่างเชื่อม',
    descTh: 'ติดสนับเข่าแข็งพิเศษ ยืนปักหลักกวาดปากซอยได้มั่นคง',
    category: 'equipment',
    slot: 'bottom',
    rarity: 'rare',
    stats: { def: 3, maxHp: 18 },
    partSource: 'swat',
    primaryColor: '#1f2937',
    secondaryColor: '#64748b'
  },

  // ===== รองเท้า (Shoes — สลับ SkinnedMesh *_Feet จริง!) =====
  shoes_sneakers: {
    id: 'shoes_sneakers',
    nameTh: 'ผ้าใบกันลื่น',
    descTh: 'รองเท้าผ้าใบพื้นยาง ยึดเกาะพื้นปูนเปียกหลังฝนหยุดได้ดี',
    category: 'equipment',
    slot: 'shoes',
    rarity: 'common',
    stats: { moveSpeed: 0.15 },
    partSource: 'casual',
    primaryColor: '#e2e8f0',
    secondaryColor: '#334155'
  },
  shoes_work_boots: {
    id: 'shoes_work_boots',
    nameTh: 'รองเท้าบู๊ตช่างหัวเหล็ก',
    descTh: 'บู๊ตหัวเหล็กทนแรงกระแทก ช่วยส่งน้ำหนักตอนหมุนสะโพกฟาด',
    category: 'equipment',
    slot: 'shoes',
    rarity: 'rare',
    stats: { def: 1, atk: 2, moveSpeed: 0.25 },
    partSource: 'swat',
    primaryColor: '#27201c',
    secondaryColor: '#78716c'
  },
  shoes_runner_night: {
    id: 'shoes_runner_night',
    nameTh: 'รองเท้าวิ่งหน่วยไฟท้าย',
    descTh: 'น้ำหนักเบาพิเศษ เติมกำลังฟื้นไวขึ้นขณะไล่ตามสัญญาณ',
    category: 'equipment',
    slot: 'shoes',
    rarity: 'rare',
    stats: { moveSpeed: 0.45, staminaRegen: 2 },
    partSource: 'punk',
    primaryColor: '#18181b',
    secondaryColor: '#4ade80'
  },

  // ===== กระเป๋า / หลัง (Back — แสดง/ซ่อนและเปลี่ยนสี Backpack 3D จริง!) =====
  back_radio_pack: {
    id: 'back_radio_pack',
    nameTh: 'เป้วิทยุสนาม',
    descTh: 'เป้สะพายบรรจุแบตเตอรี่และเสาอากาศสำรองจากพี่บัว',
    category: 'equipment',
    slot: 'back',
    rarity: 'common',
    stats: { maxHp: 8, staminaRegen: 1 },
    partSource: 'adventurer',
    primaryColor: '#3b4f6b',
    secondaryColor: '#f59e0b',
    hasBackpack: true
  },
  back_signal_pack: {
    id: 'back_signal_pack',
    nameTh: 'เป้เครื่องบันทึกคลื่น (รุ่นปรับแต่ง)',
    descTh: 'ติดตั้งตัวเก็บประจุเสียงช่วยฟื้นกำลังและเสริมความทนทาน',
    category: 'equipment',
    slot: 'back',
    rarity: 'rare',
    stats: { maxHp: 15, staminaRegen: 2.5, def: 1 },
    partSource: 'adventurer',
    primaryColor: '#1e3a5f',
    secondaryColor: '#38bdf8',
    hasBackpack: true
  },

  // ===== วัตถุดิบ & ไอเทมภารกิจ =====
  scrap_metal: {
    id: 'scrap_metal',
    nameTh: 'เศษโลหะ',
    descTh: 'ชิ้นส่วนเหล็กจากเงาค้าง สะสมครบ 5 ชิ้นให้ลุงเมฆเสริมกระบองครั้งแรกได้แน่นอน',
    category: 'material',
    rarity: 'common'
  },
  boss_tape: {
    id: 'boss_tape',
    nameTh: 'ตลับเทปสถานีร้าง 22.17',
    descTh: 'ตลับเทปแม่เหล็กที่ตกจากนายสถานีเที่ยวสุดท้าย นำกลับไปให้พี่บัวเปิดฟังที่ลานวิทยุ',
    category: 'quest',
    rarity: 'epic'
  }
};

export function getItemDef(itemId: string): ItemDef | undefined {
  return ITEM_CATALOG[itemId];
}
