// ค่าตั้งต้นและตัวเลขสมดุลทั้งหมดของเกม ศึกโรงเรียน (School Clash)
// ไฟล์นี้เป็นข้อมูลล้วน แยกออกจากชั้นเรนเดอร์และใช้ตัวเลขคงที่ทั้งหมด
(function (root) {
  'use strict';

  // ฟังก์ชันแช่แข็งอ็อบเจกต์แบบลึกเพื่อป้องกันการแก้ไขค่า Config ระหว่างรันเกม
  function deepFreeze(obj) {
    if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
      Object.freeze(obj);
      Object.keys(obj).forEach(function (key) {
        deepFreeze(obj[key]);
      });
    }
    return obj;
  }

  const CONFIG = deepFreeze({
    // ขนาดหน้าจอมาตรฐานแนวนอน (Landscape 1280x720)
    GAME_WIDTH: 1280,
    GAME_HEIGHT: 720,

    // ขอบเขตพิกัดโลก 2 มิติในตรรกะเกม (1600x1600)
    WORLD_SIZE: 1600,
    WORLD_MARGIN: 60,

    // อัตราส่วนแปลงพิกัดโลก 2D เป็นมุมมอง 2:1 Isometric
    ISO_SCALE_X: 0.85,
    ISO_SCALE_Y: 0.425,

    // เวลามาตรฐานต่อแมตช์ (10 นาที = 600 วินาที) และเวลาต่อรอบตรรกะ (20 Hz)
    MATCH_DURATION: 600,
    FIXED_DT: 0.05,

    // เงินเริ่มต้นของแต่ละโรงเรียน
    STARTING_CASH: 120,

    // พารามิเตอร์กล้องและการซูม
    CAMERA: {
      minZoom: 0.65,
      maxZoom: 1.4,
      defaultZoom: 1.0,
      panSpeed: 560
    },

    // ลำดับโรงเรียนมาตรฐานประจำช่อง Slot 0-3
    SCHOOL_ORDER: ['lightning', 'iron', 'flower', 'wisdom'],

    // ข้อมูลโรงเรียนทั้ง 4 แห่ง พร้อมหัวโจก ความสามารถติดตัว และสกิลกดใช้
    SCHOOLS: {
      lightning: {
        id: 'lightning',
        name: 'โรงเรียนสายฟ้า',
        shortName: 'สายฟ้า',
        emoji: '⚡',
        color: '#E74C3C',
        colorHex: 0xE74C3C,
        colorKey: 'red',
        leaderName: 'พี่เสือ',
        buildingAsset: 'school_red',
        studentAsset: 'student_red',
        leaderAsset: 'leader_red',
        passiveDescription: 'ทุกโรงเรียนเริ่มด้วยค่าพลังเดียวกัน',
        passive: {},
        skill: {
          id: 'speedFury',
          name: 'พุ่งชนสายฟ้า',
          description: 'ยูนิตฝ่ายเราในรัศมีตีไว +40% และเดินเร็ว +20% นาน 5 วิ',
          cooldown: 20,
          radius: 240,
          duration: 5,
          atkSpeedMult: 1.4,
          moveSpeedMult: 1.2
        }
      },
      iron: {
        id: 'iron',
        name: 'โรงเรียนเหล็ก',
        shortName: 'เหล็ก',
        emoji: '🛡',
        color: '#3498DB',
        colorHex: 0x3498DB,
        colorKey: 'blue',
        leaderName: 'พี่สิงห์',
        buildingAsset: 'school_blue',
        studentAsset: 'student_blue',
        leaderAsset: 'leader_blue',
        passiveDescription: 'ทุกโรงเรียนเริ่มด้วยค่าพลังเดียวกัน',
        passive: {},
        skill: {
          id: 'ironGuard',
          name: 'ตั้งการ์ดเหล็ก',
          description: 'ยูนิตฝ่ายเราในรัศมีลดดาเมจที่ได้รับ 40% นาน 5 วิ',
          cooldown: 20,
          radius: 240,
          duration: 5,
          damageReduce: 0.4
        }
      },
      flower: {
        id: 'flower',
        name: 'โรงเรียนดอกไม้',
        shortName: 'ดอกไม้',
        emoji: '🌸',
        color: '#2ECC71',
        colorHex: 0x2ECC71,
        colorKey: 'green',
        leaderName: 'พี่ซากุระ',
        buildingAsset: 'school_green',
        studentAsset: 'student_green',
        leaderAsset: 'leader_green',
        passiveDescription: 'ทุกโรงเรียนเริ่มด้วยค่าพลังเดียวกัน',
        passive: {},
        skill: {
          id: 'rallyHeal',
          name: 'ปลุกใจ',
          description: 'ฟื้นเลือด +40 HP ทันทีให้ยูนิตฝ่ายเราในรัศมี',
          cooldown: 20,
          radius: 240,
          duration: 0,
          healAmount: 40
        }
      },
      wisdom: {
        id: 'wisdom',
        name: 'โรงเรียนปัญญา',
        shortName: 'ปัญญา',
        emoji: '📘',
        color: '#F1C40F',
        colorHex: 0xF1C40F,
        colorKey: 'yellow',
        leaderName: 'พี่ปราชญ์',
        buildingAsset: 'school_yellow',
        studentAsset: 'student_yellow',
        leaderAsset: 'leader_yellow',
        passiveDescription: 'ทุกโรงเรียนเริ่มด้วยค่าพลังเดียวกัน',
        passive: {},
        skill: {
          id: 'battleCry',
          name: 'สั่งระดมพล',
          description: 'ยูนิตฝ่ายเราในรัศมีตีแรง +30% นาน 6 วิ',
          cooldown: 20,
          radius: 240,
          duration: 6,
          atkMult: 1.3
        }
      }
    },

    // ค่าพลังพื้นฐานของยูนิตทั้ง 2 ประเภท (เท่าเทียมกันทั้งหมดตอนเริ่มเกมและไม่มีอาวุธ/เกราะ)
    UNITS: {
      student: {
        role: 'student',
        name: 'นักเรียน',
        maxHp: 100,
        atk: 10,
        attackCooldown: 0.85,
        range: 46,
        speed: 115,
        radius: 16,
        killReward: 25,
        startingCount: 3
      },
      leader: {
        role: 'leader',
        name: 'หัวโจก',
        maxHp: 100,
        atk: 10,
        attackCooldown: 0.85,
        range: 46,
        speed: 115,
        radius: 16,
        killReward: 80,
        respawnTime: 20,
        startingCount: 1
      }
    },

    // คุณสมบัติและผลประโยชน์ของโซนสถานที่ทั้ง 4 ประเภท
    ZONES: {
      school: {
        type: 'school',
        maxHp: 500,
        incomePerSec: 4,
        popCapBonus: 8,
        spawnInterval: 9,
        regenPerSec: 2,
        regenDelay: 6,
        buildingRadius: 85,
        pushoutRadius: 75,
        captureRadius: 115
      },
      heal: {
        type: 'heal',
        incomePerSec: 3,
        popCapBonus: 2,
        healPerSec: 10,
        captureRadius: 115,
        captureTime: 4.0,
        maxCaptureSpeedMult: 2.0,
        maxCaptureUnits: 4,
        pushoutRadius: 75
      },
      economy: {
        type: 'economy',
        incomePerSec: 5,
        popCapBonus: 2,
        spawnRateBonus: 0.15,
        captureRadius: 115,
        captureTime: 4.0,
        maxCaptureSpeedMult: 2.0,
        maxCaptureUnits: 4,
        pushoutRadius: 75
      },
      center: {
        type: 'center',
        incomePerSec: 8,
        popCapBonus: 6,
        healPerSec: 4,
        captureRadius: 115,
        captureTime: 4.0,
        maxCaptureSpeedMult: 2.0,
        maxCaptureUnits: 4,
        pushoutRadius: 75
      }
    },

    // ลำดับไอเทมคีย์ลัด 1-6 บนแถบล่าง
    SHOP_ORDER: ['wood', 'baton', 'jacket', 'shoes', 'drink', 'recruit'],

    // หมวดหมู่ในหน้าต่างร้านค้า 3 แท็บ (ออกแบบโดย Codex)
    SHOP_TABS: [
      { id: 'weapons', label: '⚔️ ร้านอาวุธ', items: ['wood', 'baton', 'broom', 'baseballBat'] },
      { id: 'armors', label: '🛡 ร้านเสื้อเกราะ', items: ['jacket', 'workCoat', 'kendoVest'] },
      { id: 'extras', label: '🎒 ของเสริม', items: ['shoes', 'drink', 'recruit'] }
    ],

    // รายละเอียดไอเทมในร้านค้า (ร้านอาวุธ 4 ชิ้น 3 เทียร์ + ร้านเสื้อเกราะ 3 เทียร์ + ของเสริม 3 ชิ้น)
    SHOP_ITEMS: {
      wood: {
        id: 'wood',
        name: 'ไม้หน้าสาม',
        shortName: 'ไม้',
        price: 50,
        slotType: 'weapon',
        tier: 1,
        atkBonus: 6,
        rangeBonus: 8,
        atkSpeedMult: 1,
        armorPierce: 0,
        stunChance: 0,
        stunDuration: 0,
        hotkey: '1',
        iconKey: 'weapon_wood',
        desc: 'ATK +6 · ระยะ +8'
      },
      baton: {
        id: 'baton',
        name: 'กระบองเหล็ก',
        shortName: 'กระบอง',
        price: 120,
        slotType: 'weapon',
        tier: 2,
        atkBonus: 13,
        rangeBonus: 12,
        atkSpeedMult: 1,
        armorPierce: 0,
        stunChance: 0.2,
        stunDuration: 0.8,
        hotkey: '2',
        iconKey: 'weapon_baton',
        desc: 'ATK +13 · ระยะ +12 · สตัน 20%'
      },
      broom: {
        id: 'broom',
        name: 'ไม้กวาดด้ามยาว',
        shortName: 'ไม้กวาด',
        price: 190,
        slotType: 'weapon',
        tier: 3,
        atkBonus: 12,
        rangeBonus: 38,
        atkSpeedMult: 1.15,
        armorPierce: 0,
        stunChance: 0,
        stunDuration: 0,
        hotkey: '',
        iconKey: 'weapon_broom',
        desc: 'ATK +12 · ระยะ +38 · ตีไว +15%'
      },
      baseballBat: {
        id: 'baseballBat',
        name: 'ไม้เบสบอลชมรม',
        shortName: 'ไม้เบสบอล',
        price: 200,
        slotType: 'weapon',
        tier: 3,
        atkBonus: 18,
        rangeBonus: 14,
        atkSpeedMult: 1,
        armorPierce: 0.4,
        stunChance: 0,
        stunDuration: 0,
        hotkey: '',
        iconKey: 'weapon_baseballBat',
        desc: 'ATK +18 · ระยะ +14 · เจาะเกราะ 40%'
      },
      jacket: {
        id: 'jacket',
        name: 'เสื้อแจ็คเก็ตหนา',
        shortName: 'เกราะ',
        price: 90,
        slotType: 'armor',
        tier: 1,
        maxHpBonus: 45,
        damageReduce: 0.15,
        regenPerSec: 0,
        hotkey: '3',
        iconKey: 'icon_jacket',
        desc: 'HP +45 · ลดดาเมจ 15%'
      },
      workCoat: {
        id: 'workCoat',
        name: 'เสื้อช็อปบุซับ',
        shortName: 'เสื้อช็อป',
        price: 155,
        slotType: 'armor',
        tier: 2,
        maxHpBonus: 70,
        damageReduce: 0.2,
        regenPerSec: 0,
        hotkey: '',
        iconKey: 'icon_workCoat',
        desc: 'HP +70 · ลดดาเมจ 20%'
      },
      kendoVest: {
        id: 'kendoVest',
        name: 'เกราะอกเคนโด้',
        shortName: 'เคนโด้',
        price: 230,
        slotType: 'armor',
        tier: 3,
        maxHpBonus: 95,
        damageReduce: 0.25,
        regenPerSec: 1,
        hotkey: '',
        iconKey: 'icon_kendoVest',
        desc: 'HP +95 · ลดดาเมจ 25% · ฟื้น +1/วิ'
      },
      shoes: {
        id: 'shoes',
        name: 'รองเท้าผ้าใบ',
        shortName: 'รองเท้า',
        price: 70,
        slotType: 'boots',
        speedMult: 1.25,
        hotkey: '4',
        iconKey: 'icon_shoes',
        desc: 'เดินเร็ว +25%'
      },
      drink: {
        id: 'drink',
        name: 'น้ำดื่มฟื้นพลัง',
        shortName: 'น้ำดื่ม',
        price: 40,
        slotType: 'consumable',
        healAmount: 60,
        hotkey: '5',
        iconKey: 'icon_drink',
        desc: 'ฟื้นเลือด +60 HP ทันที'
      },
      recruit: {
        id: 'recruit',
        name: 'เรียกลูกน้องเพิ่ม',
        shortName: 'จ้างคน',
        price: 60,
        slotType: 'recruit',
        hotkey: '6',
        iconKey: 'student_red',
        desc: 'สร้างนักเรียนใหม่ +1 คน'
      }
    },

    // ค่าพารามิเตอร์การต่อสู้ การเคลื่อนที่ และการยึดพื้นที่
    COMBAT: {
      aggroRange: 170,
      separationRadius: 34,
      separationForce: 140,
      arrivalRadius: 14,
      buildingPushoutRadius: 75,
      schoolAttackRadius: 85,
      captureRadius: 115,
      captureTime: 4.0,
      maxCaptureSpeedMult: 2.0,
      maxCaptureUnits: 4,
      leaderRespawnTime: 20,
      skillCooldown: 20,
      skillRadius: 240,
      maxDamageReduce: 0.75
    },

    // ระดับความยากของบอท AI ทั้ง 3 ระดับ
    BOT_DIFFICULTY: {
      easy: {
        decisionInterval: 3.0,
        minCaptureSquad: 3,
        minAttackSquad: 8,
        retreatHpRatio: 0.3
      },
      normal: {
        decisionInterval: 1.8,
        minCaptureSquad: 3,
        minAttackSquad: 6,
        retreatHpRatio: 0.35
      },
      hard: {
        decisionInterval: 1.0,
        minCaptureSquad: 2,
        minAttackSquad: 5,
        retreatHpRatio: 0.4
      }
    }
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = CONFIG;
  }
  if (root) {
    root.SchoolClashConfig = CONFIG;
  }
})(typeof window !== 'undefined' ? window : globalThis);
