// ข้อมูลผังโซน 3D (ลานฝึกหน้าโรงเรียน, ห้องเรียน 2/1, โถงชั้นสอง)
// ใช้พิกัด 3D (x ซ้าย-ขวา, z หลัง-หน้า) + Capsule/Circle Collider + Door Hysteresis
// ชั้นตรรกะล้วน: ห้ามอ้างอิง THREE / Phaser และห้ามใช้ Math.random()
(function (root) {
  'use strict';

  const ZONES = Object.freeze({
    // โซน Phase 0: ลานฝึกหน้าโรงเรียน (30 × 24 ช่อง) — สไตล์ RAN Online คลาสสิก
    training_yard: Object.freeze({
      id: 'training_yard',
      name: 'ลานฝึกหน้าโรงเรียน',
      shortName: 'ลานฝึก',
      theme: 'outdoor',
      width: 30,
      depth: 24,
      bounds: Object.freeze({ minX: -15, maxX: 15, minZ: -12, maxZ: 12 }),
      defaultSpawn: Object.freeze({ x: 0, z: 4.0, facing: Math.PI }),
      safeRespawn: Object.freeze({ x: 0, z: 4.0, facing: Math.PI }),
      // สิ่งกีดขวางแบบกล่อง AABB ที่ผู้เล่นจะไถลหลุดขอบแบบ Circle-vs-AABB Slide
      colliders: Object.freeze([
        Object.freeze({ id: 'school_bus', kind: 'bus', label: 'รถบัสโรงเรียน', minX: -12.6, maxX: -4.2, minZ: 7.3, maxZ: 10.6, height: 3.1 }),
        Object.freeze({ id: 'gate_pillar', kind: 'pillar', label: 'เสาหินโรงเรียน', minX: 6.6, maxX: 8.8, minZ: -10.8, maxZ: -8.6, height: 4.8 }),
        Object.freeze({ id: 'planter_left', kind: 'planter', label: 'แปลงต้นไม้ซ้าย', minX: -13.4, maxX: -10.2, minZ: -9.8, maxZ: -7.4, height: 1.0 })
      ]),
      // ประตูเชื่อมโซน (จุดเกิดปลายทางห่างจาก triggerRect >= 2.0 ช่อง กันเด้งซ้ำ)
      doors: Object.freeze([
        Object.freeze({
          id: 'yard_to_class21',
          label: 'เข้าอาคาร → ห้องเรียน 2/1',
          triggerRect: Object.freeze({ minX: 10.2, maxX: 13.8, minZ: -11.9, maxZ: -9.8 }),
          targetZone: 'classroom_2_1',
          spawnPoint: Object.freeze({ x: -8.4, z: 0.0 }),
          spawnFacing: Math.PI / 2,
          cameraYaw: -Math.PI / 2
        })
      ]),
      // จุดเกิดหุ่นไม้ฝึก Wood Doll 5 ตัว
      spawns: Object.freeze([
        Object.freeze({ id: 'doll_1', enemyType: 'wood_doll', x: -6.2, z: -2.4 }),
        Object.freeze({ id: 'doll_2', enemyType: 'wood_doll', x: -2.2, z: -3.6 }),
        Object.freeze({ id: 'doll_3', enemyType: 'wood_doll', x: 2.2, z: -2.4 }),
        Object.freeze({ id: 'doll_4', enemyType: 'wood_doll', x: 6.2, z: -3.4 }),
        Object.freeze({ id: 'doll_5', enemyType: 'wood_doll', x: 0.4, z: 0.8 })
      ])
    }),

    // โซน Phase 1A: ห้องเรียน 2/1 (22 × 14 ช่อง)
    // โต๊ะแบ่ง 2 เกาะ (ทางกลาง 4.2 ช่อง >= 4, ทางอ้อมบน-ล่าง 2.6 ช่อง >= 2.5) + ลานสู้ขวา 10×14 + ผนังหน้า Cutaway
    classroom_2_1: Object.freeze({
      id: 'classroom_2_1',
      name: 'ห้องเรียน 2/1',
      shortName: 'ห้อง 2/1',
      theme: 'classroom',
      width: 22,
      depth: 14,
      bounds: Object.freeze({ minX: -11, maxX: 11, minZ: -7, maxZ: 7 }),
      defaultSpawn: Object.freeze({ x: -8.4, z: 0.0, facing: Math.PI / 2 }),
      safeRespawn: Object.freeze({ x: -8.4, z: 0.0, facing: Math.PI / 2 }),
      colliders: Object.freeze([
        Object.freeze({ id: 'teacher_desk', kind: 'teacher_desk', label: 'โต๊ะครู', minX: -10.4, maxX: -9.3, minZ: -1.6, maxZ: 1.6, height: 1.05 }),
        Object.freeze({ id: 'desk_island_top', kind: 'desk_island', label: 'กลุ่มโต๊ะเรียนฝั่งบน', minX: -5.6, maxX: 0.4, minZ: -4.4, maxZ: -2.1, height: 0.92 }),
        Object.freeze({ id: 'desk_island_bottom', kind: 'desk_island', label: 'กลุ่มโต๊ะเรียนฝั่งล่าง', minX: -5.6, maxX: 0.4, minZ: 2.1, maxZ: 4.4, height: 0.92 })
      ]),
      doors: Object.freeze([
        Object.freeze({
          id: 'class21_to_hallway',
          label: 'ประตู 2/1 → โถงชั้นสอง',
          // ผนังหลัง-ขวา เห็นตัวละคร + มอนสเตอร์ + ประตูในเฟรมเดียว
          triggerRect: Object.freeze({ minX: 7.4, maxX: 10.2, minZ: -6.9, maxZ: -5.3 }),
          targetZone: 'hallway_2f',
          spawnPoint: Object.freeze({ x: -8.2, z: 0.0 }),
          spawnFacing: Math.PI / 2,
          cameraYaw: -Math.PI / 2
        }),
        Object.freeze({
          id: 'class21_to_yard',
          label: 'กลับลานฝึกหน้าโรงเรียน',
          triggerRect: Object.freeze({ minX: -10.6, maxX: -7.8, minZ: -6.9, maxZ: -5.3 }),
          targetZone: 'training_yard',
          spawnPoint: Object.freeze({ x: 12.0, z: -7.3 }),
          spawnFacing: 0,
          cameraYaw: 0
        })
      ]),
      spawns: Object.freeze([
        Object.freeze({ id: 'c21_senior_1', enemyType: 'senior_bully', x: 6.2, z: -0.4 }),
        Object.freeze({ id: 'c21_punk_1', enemyType: 'junior_punk', x: 4.0, z: 3.4 })
      ])
    }),

    // โซน Phase 1B: โถงชั้นสอง (24 × 12 ช่อง) + เวิ้งม้านั่งนัดปาร์ตี้ด้านหลัง (ไม่ถูกจอยมือถือบัง)
    hallway_2f: Object.freeze({
      id: 'hallway_2f',
      name: 'โถงชั้นสอง (จุดนัดปาร์ตี้)',
      shortName: 'โถงชั้น 2',
      theme: 'hallway',
      width: 24,
      depth: 12,
      bounds: Object.freeze({ minX: -12, maxX: 12, minZ: -6, maxZ: 6 }),
      defaultSpawn: Object.freeze({ x: -8.2, z: 0.0, facing: Math.PI / 2 }),
      safeRespawn: Object.freeze({ x: 0.5, z: -2.4, facing: 0 }),
      // เวิ้งม้านั่งนัดเพื่อนอยู่ชิดผนังหลังช่วง x=[-2.5..3.5] พ้นทางเดินหลัก z=[-1.5..4.5]
      partyAlcove: Object.freeze({ minX: -2.8, maxX: 3.8, minZ: -5.8, maxZ: -3.2 }),
      colliders: Object.freeze([
        Object.freeze({ id: 'party_bench_1', kind: 'bench', label: 'ม้านั่งนัดปาร์ตี้ซ้าย', minX: -2.2, maxX: 0.1, minZ: -5.7, maxZ: -4.8, height: 0.72 }),
        Object.freeze({ id: 'party_bench_2', kind: 'bench', label: 'ม้านั่งนัดปาร์ตี้ขวา', minX: 1.0, maxX: 3.3, minZ: -5.7, maxZ: -4.8, height: 0.72 }),
        Object.freeze({ id: 'locker_bank_right', kind: 'locker', label: 'ตู้ล็อกเกอร์โถง', minX: 5.5, maxX: 8.6, minZ: -5.9, maxZ: -4.9, height: 2.0 })
      ]),
      doors: Object.freeze([
        Object.freeze({
          id: 'hallway_to_class21',
          label: 'เข้าห้องเรียน 2/1',
          triggerRect: Object.freeze({ minX: -9.8, maxX: -6.8, minZ: -5.9, maxZ: -4.4 }),
          targetZone: 'classroom_2_1',
          spawnPoint: Object.freeze({ x: 8.6, z: -2.6 }),
          spawnFacing: 0,
          cameraYaw: 0
        }),
        Object.freeze({
          id: 'hallway_to_science_preview',
          label: 'ประตูห้องวิทย์ (Boss Co-op · Phase 3)',
          triggerRect: Object.freeze({ minX: 10.4, maxX: 11.9, minZ: -3.4, maxZ: -0.6 }),
          targetZone: null,
          lockedMessage: '🧪 ห้องวิทย์ (ด่านบอสปาร์ตี้ 2–4 คน) พร้อมเปิดใน Phase 3 ครับ!'
        }),
        Object.freeze({
          id: 'hallway_to_stadium_preview',
          label: 'ทางไปสนามกีฬา (PvP 1v1 · Phase 4)',
          triggerRect: Object.freeze({ minX: 10.4, maxX: 11.9, minZ: 1.2, maxZ: 4.0 }),
          targetZone: null,
          lockedMessage: '🏟️ สนามกีฬา (ประลอง PvP 1v1 ค่าพลังมาตรฐาน) พร้อมเปิดใน Phase 4 ครับ!'
        })
      ]),
      spawns: Object.freeze([
        Object.freeze({ id: 'hall_punk_1', enemyType: 'junior_punk', x: 6.4, z: 1.2 })
      ])
    })
  });

  const ZONE_ORDER = Object.freeze(['training_yard', 'classroom_2_1', 'hallway_2f']);

  function getZone(zoneId) {
    return ZONES[zoneId] || ZONES.training_yard;
  }

  function pointInRect(x, z, rect) {
    return x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ;
  }

  // ระยะสั้นสุดจากจุด (x, z) ไปยังกรอบสี่เหลี่ยม rect (ใช้ตรวจเกณฑ์ Door Hysteresis >= 1.8 ช่อง)
  function distancePointToRect(x, z, rect) {
    const cx = Math.max(rect.minX, Math.min(rect.maxX, x));
    const cz = Math.max(rect.minZ, Math.min(rect.maxZ, z));
    return Math.hypot(x - cx, z - cz);
  }

  // ตรวจและแก้การชนแบบ Circle-vs-AABB พร้อม Slide-along-wall (ไม่ติดมุมโต๊ะเวลาเดินเฉียง)
  function resolveCircleBoundsAndColliders(x, z, radius, zone) {
    let rx = x;
    let rz = z;
    const b = zone.bounds;

    // วน 2 รอบเพื่อรองรับการเบียด 2 กล่องหรือมุมห้องพร้อมกันอย่างนุ่มนวล
    for (let iter = 0; iter < 2; iter++) {
      // ชนขอบผนังห้อง
      if (rx < b.minX + radius) rx = b.minX + radius;
      if (rx > b.maxX - radius) rx = b.maxX - radius;
      if (rz < b.minZ + radius) rz = b.minZ + radius;
      if (rz > b.maxZ - radius) rz = b.maxZ - radius;

      const colliders = zone.colliders || [];
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        const closestX = Math.max(c.minX, Math.min(c.maxX, rx));
        const closestZ = Math.max(c.minZ, Math.min(c.maxZ, rz));
        const dx = rx - closestX;
        const dz = rz - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < radius * radius) {
          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            const push = radius - dist;
            rx += (dx / dist) * push;
            rz += (dz / dist) * push;
          } else {
            // กรณีศูนย์กลางหลุดเข้าไปในกล่อง ให้ดันออกทางด้านที่ตื้นที่สุด
            const penLeft = Math.abs(rx - c.minX);
            const penRight = Math.abs(c.maxX - rx);
            const penTop = Math.abs(rz - c.minZ);
            const penBottom = Math.abs(c.maxZ - rz);
            const minPen = Math.min(penLeft, penRight, penTop, penBottom);
            if (minPen === penLeft) rx = c.minX - radius;
            else if (minPen === penRight) rx = c.maxX + radius;
            else if (minPen === penTop) rz = c.minZ - radius;
            else rz = c.maxZ + radius;
          }
        }
      }
    }

    // ย้ำขอบห้องรอบสุดท้ายหลังดันออกจากสิ่งกีดขวาง
    rx = Math.max(b.minX + radius, Math.min(b.maxX - radius, rx));
    rz = Math.max(b.minZ + radius, Math.min(b.maxZ - radius, rz));

    return { x: rx, z: rz };
  }

  const api = Object.freeze({
    ZONES: ZONES,
    ZONE_ORDER: ZONE_ORDER,
    getZone: getZone,
    pointInRect: pointInRect,
    distancePointToRect: distancePointToRect,
    resolveCircleBoundsAndColliders: resolveCircleBoundsAndColliders
  });

  root.SchoolClashRpgMaps = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
