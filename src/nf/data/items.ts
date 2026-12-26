// คลังไอเทม อุปกรณ์สวมใส่ 6 ช่อง (4 อาวุธ + เสื้อ/กางเกง/รองเท้า/กระเป๋าหลัง 3D จริง + ชุด 3 กลุ่มอาสา + ชุดท่าเรือ)
// รองรับ customModelUrl เพื่อโยนไฟล์ .glb จาก Tripo3D เข้า public/assets/models/custom/ ได้ทันที

import type { FactionId, ItemDef, WeaponKind } from '../types';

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
  top_relay_champ: {
    id: 'top_relay_champ', nameTh: 'เสื้อทีมส่งสัญญาณ',
    descTh: 'ที่ระลึกสำหรับทีมผู้ชนะศึกส่งสัญญาณกลับบ้าน',
    category: 'equipment', slot: 'top', rarity: 'epic', partSource: 'swat',
    primaryColor: '#133249', secondaryColor: '#25e9ea', accentColor: '#ffcc53'
  },
  // ===== อาวุธครบ 4 สาย (เปลี่ยนแล้วท่าโจมตี สกิล 1–4 และโมเดล 3D ในมือเปลี่ยนทันที!) =====
  weapon_baton_base: {
    id: 'weapon_baton_base',
    nameTh: 'กระบองพับคู่มาตรฐาน',
    descTh: 'สายประชิดและจัดตำแหน่ง — คอมโบ 3 จังหวะ · ตัดจังหวะ · กวาดปากซอย · รับแล้วคืน · ปิดวง',
    category: 'equipment',
    slot: 'weapon',
    weaponKind: 'baton',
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
    weaponKind: 'baton',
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
    weaponKind: 'baton',
    rarity: 'epic',
    stats: { atk: 11, staminaRegen: 2 },
    weaponGlowHex: 0xfbbf24,
    weaponTier: 2
  },
  weapon_rail_spike: {
    id: 'weapon_rail_spike',
    nameTh: 'เครื่องยิงหมุดแม่เหล็ก',
    descTh: 'สายระยะไกล 12m — ยิงทะลุแนว · หมุดหน่วง · เจาะแนว 5 ตัว · สายสะดุด · ถอนหมุด',
    category: 'equipment',
    slot: 'weapon',
    weaponKind: 'railgun',
    rarity: 'rare',
    stats: { atk: 3, moveSpeed: 0.15 },
    weaponGlowHex: 0x38bdf8,
    weaponTier: 1
  },
  weapon_wheel_shield: {
    id: 'weapon_wheel_shield',
    nameTh: 'โล่ล้อเหล็ก',
    descTh: 'สายแนวหน้าคุ้มกัน — กระแทกพื้น 2.5m · เบียดทาง · ตั้งแนว · เรียกสายตา · ป้อมเคลื่อนที่',
    category: 'equipment',
    slot: 'weapon',
    weaponKind: 'shield',
    rarity: 'rare',
    stats: { def: 3, maxHp: 22 },
    weaponGlowHex: 0xf97316,
    weaponTier: 1
  },
  weapon_tuning_fork: {
    id: 'weapon_tuning_fork',
    nameTh: 'ส้อมเสียงยาว',
    descTh: 'สายสนับสนุนและควบคุม — วงคลื่น 9m · ปรับคลื่นฮีลทีม · ตัดสัญญาณ · เสียงต่ำ · ประสานโล่',
    category: 'equipment',
    slot: 'weapon',
    weaponKind: 'tuning_fork',
    rarity: 'rare',
    stats: { staminaRegen: 3, maxHp: 10 },
    weaponGlowHex: 0x4ade80,
    weaponTier: 1
  },

  // ===== เสื้อ (Top — สลับ SkinnedMesh *_Body 3D จริง!) =====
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
  top_bridge_elite: {
    id: 'top_bridge_elite',
    nameTh: 'ชุดเกราะหัวหน้าช่างสะพาน',
    descTh: 'ชุดกันกระแทกสีส้ม-เหล็กประจำทีมปะทะใต้ทางรถไฟ',
    category: 'equipment',
    slot: 'top',
    rarity: 'epic',
    stats: { def: 4, maxHp: 26, atk: 2 },
    partSource: 'swat',
    primaryColor: '#7c2d12',
    secondaryColor: '#fb923c',
    accentColor: '#facc15'
  },
  top_archivist_coat: {
    id: 'top_archivist_coat',
    nameTh: 'เสื้อโค้ตนักจดเสียงท่าเรือ',
    descTh: 'เสื้อคลุมกันลมทะเลสีน้ำเงินครามพร้อมสายคล้องเครื่องบันทึก',
    category: 'equipment',
    slot: 'top',
    rarity: 'epic',
    stats: { maxHp: 22, staminaRegen: 2.5, def: 2 },
    partSource: 'adventurer',
    primaryColor: '#0f2942',
    secondaryColor: '#38bdf8',
    accentColor: '#e0f2fe'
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
  bottom_pier_waders: {
    id: 'bottom_pier_waders',
    nameTh: 'กางเกงกันน้ำท่าเรือศิลาเวหา',
    descTh: 'กางเกงกันน้ำเค็มของทีมท่าเรือ ลุยสะพานเปียกได้อย่างมั่นคง',
    category: 'equipment',
    slot: 'bottom',
    rarity: 'epic',
    stats: { def: 3, maxHp: 20, moveSpeed: 0.25 },
    partSource: 'adventurer',
    primaryColor: '#152938',
    secondaryColor: '#38bdf8'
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
  back_coil_pack: {
    id: 'back_coil_pack',
    nameTh: 'ถังคอยล์แม่เหล็กท่าเรือ',
    descTh: 'ชุดแบตเสริมพลังอาวุธคลื่นและหมุดแม่เหล็กจากโกดังท่าเรือ',
    category: 'equipment',
    slot: 'back',
    rarity: 'epic',
    stats: { maxHp: 18, atk: 3, staminaRegen: 3 },
    partSource: 'adventurer',
    primaryColor: '#27272a',
    secondaryColor: '#4ade80',
    hasBackpack: true
  },

  // ===== ยาฟื้นพลัง & ตำราเรียนสกิล (Consumables & Skill Books) =====
  potion_hp_sm: {
    id: 'potion_hp_sm',
    nameTh: 'น้ำเกลือแร่ฟื้นพลัง',
    descTh: 'กดใช้ [R] ฟื้นฟู +55 HP ทันที (คูลดาวน์ 1.5 วิ)',
    category: 'consumable',
    rarity: 'common',
    price: 35,
    sellPrice: 15,
    healHp: 55
  },
  potion_hp_lg: {
    id: 'potion_hp_lg',
    nameTh: 'เซรุ่มคลื่นเข้มข้น',
    descTh: 'กดใช้ [R] ฟื้นฟู +160 HP ทันที เหมาะกับท่าเรือและชานชาลา',
    category: 'consumable',
    rarity: 'rare',
    price: 95,
    sellPrice: 45,
    healHp: 160
  },
  potion_stamina: {
    id: 'potion_stamina',
    nameTh: 'กาแฟเย็นสถานี',
    descTh: 'กดใช้ [T] เติมกำลัง +55 ST ทันทีสำหรับรัวสกิลและพุ่งหลบ',
    category: 'consumable',
    rarity: 'common',
    price: 30,
    sellPrice: 12,
    restoreStamina: 55
  },
  potion_elixir: {
    id: 'potion_elixir',
    nameTh: 'ชุดปฐมพยาบาลภาคสนาม',
    descTh: 'ฟื้นฟูทั้ง +120 HP และ +60 กำลังพร้อมกันในครั้งเดียว',
    category: 'consumable',
    rarity: 'epic',
    price: 130,
    sellPrice: 60,
    healHp: 120,
    restoreStamina: 60
  },
  book_crit_focus: {
    id: 'book_crit_focus',
    nameTh: 'ตำราจุดตายคลื่น',
    descTh: 'เรียนถาวร: โอกาสคริติคอล +7% และความแรงคริติคอล +15%',
    category: 'book',
    rarity: 'epic',
    price: 280,
    sellPrice: 120,
    bookBonusTh: 'คริ +7% · แรงคริ +15%'
  },
  book_evasion_step: {
    id: 'book_evasion_step',
    nameTh: 'ตำราก้าวเงาหลบหลีก',
    descTh: 'เรียนถาวร: หลบหลีก +12 และความแม่นยำ +10',
    category: 'book',
    rarity: 'epic',
    price: 280,
    sellPrice: 120,
    bookBonusTh: 'หลบหลีก +12 · แม่นยำ +10'
  },
  book_wave_mastery: {
    id: 'book_wave_mastery',
    nameTh: 'ตำราขยายคลื่นสกิล',
    descTh: 'เรียนถาวร: พลังสกิล +14 และกำลังสูงสุด +20',
    category: 'book',
    rarity: 'epic',
    price: 320,
    sellPrice: 140,
    bookBonusTh: 'พลังสกิล +14 · กำลัง +20'
  },
  book_iron_guard: {
    id: 'book_iron_guard',
    nameTh: 'ตำราเกราะเหล็กกล้า',
    descTh: 'เรียนถาวร: ป้องกัน +8 และพลังชีวิตสูงสุด +90',
    category: 'book',
    rarity: 'epic',
    price: 320,
    sellPrice: 140,
    bookBonusTh: 'ป้องกัน +8 · HP +90'
  },

  // ===== วัตถุดิบ & ไอเทมภารกิจ =====
  signal_core: {
    id: 'signal_core', nameTh: 'แกนสัญญาณ', category: 'material', rarity: 'rare',
    price: 120, sellPrice: 45,
    descTh: 'เก็บจากศัตรูเกราะหนัก บอส และผู้เฝ้าชานชาลา ใช้ร่วมกับเศษโลหะที่เมนู I'
  },
  scrap_metal: {
    id: 'scrap_metal',
    nameTh: 'เศษโลหะ',
    descTh: 'ชิ้นส่วนเหล็กจากเงาค้าง สะสมครบ 5 ชิ้นให้ลุงเมฆเสริมกระบองครั้งแรกได้แน่นอน',
    category: 'material',
    rarity: 'common',
    price: 25,
    sellPrice: 10
  },
  boss_tape: {
    id: 'boss_tape',
    nameTh: 'ตลับเทปสถานีร้าง 22.17',
    descTh: 'ตลับเทปแม่เหล็กที่ตกจากนายสถานีเที่ยวสุดท้าย นำกลับไปให้พี่บัวเปิดฟังที่ลานวิทยุ',
    category: 'quest',
    rarity: 'epic'
  }
};

export const SHOP_ITEM_IDS: readonly string[] = [
  'potion_hp_sm',
  'potion_stamina',
  'potion_hp_lg',
  'potion_elixir',
  'signal_core',
  'book_crit_focus',
  'book_evasion_step',
  'book_wave_mastery',
  'book_iron_guard',
  'shoes_work_boots',
  'top_bridge_elite',
  'bottom_pier_waders',
  'back_signal_pack'
];

export function getItemBuyPrice(itemId: string): number {
  const def = ITEM_CATALOG[itemId];
  if (!def) return 0;
  if (typeof def.price === 'number') return def.price;
  if (def.category === 'equipment') return def.rarity === 'epic' ? 420 : def.rarity === 'rare' ? 220 : 90;
  return 0;
}

export function getItemSellPrice(itemId: string): number {
  const def = ITEM_CATALOG[itemId];
  if (!def || def.category === 'quest') return 0;
  if (typeof def.sellPrice === 'number') return def.sellPrice;
  return Math.max(8, Math.floor(getItemBuyPrice(itemId) * 0.45));
}

export function getItemDef(itemId: string): ItemDef | undefined {
  return ITEM_CATALOG[itemId];
}

export function getWeaponKindFromItem(itemId: string): WeaponKind {
  return ITEM_CATALOG[itemId]?.weaponKind ?? 'baton';
}
