// ข้อมูลแผนที่ Isometric และฟังก์ชันแปลงพิกัดโลก 2D <-> พิกัด Isometric 2:1
// ไฟล์นี้เป็นข้อมูลและคณิตศาสตร์ล้วน แยกออกจากชั้นเรนเดอร์อย่างสมบูรณ์
(function (root) {
  'use strict';

  function deepFreeze(obj) {
    if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
      Object.freeze(obj);
      Object.keys(obj).forEach(function (key) {
        deepFreeze(obj[key]);
      });
    }
    return obj;
  }

  // แปลงพิกัดโลก 2D (wx, wy) เป็นพิกัดวาดภาพ 2:1 Isometric (x, y)
  function worldToIso(wx, wy, config) {
    const sx = config && typeof config.ISO_SCALE_X === 'number' ? config.ISO_SCALE_X : 0.85;
    const sy = config && typeof config.ISO_SCALE_Y === 'number' ? config.ISO_SCALE_Y : 0.425;
    return {
      x: (wx - wy) * sx,
      y: (wx + wy) * sy
    };
  }

  // แปลงพิกัดภาพ 2:1 Isometric (ix, iy) กลับเป็นพิกัดโลก 2D (x, y)
  function isoToWorld(ix, iy, config) {
    const sx = config && typeof config.ISO_SCALE_X === 'number' ? config.ISO_SCALE_X : 0.85;
    const sy = config && typeof config.ISO_SCALE_Y === 'number' ? config.ISO_SCALE_Y : 0.425;
    const diff = ix / sx;
    const sum = iy / sy;
    return {
      x: (sum + diff) * 0.5,
      y: (sum - diff) * 0.5
    };
  }

  // ข้อมูลแผนที่ทั้งหมด (Phase 1 ใช้ map01 — ย่านวิทยาเขตกลางสมมาตร 4 มุม)
  const MAPS = deepFreeze({
    map01: {
      id: 'map01',
      name: 'ย่านวิทยาเขตกลาง',
      worldSize: 1600,
      // 9 โซนสมมาตร 4 มุม: ฐานโรงเรียน 4 แห่ง, ห้องพยาบาล 2, เศรษฐกิจ 2, สนามฟุตบอลกลาง 1
      zones: [
        {
          id: 0,
          name: 'โรงเรียนสายฟ้า',
          type: 'school',
          x: 190,
          y: 1410,
          initialOwner: 0,
          assetKey: 'school_red',
          spawnOffsetX: 95,
          spawnOffsetY: -95
        },
        {
          id: 1,
          name: 'โรงเรียนเหล็ก',
          type: 'school',
          x: 190,
          y: 190,
          initialOwner: 1,
          assetKey: 'school_blue',
          spawnOffsetX: 95,
          spawnOffsetY: 95
        },
        {
          id: 2,
          name: 'โรงเรียนดอกไม้',
          type: 'school',
          x: 1410,
          y: 190,
          initialOwner: 2,
          assetKey: 'school_green',
          spawnOffsetX: -95,
          spawnOffsetY: 95
        },
        {
          id: 3,
          name: 'โรงเรียนปัญญา',
          type: 'school',
          x: 1410,
          y: 1410,
          initialOwner: 3,
          assetKey: 'school_yellow',
          spawnOffsetX: -95,
          spawnOffsetY: -95
        },
        {
          id: 4,
          name: 'ห้องพยาบาลเหนือ',
          type: 'heal',
          x: 190,
          y: 800,
          initialOwner: null,
          assetKey: 'infirmary'
        },
        {
          id: 5,
          name: 'ห้องพยาบาลใต้',
          type: 'heal',
          x: 1410,
          y: 800,
          initialOwner: null,
          assetKey: 'infirmary'
        },
        {
          id: 6,
          name: 'โรงอาหาร',
          type: 'economy',
          x: 800,
          y: 190,
          initialOwner: null,
          assetKey: 'cafeteria'
        },
        {
          id: 7,
          name: 'ร้านสหกรณ์',
          type: 'economy',
          x: 800,
          y: 1410,
          initialOwner: null,
          assetKey: 'shop_zone'
        },
        {
          id: 8,
          name: 'สนามฟุตบอลกลาง',
          type: 'center',
          x: 800,
          y: 800,
          initialOwner: null,
          assetKey: 'football_field'
        }
      ],
      // คู่พิกัดถนนเชื่อมโซนรอบนอกและกากบาทเข้าสู่สนามฟุตบอลกลาง
      roads: [
        // ถนนวงแหวนรอบนอก
        { from: { x: 190, y: 1410 }, to: { x: 190, y: 800 }, width: 58 },
        { from: { x: 190, y: 800 }, to: { x: 190, y: 190 }, width: 58 },
        { from: { x: 190, y: 190 }, to: { x: 800, y: 190 }, width: 58 },
        { from: { x: 800, y: 190 }, to: { x: 1410, y: 190 }, width: 58 },
        { from: { x: 1410, y: 190 }, to: { x: 1410, y: 800 }, width: 58 },
        { from: { x: 1410, y: 800 }, to: { x: 1410, y: 1410 }, width: 58 },
        { from: { x: 1410, y: 1410 }, to: { x: 800, y: 1410 }, width: 58 },
        { from: { x: 800, y: 1410 }, to: { x: 190, y: 1410 }, width: 58 },
        // ถนนแกนกลางเชื่อมเข้าสู่สนามฟุตบอล
        { from: { x: 190, y: 800 }, to: { x: 800, y: 800 }, width: 52 },
        { from: { x: 1410, y: 800 }, to: { x: 800, y: 800 }, width: 52 },
        { from: { x: 800, y: 190 }, to: { x: 800, y: 800 }, width: 52 },
        { from: { x: 800, y: 1410 }, to: { x: 800, y: 800 }, width: 52 }
      ],
      // พิกัดต้นไม้ประดับสมมาตร 4 จตุภาค วางนอกเส้นถนนและห่างจากอาคารทุกแห่ง > 140px
      trees: [
        // กลุ่มจตุภาคบน-ซ้าย
        { x: 460, y: 380, scale: 1.0 },
        { x: 560, y: 520, scale: 0.92 },
        { x: 370, y: 560, scale: 1.05 },
        { x: 95, y: 495, scale: 0.9 },
        { x: 495, y: 95, scale: 0.9 },
        // กลุ่มจตุภาคบน-ขวา
        { x: 1140, y: 380, scale: 1.0 },
        { x: 1040, y: 520, scale: 0.92 },
        { x: 1230, y: 560, scale: 1.05 },
        { x: 1505, y: 495, scale: 0.9 },
        { x: 1105, y: 95, scale: 0.9 },
        // กลุ่มจตุภาคล่าง-ซ้าย
        { x: 460, y: 1220, scale: 1.0 },
        { x: 560, y: 1080, scale: 0.92 },
        { x: 370, y: 1040, scale: 1.05 },
        { x: 95, y: 1105, scale: 0.9 },
        { x: 495, y: 1505, scale: 0.9 },
        // กลุ่มจตุภาคล่าง-ขวา
        { x: 1140, y: 1220, scale: 1.0 },
        { x: 1040, y: 1080, scale: 0.92 },
        { x: 1230, y: 1040, scale: 1.05 },
        { x: 1505, y: 1105, scale: 0.9 },
        { x: 1105, y: 1505, scale: 0.9 }
      ]
    }
  });

  const api = deepFreeze({
    MAPS: MAPS,
    worldToIso: worldToIso,
    isoToWorld: isoToWorld
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.SchoolClashMaps = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
