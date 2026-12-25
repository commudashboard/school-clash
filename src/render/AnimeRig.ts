// ระบบโครงกระดูกตัวละครอนิเมะ 2D แบบ 15 ข้อต่อ (Articulated Cel-Shaded Anime Rig)
// ใช้ ImageSource resolution: 2 เพื่อให้เส้นอนิเมะคมระดับ Retina พร้อมสัดส่วนสมส่วนสไตล์อนิเมะแอ็กชัน 60fps

import { Container, Graphics, ImageSource, Sprite, Texture } from 'pixi.js';
import type { EnemyState, PlayerState } from '../game/types';

export type RigArchetype = 'hero' | 'brawler' | 'bruiser' | 'striker' | 'boss';

interface RigPalette {
  coatDark: string;
  coatMid: string;
  coatLight: string;
  lining: string;
  shirt: string;
  accent: string;
  skin: string;
  skinShadow: string;
  hair: string;
  hairHi: string;
  eye: string;
  pants: string;
  boot: string;
  weaponGlow: string;
  outline: string;
}

const PALETTES: Record<RigArchetype, RigPalette> = {
  hero: {
    coatDark: '#121622',
    coatMid: '#1f263a',
    coatLight: '#35405e',
    lining: '#dc2626',
    shirt: '#171c2b',
    accent: '#f59e0b',
    skin: '#f6cca8',
    skinShadow: '#d89b72',
    hair: '#1c1922',
    hairHi: '#4e465e',
    eye: '#38bdf8',
    pants: '#141926',
    boot: '#231f24',
    weaponGlow: '#38bdf8',
    outline: '#070910'
  },
  brawler: {
    coatDark: '#161229',
    coatMid: '#261e45',
    coatLight: '#413372',
    lining: '#a855f7',
    shirt: '#1c172e',
    accent: '#c084fc',
    skin: '#f0c29e',
    skinShadow: '#cf9168',
    hair: '#2a183b',
    hairHi: '#7e4cc2',
    eye: '#f43f5e',
    pants: '#171426',
    boot: '#1e1b29',
    weaponGlow: '#f43f5e',
    outline: '#070612'
  },
  bruiser: {
    coatDark: '#231810',
    coatMid: '#3a2718',
    coatLight: '#5c3e26',
    lining: '#ea580c',
    shirt: '#261d17',
    accent: '#f59e0b',
    skin: '#e8b68e',
    skinShadow: '#c2845a',
    hair: '#1f1612',
    hairHi: '#6b462e',
    eye: '#fbbf24',
    pants: '#1c1816',
    boot: '#241b16',
    weaponGlow: '#f59e0b',
    outline: '#0d0907'
  },
  striker: {
    coatDark: '#0b192b',
    coatMid: '#122b47',
    coatLight: '#1e4a78',
    lining: '#06b6d4',
    shirt: '#0c1b2e',
    accent: '#38bdf8',
    skin: '#f2c7a5',
    skinShadow: '#cfa07b',
    hair: '#0f2338',
    hairHi: '#38bdf8',
    eye: '#38bdf8',
    pants: '#0d1829',
    boot: '#142033',
    weaponGlow: '#22d3ee',
    outline: '#050b14'
  },
  boss: {
    coatDark: '#170810',
    coatMid: '#2b0d1b',
    coatLight: '#521833',
    lining: '#e11d48',
    shirt: '#1c0a12',
    accent: '#facc15',
    skin: '#e6b28c',
    skinShadow: '#bd8058',
    hair: '#1a0a10',
    hairHi: '#be123c',
    eye: '#facc15',
    pants: '#170d14',
    boot: '#1f1216',
    weaponGlow: '#facc15',
    outline: '#090307'
  }
};

interface RigPartSet {
  head: Texture;
  torso: Texture;
  coatBack: Texture;
  coatFront: Texture;
  scarf1: Texture;
  scarf2: Texture;
  upperArm: Texture;
  forearm: Texture;
  backForearm: Texture;
  thigh: Texture;
  shinBoot: Texture;
  weapon: Texture;
}

const PART_CACHE = new Map<RigArchetype, RigPartSet>();

// เรนเดอร์ชิ้นส่วนที่ความละเอียด 2x และกำหนด ImageSource resolution: 2 (ขนาด logical 1x เป๊ะและคมกริบ!)
function paintCanvas(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): Texture {
  const res = 2;
  const canvas = document.createElement('canvas');
  canvas.width = w * res;
  canvas.height = h * res;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.scale(res, res);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    draw(ctx);
  }
  const source = new ImageSource({ resource: canvas, resolution: res });
  return new Texture({ source });
}

function buildPartSet(arch: RigArchetype): RigPartSet {
  const cached = PART_CACHE.get(arch);
  if (cached) return cached;
  const p = PALETTES[arch];
  const isBoss = arch === 'boss';
  const isBruiser = arch === 'bruiser';
  const isStriker = arch === 'striker';

  // 1. ศีรษะอนิเมะสัดส่วนเพรียวคม (38×40 logical px @ 2x Retina)
  const head = paintCanvas(38, 40, (ctx) => {
    // คอ
    ctx.fillStyle = p.skinShadow;
    ctx.strokeStyle = p.outline;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(14, 27, 7, 9, 2);
    ctx.fill();
    ctx.stroke();

    // ผมด้านหลัง
    ctx.fillStyle = p.hair;
    ctx.beginPath();
    ctx.moveTo(10, 16);
    ctx.lineTo(3, 21);
    ctx.lineTo(7, 25);
    ctx.lineTo(5, 29);
    ctx.lineTo(14, 28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // ใบหน้าเรียว 3/4 สไตล์อนิเมะ
    ctx.fillStyle = p.skin;
    ctx.beginPath();
    ctx.moveTo(12, 13);
    ctx.lineTo(27, 13);
    ctx.quadraticCurveTo(29, 21, 26, 27);
    ctx.lineTo(21, 31);
    ctx.lineTo(14, 28);
    ctx.quadraticCurveTo(10, 21, 12, 13);
    ctx.closePath();
    ctx.fill();

    // เงาแก้ม
    ctx.fillStyle = p.skinShadow;
    ctx.beginPath();
    ctx.moveTo(12, 14);
    ctx.lineTo(17, 14);
    ctx.lineTo(16, 28);
    ctx.lineTo(12, 24);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = p.outline;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(12, 13);
    ctx.lineTo(27, 13);
    ctx.quadraticCurveTo(29, 21, 26, 27);
    ctx.lineTo(21, 31);
    ctx.lineTo(14, 28);
    ctx.quadraticCurveTo(10, 21, 12, 13);
    ctx.stroke();

    // ดวงตาอนิเมะคม + แววตา + คิ้วเฉียง
    ctx.fillStyle = '#090b14';
    ctx.beginPath();
    ctx.moveTo(20, 19);
    ctx.lineTo(27, 18.2);
    ctx.lineTo(26.2, 21.5);
    ctx.lineTo(20.5, 21.5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = p.eye;
    ctx.beginPath();
    ctx.ellipse(24.2, 20.1, 1.8, 1.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(24.5, 19.2, 1, 1);

    ctx.strokeStyle = p.outline;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(19, 16.8);
    ctx.lineTo(27.5, 17.8);
    ctx.stroke();

    // ปาก & รอยแผลเป็นสำหรับบอส
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(21, 26);
    ctx.quadraticCurveTo(24, 25.4, 26, 26.2);
    ctx.stroke();
    if (isBoss) {
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(18.5, 21);
      ctx.lineTo(21.5, 25.5);
      ctx.stroke();
    }

    // ทรงผมเฉพาะตัว
    ctx.fillStyle = p.hair;
    ctx.strokeStyle = p.outline;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    if (isBruiser) {
      ctx.moveTo(8, 21);
      ctx.quadraticCurveTo(6, 9, 17, 6);
      ctx.quadraticCurveTo(32, 3, 36, 10);
      ctx.quadraticCurveTo(33, 15, 25, 15);
      ctx.lineTo(17, 15);
      ctx.lineTo(13, 21);
      ctx.closePath();
    } else {
      ctx.moveTo(9, 21);
      ctx.lineTo(4, 14);
      ctx.lineTo(10, 12);
      ctx.lineTo(8, 6);
      ctx.lineTo(15, 9);
      ctx.lineTo(18, 2.5);
      ctx.lineTo(23, 8);
      ctx.lineTo(29, 5);
      ctx.lineTo(28, 11);
      ctx.lineTo(33, 13);
      ctx.lineTo(27, 16);
      ctx.lineTo(23, 13);
      ctx.lineTo(19, 17);
      ctx.lineTo(16, 14);
      ctx.lineTo(13, 21);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = p.hairHi;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(13, 10);
    ctx.quadraticCurveTo(20, 8, 26, 11);
    ctx.stroke();

    if (isStriker) {
      ctx.fillStyle = p.accent;
      ctx.strokeStyle = p.outline;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(10, 14);
      ctx.lineTo(28.5, 14.8);
      ctx.lineTo(27.8, 17.2);
      ctx.lineTo(10, 16.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  });

  // 2. ลำตัวเสื้อคลุมกาคุรันเพรียวสมส่วน (40×46 logical px)
  const torso = paintCanvas(40, 46, (ctx) => {
    const wBoost = isBoss ? 3.5 : isBruiser ? 2.5 : 0;
    ctx.strokeStyle = p.outline;
    ctx.lineWidth = 1.6;

    const grad = ctx.createLinearGradient(7, 5, 33, 41);
    grad.addColorStop(0, p.coatLight);
    grad.addColorStop(0.55, p.coatMid);
    grad.addColorStop(1, p.coatDark);
    ctx.fillStyle = grad;

    ctx.beginPath();
    ctx.moveTo(9 - wBoost, 8);
    ctx.lineTo(31 + wBoost, 8);
    ctx.lineTo(28 + wBoost * 0.4, 41);
    ctx.lineTo(12 - wBoost * 0.4, 41);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // เสื้อด้านใน + ซับแดง/นีออน
    ctx.fillStyle = p.shirt;
    ctx.beginPath();
    ctx.moveTo(17, 8);
    ctx.lineTo(25, 8);
    ctx.lineTo(23, 37);
    ctx.lineTo(18.5, 37);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = p.lining;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(16.5, 10);
    ctx.lineTo(18, 38);
    ctx.moveTo(25.5, 10);
    ctx.lineTo(23.5, 38);
    ctx.stroke();

    // ปกคอตั้งกาคุรัน
    ctx.fillStyle = p.coatDark;
    ctx.strokeStyle = p.outline;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(13.5, 3, 13, 7, 2);
    ctx.fill();
    ctx.stroke();

    // กระดุมทอง
    ctx.fillStyle = p.accent;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(15.5, 14 + i * 6, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // เข็มขัด + หัวเข็มขัดทอง
    ctx.fillStyle = '#0f111a';
    ctx.fillRect(12, 36, 16, 4.5);
    ctx.fillStyle = p.accent;
    ctx.fillRect(19, 36.5, 4.5, 3.5);

    // แผงไหล่หนามบอส
    if (isBoss) {
      ctx.fillStyle = '#2d0e1d';
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(8.5, 9.5, 6.2, 4.4, -0.3, 0, Math.PI * 2);
      ctx.ellipse(31.5, 9.5, 6.2, 4.4, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  });

  // 3. ชายเสื้อคลุมปลิว (ด้านหลังโชว์ซับสีแดง/นีออนชัดเจนตอนวิ่ง!)
  const coatBack = paintCanvas(36, 42, (ctx) => {
    ctx.fillStyle = p.lining;
    ctx.strokeStyle = p.outline;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(20, 2);
    ctx.lineTo(30, 4);
    ctx.lineTo(25, 38);
    ctx.lineTo(4, 34);
    ctx.quadraticCurveTo(10, 18, 20, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = p.coatDark;
    ctx.beginPath();
    ctx.moveTo(20, 2);
    ctx.lineTo(29, 4);
    ctx.lineTo(20, 35);
    ctx.lineTo(8, 31);
    ctx.closePath();
    ctx.fill();
  });

  const coatFront = paintCanvas(26, 36, (ctx) => {
    ctx.fillStyle = p.coatMid;
    ctx.strokeStyle = p.outline;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(7, 2);
    ctx.lineTo(19, 2);
    ctx.lineTo(23, 31);
    ctx.lineTo(10, 33);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(10.5, 31);
    ctx.lineTo(22, 29.5);
    ctx.stroke();
  });

  // 4. ผ้าพันคอลายเสือ 2 ข้อต่อ
  const scarf1 = paintCanvas(28, 13, (ctx) => {
    ctx.fillStyle = p.accent;
    ctx.strokeStyle = p.outline;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(25, 3);
    ctx.lineTo(3, 4.5);
    ctx.lineTo(5, 10.5);
    ctx.lineTo(25.5, 9.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = arch === 'hero' ? '#1e1610' : p.coatDark;
    ctx.fillRect(8, 4.5, 2.8, 5.2);
    ctx.fillRect(14, 4, 2.8, 5.5);
    ctx.fillRect(20, 3.8, 2.5, 5.5);
  });

  const scarf2 = paintCanvas(22, 12, (ctx) => {
    ctx.fillStyle = p.accent;
    ctx.strokeStyle = p.outline;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(20, 3);
    ctx.lineTo(2, 6);
    ctx.lineTo(4.5, 10.5);
    ctx.lineTo(20, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = arch === 'hero' ? '#1e1610' : p.coatDark;
    ctx.fillRect(8, 5.2, 2.6, 4.4);
    ctx.fillRect(14, 4.5, 2.6, 4.6);
  });

  // 5. แขนบน + แขนล่างเพรียวคม
  const upperArm = paintCanvas(16, 26, (ctx) => {
    ctx.fillStyle = p.coatMid;
    ctx.strokeStyle = p.outline;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(3.5, 2, 9, 21, 4.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = p.coatLight;
    ctx.fillRect(8.8, 4.5, 2.2, 15);
  });

  const drawForearm = (withOffhandDagger: boolean) =>
    paintCanvas(18, 28, (ctx) => {
      ctx.fillStyle = p.coatDark;
      ctx.strokeStyle = p.outline;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(4.5, 2, 8.5, 17, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = p.accent;
      ctx.fillRect(5.2, 15, 7, 2);
      ctx.fillStyle = arch === 'brawler' ? '#f8fafc' : p.skin;
      ctx.beginPath();
      ctx.arc(8.8, 22, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (arch === 'brawler') {
        ctx.strokeStyle = p.weaponGlow;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(8.8, 22, 5.2, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (withOffhandDagger) {
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(8, 23);
        ctx.lineTo(11, 27);
        ctx.lineTo(1, 16);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    });

  const forearm = drawForearm(false);
  const backForearm = drawForearm(isStriker);

  // 6. ต้นขา + หน้าแข้งพร้อมรองเท้าบูทยาวสมส่วน (วิ่งก้าวขากว้างชัดมาก!)
  const thigh = paintCanvas(18, 30, (ctx) => {
    ctx.fillStyle = p.pants;
    ctx.strokeStyle = p.outline;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(4, 2, 10, 25, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = p.coatLight;
    ctx.globalAlpha = 0.28;
    ctx.fillRect(9.5, 5, 2.5, 18);
    ctx.globalAlpha = 1;
  });

  const shinBoot = paintCanvas(22, 34, (ctx) => {
    ctx.strokeStyle = p.outline;
    ctx.lineWidth = 1.5;
    ctx.fillStyle = p.pants;
    ctx.beginPath();
    ctx.roundRect(5, 2, 9, 18, 4.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = p.boot;
    ctx.beginPath();
    ctx.moveTo(5, 18);
    ctx.lineTo(13.5, 18);
    ctx.lineTo(14.5, 25);
    ctx.lineTo(20, 27.5);
    ctx.quadraticCurveTo(21, 31, 17.5, 31);
    ctx.lineTo(5, 31);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#475569';
    ctx.fillRect(5, 29.2, 14.5, 1.8);
  });

  // 7. อาวุธประจำคลาส (คาตานะยาวคมกริบ / ไม้เบสบอลหนาม / มีดคู่ / กระบองยักษ์)
  const weapon = paintCanvas(28, 92, (ctx) => {
    if (arch === 'hero') {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.52)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(14, 70);
      ctx.quadraticCurveTo(17, 36, 13, 5);
      ctx.stroke();

      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = '#090b14';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(11.8, 70);
      ctx.quadraticCurveTo(14, 38, 11.8, 9);
      ctx.lineTo(16.2, 4);
      ctx.quadraticCurveTo(18.5, 36, 16.2, 70);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(15.2, 68);
      ctx.quadraticCurveTo(17, 37, 14.8, 8);
      ctx.stroke();

      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#090b14';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(8, 68, 12, 4, 1.5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#991b1b';
      ctx.beginPath();
      ctx.roundRect(11.8, 72, 4.4, 15, 1.5);
      ctx.fill();
      ctx.stroke();
    } else if (arch === 'bruiser') {
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#090b14';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(11.5, 82);
      ctx.lineTo(16.5, 82);
      ctx.lineTo(19, 22);
      ctx.quadraticCurveTo(14, 15, 9, 22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f59e0b';
      for (const y of [26, 36, 46]) {
        ctx.beginPath();
        ctx.moveTo(9, y);
        ctx.lineTo(4, y - 1.5);
        ctx.lineTo(9, y + 3);
        ctx.moveTo(19, y);
        ctx.lineTo(24, y - 1.5);
        ctx.lineTo(19, y + 3);
        ctx.fill();
      }
      ctx.fillStyle = '#78350f';
      ctx.fillRect(11.5, 72, 5, 14);
    } else if (arch === 'striker') {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(14, 72);
      ctx.lineTo(14, 34);
      ctx.stroke();
      ctx.fillStyle = '#bae6fd';
      ctx.strokeStyle = '#090b14';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(11, 72);
      ctx.lineTo(14, 30);
      ctx.lineTo(17.5, 72);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(11.8, 72, 4.4, 12);
    } else if (arch === 'boss') {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(14, 74);
      ctx.lineTo(14, 10);
      ctx.stroke();
      ctx.fillStyle = '#27141f';
      ctx.strokeStyle = '#090b14';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(11, 84);
      ctx.lineTo(17, 84);
      ctx.lineTo(21, 12);
      ctx.quadraticCurveTo(14, 4, 7, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#facc15';
      for (const y of [16, 28, 40, 52]) {
        ctx.beginPath();
        ctx.arc(8, y, 2.5, 0, Math.PI * 2);
        ctx.arc(20, y, 2.5, 0, Math.PI * 2);
        ctx.arc(14, y + 3, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(11, 72, 6, 15);
    }
  });

  const parts: RigPartSet = {
    head,
    torso,
    coatBack,
    coatFront,
    scarf1,
    scarf2,
    upperArm,
    forearm,
    backForearm,
    thigh,
    shinBoot,
    weapon
  };
  PART_CACHE.set(arch, parts);
  return parts;
}

interface Pose {
  pelvisY: number;
  jumpY: number;
  torsoRot: number;
  headRot: number;
  frontThighRot: number;
  frontShinRot: number;
  backThighRot: number;
  backShinRot: number;
  frontArmRot: number;
  frontForearmRot: number;
  backArmRot: number;
  backForearmRot: number;
  weaponRot: number;
  coatBackRot: number;
  coatFrontRot: number;
  scarf1Rot: number;
  scarf2Rot: number;
  spinScaleX: number;
  squashX: number;
  stretchY: number;
}

function defaultPose(): Pose {
  return {
    pelvisY: -50,
    jumpY: 0,
    torsoRot: 0.04,
    headRot: -0.02,
    frontThighRot: -0.22,
    frontShinRot: 0.24,
    backThighRot: 0.24,
    backShinRot: 0.2,
    frontArmRot: -0.32,
    frontForearmRot: -0.68,
    backArmRot: -0.55,
    backForearmRot: -0.95,
    weaponRot: 1.75,
    coatBackRot: 0.14,
    coatFrontRot: -0.06,
    scarf1Rot: 0.18,
    scarf2Rot: 0.12,
    spinScaleX: 1,
    squashX: 1,
    stretchY: 1
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

export class AnimeRig {
  public readonly root = new Container();
  private readonly bodyPivot = new Container();
  private readonly torsoPivot = new Container();

  private readonly coatBack: Sprite;
  private readonly coatFront: Sprite;
  private readonly torso: Sprite;
  private readonly head: Sprite;
  private readonly scarf1Pivot = new Container();
  private readonly scarf1: Sprite;
  private readonly scarf2Pivot = new Container();
  private readonly scarf2: Sprite;

  private readonly backLegPivot = new Container();
  private readonly backThigh: Sprite;
  private readonly backShinPivot = new Container();
  private readonly backShin: Sprite;

  private readonly frontLegPivot = new Container();
  private readonly frontThigh: Sprite;
  private readonly frontShinPivot = new Container();
  private readonly frontShin: Sprite;

  private readonly backArmPivot = new Container();
  private readonly backUpperArm: Sprite;
  private readonly backForearmPivot = new Container();
  private readonly backForearm: Sprite;

  private readonly frontArmPivot = new Container();
  private readonly frontUpperArm: Sprite;
  private readonly frontForearmPivot = new Container();
  private readonly frontForearm: Sprite;
  private readonly weapon: Sprite;

  private readonly weaponTrailG = new Graphics();

  private pose: Pose = defaultPose();
  private stridePhase = 0;
  private lastStepSign = 1;
  private baseScale: number;

  constructor(arch: RigArchetype, baseScale = 1.0) {
    this.baseScale = baseScale;
    const parts = buildPartSet(arch);

    this.root.addChild(this.bodyPivot);

    // 1. ชายเสื้อด้านหลัง
    this.coatBack = new Sprite(parts.coatBack);
    this.coatBack.anchor.set(0.7, 0.1);
    this.coatBack.position.set(-4, -2);
    this.bodyPivot.addChild(this.coatBack);

    // 2. แขนซ้าย (ด้านหลัง)
    this.backUpperArm = new Sprite(parts.upperArm);
    this.backUpperArm.anchor.set(0.5, 0.16);
    this.backForearm = new Sprite(parts.backForearm);
    this.backForearm.anchor.set(0.5, 0.16);
    this.backForearmPivot.position.set(0, 18);
    this.backForearmPivot.addChild(this.backForearm);
    this.backArmPivot.position.set(6, -32);
    this.backArmPivot.addChild(this.backUpperArm);
    this.backArmPivot.addChild(this.backForearmPivot);

    // 3. ขาซ้าย (ด้านหลัง)
    this.backThigh = new Sprite(parts.thigh);
    this.backThigh.anchor.set(0.5, 0.14);
    this.backShin = new Sprite(parts.shinBoot);
    this.backShin.anchor.set(0.42, 0.12);
    this.backShinPivot.position.set(0, 22);
    this.backShinPivot.addChild(this.backShin);
    this.backLegPivot.position.set(4, -2);
    this.backLegPivot.addChild(this.backThigh);
    this.backLegPivot.addChild(this.backShinPivot);
    this.bodyPivot.addChild(this.backLegPivot);

    // 4. ขาขวา (ด้านหน้า)
    this.frontThigh = new Sprite(parts.thigh);
    this.frontThigh.anchor.set(0.5, 0.14);
    this.frontShin = new Sprite(parts.shinBoot);
    this.frontShin.anchor.set(0.42, 0.12);
    this.frontShinPivot.position.set(0, 22);
    this.frontShinPivot.addChild(this.frontShin);
    this.frontLegPivot.position.set(-4, -2);
    this.frontLegPivot.addChild(this.frontThigh);
    this.frontLegPivot.addChild(this.frontShinPivot);
    this.bodyPivot.addChild(this.frontLegPivot);

    // 5. ลำตัว + ผ้าพันคอ (ใช้ Container Pivot ไม่มี warning ใน PixiJS 8!) + ศีรษะ
    this.torsoPivot.position.set(0, -2);
    this.torsoPivot.addChild(this.backArmPivot);

    this.torso = new Sprite(parts.torso);
    this.torso.anchor.set(0.5, 0.88);
    this.torsoPivot.addChild(this.torso);

    this.coatFront = new Sprite(parts.coatFront);
    this.coatFront.anchor.set(0.5, 0.08);
    this.coatFront.position.set(-5, -2);
    this.torsoPivot.addChild(this.coatFront);

    this.scarf1 = new Sprite(parts.scarf1);
    this.scarf1.anchor.set(0.88, 0.5);
    this.scarf2 = new Sprite(parts.scarf2);
    this.scarf2.anchor.set(0.9, 0.5);

    this.scarf2Pivot.position.set(-20, 0);
    this.scarf2Pivot.addChild(this.scarf2);
    this.scarf1Pivot.position.set(-2, -34);
    this.scarf1Pivot.addChild(this.scarf1);
    this.scarf1Pivot.addChild(this.scarf2Pivot);
    this.scarf1Pivot.visible = arch === 'hero' || arch === 'striker' || arch === 'boss';
    this.torsoPivot.addChild(this.scarf1Pivot);

    this.head = new Sprite(parts.head);
    this.head.anchor.set(0.48, 0.86);
    this.head.position.set(2, -36);
    this.torsoPivot.addChild(this.head);

    // 6. แขนขวา (ด้านหน้า) + อาวุธประจำคลาส
    this.frontUpperArm = new Sprite(parts.upperArm);
    this.frontUpperArm.anchor.set(0.5, 0.16);
    this.frontForearm = new Sprite(parts.forearm);
    this.frontForearm.anchor.set(0.5, 0.16);
    this.weapon = new Sprite(parts.weapon);
    this.weapon.anchor.set(0.5, 0.82);
    this.weapon.position.set(0, 21);
    this.weapon.visible = arch !== 'brawler';

    this.frontForearmPivot.position.set(0, 18);
    this.frontForearmPivot.addChild(this.weapon);
    this.frontForearmPivot.addChild(this.frontForearm);

    this.frontArmPivot.position.set(-5, -32);
    this.frontArmPivot.addChild(this.frontUpperArm);
    this.frontArmPivot.addChild(this.frontForearmPivot);
    this.torsoPivot.addChild(this.frontArmPivot);

    this.bodyPivot.addChild(this.torsoPivot);
    this.weaponTrailG.blendMode = 'add';
    this.root.addChild(this.weaponTrailG);
  }

  public setTint(color: number, alpha = 1): void {
    const sprites = [
      this.head,
      this.torso,
      this.coatBack,
      this.coatFront,
      this.scarf1,
      this.scarf2,
      this.frontUpperArm,
      this.frontForearm,
      this.backUpperArm,
      this.backForearm,
      this.frontThigh,
      this.frontShin,
      this.backThigh,
      this.backShin
    ];
    for (const s of sprites) s.tint = color;
    this.root.alpha = alpha;
  }

  private applyPose(facing: 1 | -1, target: Pose, blendSpeed: number, dt: number): void {
    const t = Math.min(1, blendSpeed * dt);
    const cur = this.pose;
    cur.pelvisY = lerp(cur.pelvisY, target.pelvisY, t);
    cur.jumpY = lerp(cur.jumpY, target.jumpY, t);
    cur.torsoRot = lerp(cur.torsoRot, target.torsoRot, t);
    cur.headRot = lerp(cur.headRot, target.headRot, t);
    cur.frontThighRot = lerp(cur.frontThighRot, target.frontThighRot, t);
    cur.frontShinRot = lerp(cur.frontShinRot, target.frontShinRot, t);
    cur.backThighRot = lerp(cur.backThighRot, target.backThighRot, t);
    cur.backShinRot = lerp(cur.backShinRot, target.backShinRot, t);
    cur.frontArmRot = lerp(cur.frontArmRot, target.frontArmRot, t);
    cur.frontForearmRot = lerp(cur.frontForearmRot, target.frontForearmRot, t);
    cur.backArmRot = lerp(cur.backArmRot, target.backArmRot, t);
    cur.backForearmRot = lerp(cur.backForearmRot, target.backForearmRot, t);
    cur.weaponRot = lerp(cur.weaponRot, target.weaponRot, t);
    cur.coatBackRot = lerp(cur.coatBackRot, target.coatBackRot, t);
    cur.coatFrontRot = lerp(cur.coatFrontRot, target.coatFrontRot, t);
    cur.scarf1Rot = lerp(cur.scarf1Rot, target.scarf1Rot, t);
    cur.scarf2Rot = lerp(cur.scarf2Rot, target.scarf2Rot, t);
    cur.spinScaleX = lerp(cur.spinScaleX, target.spinScaleX, Math.min(1, t * 1.6));
    cur.squashX = lerp(cur.squashX, target.squashX, t);
    cur.stretchY = lerp(cur.stretchY, target.stretchY, t);

    this.bodyPivot.position.set(0, cur.pelvisY + cur.jumpY);
    this.bodyPivot.scale.set(
      facing * this.baseScale * cur.squashX * (Math.abs(cur.spinScaleX) < 0.14 ? 0.14 : cur.spinScaleX),
      this.baseScale * cur.stretchY
    );

    this.torsoPivot.rotation = cur.torsoRot;
    this.head.rotation = cur.headRot;
    this.frontLegPivot.rotation = cur.frontThighRot;
    this.frontShinPivot.rotation = cur.frontShinRot;
    this.backLegPivot.rotation = cur.backThighRot;
    this.backShinPivot.rotation = cur.backShinRot;

    this.frontArmPivot.rotation = cur.frontArmRot;
    this.frontForearmPivot.rotation = cur.frontForearmRot;
    this.backArmPivot.rotation = cur.backArmRot;
    this.backForearmPivot.rotation = cur.backForearmRot;
    this.weapon.rotation = cur.weaponRot;

    this.coatBack.rotation = cur.coatBackRot;
    this.coatFront.rotation = cur.coatFrontRot;
    this.scarf1Pivot.rotation = cur.scarf1Rot;
    this.scarf2Pivot.rotation = cur.scarf2Rot;
  }

  public updateHero(p: PlayerState, dt: number): boolean {
    const target = defaultPose();
    const speed = Math.hypot(p.vx, p.vy);
    const wind = Math.sin(p.animTime * 4.5);
    let footstep = false;
    let blend = 22;

    if (p.dashTimer > 0) {
      target.pelvisY = -42;
      target.torsoRot = 0.56;
      target.headRot = -0.34;
      target.frontThighRot = -0.78;
      target.frontShinRot = 1.05;
      target.backThighRot = 0.92;
      target.backShinRot = 0.25;
      target.frontArmRot = 0.95;
      target.frontForearmRot = -0.25;
      target.backArmRot = 1.1;
      target.backForearmRot = -0.35;
      target.weaponRot = 2.65;
      target.coatBackRot = 0.82;
      target.scarf1Rot = 0.72;
      target.scarf2Rot = 0.38;
      target.squashX = 1.15;
      target.stretchY = 0.9;
      blend = 36;
    } else if (p.actionAnimTimer > 0 && p.actionAnimKind !== 'none') {
      const u = clamp01(1 - p.actionAnimTimer / Math.max(0.01, p.actionAnimDuration));
      blend = 40;

      if (p.actionAnimKind === 'slash1') {
        // คอมโบ 1: ยกดาบเหนือหัวแล้วฟันเฉียงไปข้างหน้าสุดแรง!
        if (u < 0.2) {
          const k = easeOutCubic(u / 0.2);
          target.torsoRot = lerp(0, -0.22, k);
          target.frontArmRot = lerp(-0.35, -2.55, k);
          target.frontForearmRot = lerp(-0.65, -0.45, k);
          target.weaponRot = lerp(1.75, 1.35, k);
          target.frontThighRot = -0.45;
          target.backThighRot = 0.35;
        } else {
          const k = easeOutCubic((u - 0.2) / 0.5);
          target.pelvisY = -46;
          target.torsoRot = lerp(-0.22, 0.38, k);
          target.headRot = -0.2;
          target.frontThighRot = lerp(-0.45, -0.64, k);
          target.frontShinRot = 0.55;
          target.backThighRot = lerp(0.35, 0.68, k);
          target.backShinRot = 0.12;
          target.frontArmRot = lerp(-2.55, -0.58, k);
          target.frontForearmRot = lerp(-0.45, -0.05, k);
          target.weaponRot = lerp(1.35, 2.55, k);
          target.backArmRot = lerp(-0.4, 0.85, k);
          target.coatBackRot = 0.58;
          target.scarf1Rot = 0.55;
          target.scarf2Rot = 0.4;
        }
      } else if (p.actionAnimKind === 'slash2') {
        // คอมโบ 2: ตวัดดาบจากล่างหน้าเฉียงขึ้นบนสุดแขน!
        const k = easeOutCubic(u / 0.62);
        target.pelvisY = -49;
        target.torsoRot = lerp(0.32, -0.22, k);
        target.headRot = 0.1;
        target.frontThighRot = -0.54;
        target.frontShinRot = 0.45;
        target.backThighRot = 0.58;
        target.frontArmRot = lerp(-0.4, -2.48, k);
        target.frontForearmRot = lerp(-0.08, -0.35, k);
        target.weaponRot = lerp(2.55, 1.25, k);
        target.backArmRot = lerp(0.7, -0.85, k);
        target.coatBackRot = 0.52;
        target.scarf1Rot = 0.42;
        target.scarf2Rot = 0.45;
      } else if (p.actionAnimKind === 'slash3') {
        // คอมโบ 3: กระโดดหมุนตัวกลางอากาศแล้วฟาดดาบพุ่งลงหน้า!
        if (u < 0.42) {
          const k = u / 0.42;
          target.jumpY = -Math.sin(k * Math.PI * 0.85) * 44;
          target.spinScaleX = Math.cos(k * Math.PI * 2);
          target.torsoRot = -0.18;
          target.frontThighRot = -0.85;
          target.frontShinRot = 1.25;
          target.backThighRot = 0.45;
          target.backShinRot = 1.05;
          target.frontArmRot = -2.75;
          target.frontForearmRot = -0.2;
          target.weaponRot = 1.4;
          target.coatBackRot = 0.85;
          target.scarf1Rot = 0.8;
        } else {
          const k = easeOutCubic((u - 0.42) / 0.42);
          target.jumpY = lerp(-24, 0, k);
          target.pelvisY = lerp(-48, -42, k);
          target.torsoRot = lerp(-0.2, 0.5, k);
          target.headRot = -0.28;
          target.frontThighRot = -0.72;
          target.frontShinRot = 0.85;
          target.backThighRot = 0.72;
          target.backShinRot = 0.18;
          target.frontArmRot = lerp(-2.75, -0.62, k);
          target.frontForearmRot = -0.05;
          target.weaponRot = lerp(1.4, 2.65, k);
          target.backArmRot = 1.0;
          target.coatBackRot = 0.65;
          target.squashX = lerp(0.92, 1.12, k);
          target.stretchY = lerp(1.08, 0.9, k);
        }
      } else if (p.actionAnimKind === 'cyclone') {
        target.pelvisY = -48;
        target.jumpY = -Math.sin(u * Math.PI) * 16;
        target.spinScaleX = Math.cos(u * Math.PI * 4);
        target.torsoRot = 0.16;
        target.frontThighRot = -0.45;
        target.frontShinRot = 0.45;
        target.backThighRot = 0.45;
        target.backShinRot = 0.45;
        target.frontArmRot = -1.55;
        target.frontForearmRot = 0;
        target.backArmRot = 1.35;
        target.backForearmRot = -0.15;
        target.weaponRot = 3.05;
        target.coatBackRot = 0.95;
        target.scarf1Rot = 0.85;
        target.scarf2Rot = 0.4;
      } else if (p.actionAnimKind === 'cast') {
        const k = easeOutCubic(u / 0.42);
        target.torsoRot = lerp(0.1, -0.22, k);
        target.headRot = -0.18;
        target.frontThighRot = -0.35;
        target.backThighRot = 0.42;
        target.frontArmRot = lerp(-0.8, -2.95, k);
        target.frontForearmRot = -0.08;
        target.weaponRot = 3.05;
        target.backArmRot = 0.45;
        target.backForearmRot = -1.1;
        target.coatBackRot = 0.55;
        target.scarf1Rot = 0.55;
      } else if (p.actionAnimKind === 'pierce') {
        target.pelvisY = -43;
        target.torsoRot = 0.52;
        target.headRot = -0.32;
        target.frontThighRot = -0.78;
        target.frontShinRot = 0.72;
        target.backThighRot = 0.88;
        target.backShinRot = 0.15;
        target.frontArmRot = -1.55;
        target.frontForearmRot = 0;
        target.weaponRot = 3.12;
        target.backArmRot = 1.15;
        target.coatBackRot = 0.85;
        target.squashX = 1.14;
        target.stretchY = 0.92;
      } else if (p.actionAnimKind === 'guard') {
        target.pelvisY = -46;
        target.torsoRot = -0.12;
        target.frontThighRot = -0.45;
        target.frontShinRot = 0.6;
        target.backThighRot = 0.45;
        target.backShinRot = 0.35;
        target.frontArmRot = -0.95;
        target.frontForearmRot = -1.25;
        target.backArmRot = -0.65;
        target.backForearmRot = -1.35;
        target.weaponRot = 1.5;
      } else if (p.actionAnimKind === 'cleave') {
        const k = easeOutCubic(u / 0.55);
        target.torsoRot = lerp(-0.32, 0.44, k);
        target.frontThighRot = -0.62;
        target.frontShinRot = 0.58;
        target.backThighRot = 0.64;
        target.frontArmRot = lerp(-2.65, -0.52, k);
        target.frontForearmRot = -0.06;
        target.weaponRot = lerp(1.3, 2.65, k);
        target.backArmRot = lerp(-2.2, 0.85, k);
        target.coatBackRot = 0.65;
      }
    } else if (speed > 18) {
      const stepRate = (speed / 280) * 12.5;
      this.stridePhase += dt * stepRate;
      const ph = this.stridePhase;
      const s = Math.sin(ph);
      const sign = s >= 0 ? 1 : -1;
      if (sign !== this.lastStepSign) {
        this.lastStepSign = sign;
        footstep = true;
      }

      target.pelvisY = -48 - Math.abs(s) * 7.5;
      target.torsoRot = 0.24;
      target.headRot = -0.14;

      target.frontThighRot = Math.sin(ph) * 0.82;
      target.frontShinRot = Math.max(0, -Math.cos(ph)) * 1.15 + 0.14;
      target.backThighRot = Math.sin(ph + Math.PI) * 0.82;
      target.backShinRot = Math.max(0, -Math.cos(ph + Math.PI)) * 1.15 + 0.14;

      target.backArmRot = Math.sin(ph) * 0.85;
      target.backForearmRot = -0.88;
      target.frontArmRot = Math.sin(ph + Math.PI) * 0.35 + 0.55;
      target.frontForearmRot = -0.45;
      target.weaponRot = 2.45;

      target.coatBackRot = 0.52 + Math.sin(ph * 2) * 0.14;
      target.coatFrontRot = Math.sin(ph) * 0.22;
      target.scarf1Rot = 0.58 + Math.sin(ph * 2 - 0.5) * 0.16;
      target.scarf2Rot = 0.36 + Math.sin(ph * 2 - 1.2) * 0.24;
      blend = 24;
    } else {
      const breath = Math.sin(p.animTime * 4.2);
      target.pelvisY = -50 + breath * 2.2;
      target.torsoRot = 0.06 + breath * 0.025;
      target.headRot = -0.04 - breath * 0.02;
      target.frontThighRot = -0.26;
      target.frontShinRot = 0.28 + breath * 0.04;
      target.backThighRot = 0.28;
      target.backShinRot = 0.24 + breath * 0.04;
      target.frontArmRot = -0.32 + breath * 0.06;
      target.frontForearmRot = -0.68 + breath * 0.05;
      target.backArmRot = -0.52 - breath * 0.06;
      target.backForearmRot = -1.05;
      target.weaponRot = 1.78 + breath * 0.05;
      target.coatBackRot = 0.18 + wind * 0.09;
      target.scarf1Rot = 0.22 + wind * 0.14;
      target.scarf2Rot = 0.16 + Math.sin(p.animTime * 4.5 - 1.1) * 0.22;
      blend = 14;
    }

    this.weapon.tint = p.overdrive >= p.maxOverdrive ? 0xfef08a : 0xffffff;
    this.applyPose(p.facing, target, blend, dt);
    return footstep;
  }

  public updateEnemy(en: EnemyState, dt: number): boolean {
    const target = defaultPose();
    const speed = Math.hypot(en.vx, en.vy);
    let footstep = false;
    let blend = 20;

    if (en.stunTimer > 0) {
      const wobble = Math.sin(en.animTime * 16) * 0.16;
      target.pelvisY = -47;
      target.torsoRot = -0.18 + wobble;
      target.headRot = 0.25 + wobble;
      target.frontArmRot = 0.55;
      target.backArmRot = 0.4;
      blend = 18;
    } else if (en.strikeAnimTimer > 0) {
      const u = clamp01(1 - en.strikeAnimTimer / Math.max(0.01, en.strikeAnimDuration));
      const k = easeOutCubic(u / 0.55);
      blend = 36;

      if (en.strikeKind === 'punch') {
        target.pelvisY = -47;
        target.torsoRot = lerp(-0.22, 0.4, k);
        target.frontThighRot = -0.58;
        target.frontShinRot = 0.52;
        target.backThighRot = 0.6;
        target.frontArmRot = lerp(0.95, -1.55, k);
        target.frontForearmRot = lerp(-1.2, -0.05, k);
        target.backArmRot = 0.65;
      } else if (en.strikeKind === 'slam') {
        target.pelvisY = -43;
        target.torsoRot = lerp(-0.34, 0.54, k);
        target.headRot = -0.25;
        target.frontThighRot = -0.68;
        target.frontShinRot = 0.78;
        target.backThighRot = 0.7;
        target.frontArmRot = lerp(-2.7, -0.58, k);
        target.frontForearmRot = -0.08;
        target.backArmRot = lerp(-2.5, -0.45, k);
        target.weaponRot = lerp(1.45, 2.65, k);
        target.coatBackRot = 0.72;
      } else if (en.strikeKind === 'dash') {
        target.pelvisY = -44;
        target.torsoRot = 0.55;
        target.frontThighRot = -0.75;
        target.frontShinRot = 0.75;
        target.backThighRot = 0.85;
        target.frontArmRot = -1.5;
        target.backArmRot = 1.1;
        target.weaponRot = 3.05;
        target.coatBackRot = 0.85;
      } else if (en.strikeKind === 'roar') {
        target.pelvisY = -45;
        target.torsoRot = -0.24;
        target.headRot = -0.22;
        target.frontThighRot = -0.5;
        target.frontShinRot = 0.55;
        target.backThighRot = 0.5;
        target.frontArmRot = -2.35;
        target.backArmRot = 1.45;
        target.weaponRot = 2.7;
        target.coatBackRot = 0.85;
      }
    } else if (en.windupTimer > 0) {
      const u = clamp01(1 - en.windupTimer / Math.max(0.01, en.windupDuration));
      const k = easeOutCubic(u);
      blend = 18;

      if (en.strikeKind === 'punch') {
        target.torsoRot = lerp(0, -0.26, k);
        target.frontArmRot = lerp(0.2, 1.1, k);
        target.frontForearmRot = -1.35;
        target.backArmRot = -0.9;
        target.frontThighRot = -0.35;
        target.backThighRot = 0.45;
      } else if (en.strikeKind === 'slam') {
        target.pelvisY = -50 + k * 4;
        target.torsoRot = lerp(0, -0.36, k);
        target.headRot = 0.14;
        target.frontThighRot = -0.45;
        target.frontShinRot = 0.55;
        target.backThighRot = 0.48;
        target.frontArmRot = lerp(-0.4, -2.75, k);
        target.frontForearmRot = -0.3;
        target.backArmRot = lerp(-0.4, -2.55, k);
        target.backForearmRot = -0.4;
        target.weaponRot = 1.45;
      } else if (en.strikeKind === 'dash') {
        target.pelvisY = -40;
        target.torsoRot = 0.62;
        target.headRot = -0.35;
        target.frontThighRot = -0.92;
        target.frontShinRot = 1.18;
        target.backThighRot = 0.78;
        target.backShinRot = 0.42;
        target.frontArmRot = 1.05;
        target.backArmRot = 1.15;
        target.weaponRot = 2.6;
      } else if (en.strikeKind === 'roar') {
        target.pelvisY = -41;
        target.torsoRot = 0.3;
        target.frontThighRot = -0.7;
        target.frontShinRot = 0.9;
        target.backThighRot = 0.65;
        target.frontArmRot = -0.5;
        target.frontForearmRot = -1.45;
        target.backArmRot = -0.45;
        target.weaponRot = 1.8;
      }
    } else if (speed > 12) {
      const strideRate = en.kind === 'striker' ? 14 : en.kind === 'boss' ? 7.5 : en.kind === 'bruiser' ? 8.5 : 11;
      this.stridePhase += dt * strideRate;
      const ph = this.stridePhase;
      const s = Math.sin(ph);
      const sign = s >= 0 ? 1 : -1;
      if (sign !== this.lastStepSign) {
        this.lastStepSign = sign;
        footstep = en.kind === 'boss' || en.kind === 'bruiser';
      }

      const lean = en.kind === 'striker' ? 0.42 : en.kind === 'boss' ? 0.14 : 0.22;
      target.pelvisY = -48 - Math.abs(s) * (en.kind === 'striker' ? 8.5 : 6.2);
      target.torsoRot = lean;
      target.headRot = -lean * 0.55;

      const strideAmp = en.kind === 'striker' ? 0.92 : 0.72;
      target.frontThighRot = Math.sin(ph) * strideAmp;
      target.frontShinRot = Math.max(0, -Math.cos(ph)) * 1.08 + 0.14;
      target.backThighRot = Math.sin(ph + Math.PI) * strideAmp;
      target.backShinRot = Math.max(0, -Math.cos(ph + Math.PI)) * 1.08 + 0.14;

      if (en.kind === 'striker') {
        target.frontArmRot = 0.98 + Math.sin(ph) * 0.12;
        target.frontForearmRot = -0.15;
        target.backArmRot = 1.08 - Math.sin(ph) * 0.12;
        target.backForearmRot = -0.15;
        target.weaponRot = 2.65;
      } else if (en.kind === 'bruiser' || en.kind === 'boss') {
        // แบกไม้เบสบอล/กระบองเหล็กพาดไหล่เดินข่มขวัญ!
        target.frontArmRot = -1.15 + Math.sin(ph) * 0.14;
        target.frontForearmRot = -1.1;
        target.weaponRot = 1.25;
        target.backArmRot = Math.sin(ph) * 0.55;
        target.backForearmRot = -0.6;
      } else {
        target.frontArmRot = -0.45 + Math.sin(ph) * 0.28;
        target.frontForearmRot = -1.25;
        target.backArmRot = -0.75 - Math.sin(ph) * 0.28;
        target.backForearmRot = -1.3;
      }

      target.coatBackRot = 0.45 + Math.sin(ph * 2) * 0.14;
      target.scarf1Rot = 0.5 + Math.sin(ph * 2 - 0.5) * 0.16;
      blend = 22;
    } else {
      const b = Math.sin(en.animTime * 4);
      target.pelvisY = -50 + b * 2;
      target.torsoRot = 0.08;
      target.frontArmRot = en.kind === 'bruiser' || en.kind === 'boss' ? -1.55 : -0.45;
      target.frontForearmRot = -0.9;
      target.backArmRot = -0.6;
      target.backForearmRot = -1.1;
      target.coatBackRot = 0.16 + b * 0.08;
      blend = 14;
    }

    this.applyPose(en.facing, target, blend, dt);
    return footstep;
  }
}
