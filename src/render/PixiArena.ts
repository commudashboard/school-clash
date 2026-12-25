// ตัวเรนเดอร์ฉากลานโรงเรียนยามค่ำ 2.5D ด้วย PixiJS 8 WebGL
// ใช้สไปรต์อนิเมะ 8 เฟรมคุณภาพสูงสำหรับทั้งพระเอกและแก๊งคู่แข่ง (แยกพาเลตสี/ขนาด/อาวุธ/ออร่า) + แสงโคมไฟไล่เฉดนุ่มนวล

import { Application, Container, Graphics, Rectangle, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import {
  ARENA_HEIGHT,
  ARENA_MAX_X,
  ARENA_MAX_Y,
  ARENA_MIN_X,
  ARENA_MIN_Y,
  ARENA_WIDTH
} from '../game/logic';
import type { EnemyKind, EnemyState, GameEvent, GameState } from '../game/types';
import { VfxLayer } from './VfxLayer';

interface EnemyVisual {
  root: Container;
  shadow: Graphics;
  aura: Graphics;
  sprite: Sprite;
  weapon: Graphics;
  hpBar: Graphics;
  statusG: Graphics;
  nameLabel?: Text;
  kind: EnemyKind;
}

const HERO_FRAME_W = 120;
const HERO_FRAME_H = 144;
const HERO_SCALE = 0.84;

type PaletteKind = 'hero' | EnemyKind;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

// สร้างเทกซ์เจอร์แสงฟุ้งไล่ระดับ Radial Gradient นุ่มนวล (ไม่เป็นวงรีแข็งๆ)
function createSoftGlowTexture(size = 256): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.28, 'rgba(255,255,255,0.55)');
    grad.addColorStop(0.62, 'rgba(255,255,255,0.16)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  return Texture.from(canvas);
}

// สร้างสไปรต์ชีต 8 เฟรมอนิเมะแยกพาเลตสีเครื่องแบบแก๊งคู่แข่ง (รักษาความคมและเงาอนิเมะครบ 100%)
function sliceSheetWithPalette(img: HTMLImageElement, palette: PaletteKind): Texture[] {
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [Texture.WHITE];

  ctx.drawImage(img, 0, 0);

  if (palette !== 'hero') {
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imageData.data;

    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a < 10) continue;
      let r = d[i];
      let g = d[i + 1];
      let b = d[i + 2];

      const isWarmAccent = r > g + 26 && r > b + 20;
      const isGoldAccent = r > 150 && g > 110 && b < 95;
      const isDarkCoat = r < 72 && g < 72 && b < 82;

      if (palette === 'brawler') {
        // แก๊งสายหมัด: เครื่องแบบกรมท่าเข้ม + แถบม่วงนีออน
        if (isWarmAccent || isGoldAccent) {
          r = Math.min(255, Math.round(r * 0.72 + 45));
          g = Math.round(g * 0.42);
          b = Math.min(255, Math.round(b * 0.7 + 165));
        } else if (isDarkCoat) {
          r = Math.round(r * 0.75);
          g = Math.round(g * 0.78);
          b = Math.min(255, Math.round(b * 1.25 + 16));
        }
      } else if (palette === 'bruiser') {
        // รุ่นพี่ไม้เบสบอล: เสื้อคลุมกากีดำ + แถบส้มทองดุดัน
        if (isWarmAccent) {
          r = Math.min(255, Math.round(r * 1.08));
          g = Math.min(255, Math.round(g * 1.35 + 42));
          b = Math.round(b * 0.45);
        } else if (isDarkCoat) {
          r = Math.min(255, Math.round(r * 1.05 + 12));
          g = Math.min(255, Math.round(g * 0.95 + 8));
          b = Math.round(b * 0.75);
        }
      } else if (palette === 'striker') {
        // นักวิ่งพุ่งชน: เครื่องแบบมิดไนท์บลู + แถบฟ้าไซอันความเร็วแสง
        if (isWarmAccent || isGoldAccent) {
          r = Math.round(r * 0.28);
          g = Math.min(255, Math.round(g * 1.35 + 110));
          b = Math.min(255, Math.round(b * 1.2 + 175));
        } else if (isDarkCoat) {
          r = Math.round(r * 0.65);
          g = Math.min(255, Math.round(g * 0.95 + 12));
          b = Math.min(255, Math.round(b * 1.35 + 24));
        }
      } else if (palette === 'boss') {
        // พี่สิงห์เหล็ก (บอสดาดฟ้า): เสื้อคลุมดำสนิทตัดแดงเพลิง-ทองอร่าม
        if (isWarmAccent) {
          r = Math.min(255, Math.round(r * 1.2 + 30));
          g = Math.round(g * 0.55);
          b = Math.round(b * 0.45);
        } else if (isDarkCoat) {
          r = Math.min(255, Math.round(r * 0.8 + 14));
          g = Math.round(g * 0.48);
          b = Math.round(b * 0.62);
        }
      }

      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
    }
    ctx.putImageData(imageData, 0, 0);
  }

  const baseTex = Texture.from(canvas);
  const frames: Texture[] = [];
  for (let i = 0; i < 8; i++) {
    frames.push(
      new Texture({
        source: baseTex.source,
        frame: new Rectangle(i * HERO_FRAME_W, 0, HERO_FRAME_W, HERO_FRAME_H)
      })
    );
  }
  return frames;
}

export class PixiArena {
  public readonly app = new Application();
  private readonly worldRoot = new Container();
  private readonly bgLayer = new Container();
  private readonly actorLayer = new Container();
  private readonly lightingLayer = new Container();

  private vfx!: VfxLayer;
  private softGlowTex!: Texture;
  private spriteSets: Record<PaletteKind, Texture[]> = {
    hero: [Texture.WHITE],
    brawler: [Texture.WHITE],
    bruiser: [Texture.WHITE],
    striker: [Texture.WHITE],
    boss: [Texture.WHITE]
  };

  private heroRoot = new Container();
  private heroShadow = new Graphics();
  private heroAura = new Graphics();
  private heroAim = new Graphics();
  private heroSprite!: Sprite;

  private enemyVisuals = new Map<string, EnemyVisual>();
  private renderedNodeId = '';
  private shakeSeed = 424242;

  public async init(host: HTMLElement): Promise<void> {
    await this.app.init({
      width: ARENA_WIDTH,
      height: ARENA_HEIGHT,
      backgroundColor: 0x070a14,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true
    });

    this.app.canvas.style.width = '100%';
    this.app.canvas.style.height = '100%';
    this.app.canvas.style.display = 'block';
    host.appendChild(this.app.canvas);

    this.softGlowTex = createSoftGlowTexture(256);
    this.vfx = new VfxLayer(ARENA_WIDTH, ARENA_HEIGHT);
    this.actorLayer.sortableChildren = true;

    this.worldRoot.addChild(this.bgLayer);
    this.worldRoot.addChild(this.vfx.groundContainer);
    this.worldRoot.addChild(this.actorLayer);
    this.worldRoot.addChild(this.vfx.worldContainer);
    this.worldRoot.addChild(this.lightingLayer);
    this.worldRoot.addChild(this.vfx.topContainer);
    this.app.stage.addChild(this.worldRoot);

    await this.loadCharacterSheets();
    this.setupHeroVisual();
    this.buildArenaBackdrop('gate_courtyard');
  }

  private async loadCharacterSheets(): Promise<void> {
    try {
      const img = await loadImage('./assets/sprites/leader_red_sheet.png');
      this.spriteSets.hero = sliceSheetWithPalette(img, 'hero');
      this.spriteSets.brawler = sliceSheetWithPalette(img, 'brawler');
      this.spriteSets.bruiser = sliceSheetWithPalette(img, 'bruiser');
      this.spriteSets.striker = sliceSheetWithPalette(img, 'striker');
      this.spriteSets.boss = sliceSheetWithPalette(img, 'boss');
    } catch {
      // fallback ถ้าภาพโหลดไม่ทัน
    }
  }

  private setupHeroVisual(): void {
    this.heroShadow.ellipse(0, 0, 28, 12).fill({ color: 0x020617, alpha: 0.72 });
    this.heroRoot.addChild(this.heroShadow);
    this.heroRoot.addChild(this.heroAura);
    this.heroRoot.addChild(this.heroAim);

    this.heroSprite = new Sprite(this.spriteSets.hero[0]);
    this.heroSprite.anchor.set(0.5, 0.9);
    this.heroSprite.scale.set(HERO_SCALE);
    this.heroRoot.addChild(this.heroSprite);
    this.actorLayer.addChild(this.heroRoot);
  }

  private addSoftLight(x: number, y: number, w: number, h: number, tint: number, alpha: number): void {
    const sp = new Sprite(this.softGlowTex);
    sp.anchor.set(0.5);
    sp.position.set(x, y);
    sp.width = w;
    sp.height = h;
    sp.tint = tint;
    sp.alpha = alpha;
    sp.blendMode = 'add';
    this.lightingLayer.addChild(sp);
  }

  // สร้างฉากลานโรงเรียนอนิเมะยามค่ำพร้อมแสงไฟไล่เฉดนุ่มนวลและเงาตึกเมืองไกลๆ
  private buildArenaBackdrop(nodeId: string): void {
    this.renderedNodeId = nodeId;
    this.bgLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.lightingLayer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const isBoss = nodeId === 'rooftop_boss';
    const isSoccer = nodeId === 'soccer_field';
    const isCafe = nodeId === 'cafeteria';
    const isHallway = nodeId === 'main_hallway';

    const skyTop = isBoss ? 0x190512 : isSoccer ? 0x05141a : 0x060916;
    const skyMid = isBoss ? 0x3b0a1f : isCafe ? 0x220f2b : isHallway ? 0x101333 : 0x0f1733;
    const floorBase = isBoss ? 0x150f1b : isSoccer ? 0x0d211b : isHallway ? 0x111528 : 0x0f1526;
    const lineAccent = isBoss ? 0xe11d48 : isSoccer ? 0x34d399 : isCafe ? 0xfb923c : 0x38bdf8;
    const lampColor = isBoss ? 0xf43f5e : isSoccer ? 0x38bdf8 : 0xfbbf24;

    const bg = new Graphics();

    // 1. ท้องฟ้ายามค่ำ + เงาตึกเมืองระยะไกล + ดาว
    bg.rect(0, 0, ARENA_WIDTH, 155).fill(skyTop);
    bg.rect(0, 68, ARENA_WIDTH, 88).fill({ color: skyMid, alpha: 0.72 });

    // เส้นขอบฟ้าเมืองยามค่ำระยะไกล (เพิ่มความลึกให้ฉาก)
    const skyline = [
      [12, 54, 48], [66, 36, 72], [110, 62, 44], [220, 48, 64],
      [350, 56, 76], [855, 60, 74], [950, 44, 58], [1035, 58, 82],
      [1140, 48, 66], [1205, 62, 52]
    ];
    for (const [sx, sw, sh] of skyline) {
      bg.rect(sx, 148 - sh, sw, sh).fill({ color: 0x090d1f, alpha: 0.75 });
    }

    for (let i = 0; i < 48; i++) {
      const sx = ((i * 197 + 41) % (ARENA_WIDTH - 40)) + 20;
      const sy = ((i * 73 + 17) % 102) + 8;
      const sr = i % 5 === 0 ? 1.8 : 1.1;
      bg.circle(sx, sy, sr).fill({ color: 0xe2e8f0, alpha: 0.45 + (i % 3) * 0.2 });
    }

    // พระจันทร์ (หรือ Blood Moon ในด่านบอสดาดฟ้า)
    const moonX = isBoss ? 640 : 1085;
    const moonY = isBoss ? 68 : 54;
    const moonR = isBoss ? 44 : 28;
    const moonCol = isBoss ? 0xf43f5e : 0xfef3c7;
    bg.circle(moonX, moonY, moonR).fill({ color: moonCol, alpha: 0.94 });
    if (!isBoss) {
      bg.circle(moonX + 9, moonY - 5, moonR * 0.82).fill(skyTop);
    }
    this.addSoftLight(moonX, moonY, moonR * 6.5, moonR * 6.5, moonCol, isBoss ? 0.38 : 0.24);

    // 2. อาคารเรียน RAN Academy + หน้าต่างเปิดไฟ
    if (!isBoss) {
      const drawBuilding = (bx: number, bw: number, bh: number) => {
        const by = 148 - bh;
        bg.rect(bx, by, bw, bh).fill(0x0a0e1d);
        bg.rect(bx, by, bw, 4).fill({ color: lineAccent, alpha: 0.5 });
        const cols = Math.floor((bw - 24) / 34);
        const rows = Math.floor((bh - 22) / 24);
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const lit = (r * 7 + c * 13 + bx) % 5 !== 0;
            const warm = (r + c) % 3 !== 0;
            bg.rect(bx + 14 + c * 34, by + 14 + r * 24, 22, 13).fill({
              color: lit ? (warm ? 0xfbbf24 : 0x38bdf8) : 0x151e36,
              alpha: lit ? 0.58 : 0.7
            });
          }
        }
      };
      drawBuilding(40, 340, 100);
      drawBuilding(410, 460, 116);
      drawBuilding(900, 340, 94);

      // ซุ้มประตูโรงเรียน + เสารั้ว
      bg.rect(545, 76, 190, 74).fill(0x080b18);
      bg.rect(545, 76, 190, 5).fill(0xe11d48);
      bg.rect(532, 86, 18, 64).fill(0x1e293b);
      bg.rect(730, 86, 18, 64).fill(0x1e293b);
      for (let gx = 562; gx <= 718; gx += 16) {
        bg.rect(gx, 90, 3, 58).fill({ color: 0x334155, alpha: 0.9 });
      }
      for (let fx = 20; fx < ARENA_WIDTH - 20; fx += 24) {
        if (fx > 525 && fx < 755) continue;
        bg.rect(fx, 118, 3, 30).fill({ color: 0x1e293b, alpha: 0.9 });
      }
      bg.rect(0, 122, 532, 3).fill(0x334155);
      bg.rect(748, 122, ARENA_WIDTH - 748, 3).fill(0x334155);
    } else {
      // ด่านบอสดาดฟ้า: รั้วลวดตาข่ายใต้จันทร์สีเลือด
      bg.rect(0, 134, ARENA_WIDTH, 18).fill(0x1e1022);
      for (let x = 0; x < ARENA_WIDTH; x += 28) {
        bg.moveTo(x, 78).lineTo(x + 28, 134).stroke({ width: 1.5, color: 0x64748b, alpha: 0.42 });
        bg.moveTo(x + 28, 78).lineTo(x, 134).stroke({ width: 1.5, color: 0x64748b, alpha: 0.42 });
      }
      for (let px = 60; px < ARENA_WIDTH; px += 160) {
        bg.rect(px, 72, 7, 68).fill(0x334155);
      }
      bg.rect(0, 74, ARENA_WIDTH, 5).fill(0xe11d48);
    }

    // 3. พื้นลานแอสฟัลต์ยามค่ำ 2.5D + Perspective Grid + สัญลักษณ์กลางลาน
    bg.rect(0, 145, ARENA_WIDTH, ARENA_HEIGHT - 145).fill(floorBase);
    bg.rect(0, 142, ARENA_WIDTH, 22).fill(0x1b253b);
    bg.rect(0, 163, ARENA_WIDTH, 3).fill({ color: lineAccent, alpha: 0.48 });

    for (let y = 185; y < ARENA_HEIGHT; y += 52) {
      bg.moveTo(0, y).lineTo(ARENA_WIDTH, y).stroke({ width: 1, color: 0x334155, alpha: 0.22 });
    }
    for (let x = 0; x <= ARENA_WIDTH; x += 96) {
      const topX = ARENA_WIDTH * 0.5 + (x - ARENA_WIDTH * 0.5) * 0.82;
      bg.moveTo(topX, 165).lineTo(x, ARENA_HEIGHT).stroke({ width: 1, color: 0x334155, alpha: 0.2 });
    }

    bg.roundRect(
      ARENA_MIN_X - 24,
      ARENA_MIN_Y + 8,
      ARENA_MAX_X - ARENA_MIN_X + 48,
      ARENA_MAX_Y - ARENA_MIN_Y + 12,
      18
    ).stroke({ width: 2.5, color: lineAccent, alpha: 0.26 });

    const cx = ARENA_WIDTH * 0.5;
    const cy = 382;
    bg.ellipse(cx, cy, 190, 94).fill({ color: lineAccent, alpha: 0.05 });
    bg.ellipse(cx, cy, 190, 94).stroke({ width: 2.5, color: lineAccent, alpha: 0.24 });
    bg.ellipse(cx, cy, 152, 74).stroke({ width: 1.5, color: 0xfacc15, alpha: 0.2 });
    for (let i = -3; i <= 3; i++) {
      bg.rect(cx + i * 32 - 9, 174, 18, 44).fill({ color: 0xe2e8f0, alpha: 0.14 });
    }

    this.bgLayer.addChild(bg);

    // ป้ายไฟนีออนบนซุ้มประตูโรงเรียน (ด่านบอสดาดฟ้าเปิดฟ้าโล่งให้พระจันทร์สีเลือดเด่นใต้แถบบอส)
    if (!isBoss) {
      const signText = new Text({
        text: '⚡ RAN ACADEMY',
        style: new TextStyle({
          fontFamily: '"Orbitron", "Kanit", sans-serif',
          fontSize: 15,
          fontWeight: '900',
          fill: '#facc15',
          letterSpacing: 2,
          dropShadow: { color: 0xfacc15, blur: 10, alpha: 0.9, distance: 0 }
        })
      });
      signText.anchor.set(0.5);
      signText.position.set(640, 102);
      this.bgLayer.addChild(signText);
    }

    // 4. เสาโคมไฟโรงเรียน + แสงฟุ้ง Soft Radial Gradient สะท้อนลงพื้นลาน (เนียนนุ่มระดับเกม WebGL)
    const lampXs = [155, 445, 835, 1125];
    const postG = new Graphics();
    for (const lx of lampXs) {
      postG.rect(lx - 3, 98, 6, 70).fill(0x1e293b);
      postG.roundRect(lx - 12, 94, 24, 8, 4).fill(lampColor);

      this.addSoftLight(lx, 98, 150, 150, lampColor, 0.38);
      this.addSoftLight(lx, 98, 42, 42, 0xffffff, 0.55);
      this.addSoftLight(lx, 228, 360, 155, lampColor, 0.2);
    }
    // แสงบรรยากาศกลางลานจางๆ
    this.addSoftLight(cx, cy, 520, 260, lineAccent, isBoss ? 0.16 : 0.1);

    const vig = new Graphics();
    vig.rect(0, 0, ARENA_WIDTH, 46).fill({ color: 0x020617, alpha: 0.42 });
    vig.rect(0, ARENA_HEIGHT - 128, ARENA_WIDTH, 128).fill({ color: 0x020617, alpha: 0.52 });
    this.bgLayer.addChild(postG);
    this.lightingLayer.addChild(vig);
  }

  private createEnemyVisual(enemy: EnemyState): EnemyVisual {
    const root = new Container();
    const shadow = new Graphics();
    const aura = new Graphics();
    const sprite = new Sprite(this.spriteSets[enemy.kind][0]);
    sprite.anchor.set(0.5, 0.9);
    const weapon = new Graphics();
    const hpBar = new Graphics();
    const statusG = new Graphics();

    root.addChild(shadow);
    root.addChild(aura);
    root.addChild(sprite);
    root.addChild(weapon);
    root.addChild(statusG);
    root.addChild(hpBar);

    let nameLabel: Text | undefined;
    if (enemy.kind === 'boss') {
      nameLabel = new Text({
        text: '👑 พี่สิงห์เหล็ก',
        style: new TextStyle({
          fontFamily: '"Kanit", sans-serif',
          fontSize: 16,
          fontWeight: '800',
          fill: '#facc15',
          stroke: { color: 0x090b14, width: 4 }
        })
      });
      nameLabel.anchor.set(0.5);
      nameLabel.position.set(0, -172);
      root.addChild(nameLabel);
    }

    this.actorLayer.addChild(root);
    return { root, shadow, aura, sprite, weapon, hpBar, statusG, nameLabel, kind: enemy.kind };
  }

  private updateEnemyVisual(vis: EnemyVisual, en: EnemyState): void {
    const isBoss = en.kind === 'boss';
    const isBruiser = en.kind === 'bruiser';
    const isStriker = en.kind === 'striker';

    const baseScale = isBoss ? 1.3 : isBruiser ? 0.96 : isStriker ? 0.8 : 0.78;
    const scaleX = baseScale * (isBruiser ? 1.12 : 1) * en.facing;
    const scaleY = baseScale;

    const frames = this.spriteSets[en.kind];
    let frameIdx = 0;
    if (en.windupTimer > 0) {
      frameIdx = en.windupTimer < 0.2 ? 7 : 6;
    } else if (en.stunTimer <= 0) {
      frameIdx = 2 + (Math.floor(en.animTime * (isStriker ? 12 : 8.5)) % 4);
    }
    vis.sprite.texture = frames[frameIdx] ?? frames[0];
    vis.sprite.scale.set(scaleX, scaleY);
    vis.sprite.rotation = en.windupTimer > 0 ? en.facing * -0.1 : Math.sin(en.animTime * 8) * 0.04;

    if (en.hitFlashTimer > 0) {
      vis.sprite.tint = 0xffb4c0;
    } else if (en.stunTimer > 0) {
      vis.sprite.tint = 0x7dd3fc;
    } else if (en.windupTimer > 0) {
      vis.sprite.tint = 0xfef08a;
    } else {
      vis.sprite.tint = 0xffffff;
    }

    // เงาพื้น + วงออร่าบ่งบอกคลาสศัตรู
    const rimColor = isBoss
      ? en.bossPhase === 2
        ? 0xfacc15
        : 0xe11d48
      : isBruiser
      ? 0xf59e0b
      : isStriker
      ? 0x38bdf8
      : 0xa855f7;

    vis.shadow.clear();
    vis.shadow.ellipse(0, 0, 26 * baseScale, 11 * baseScale).fill({ color: 0x020617, alpha: 0.72 });

    vis.aura.clear();
    vis.aura.ellipse(0, 0, 30 * baseScale, 13 * baseScale).stroke({
      width: isBoss ? 3.5 : 2,
      color: rimColor,
      alpha: isBoss ? 0.85 : 0.55
    });
    if (isBoss && en.bossPhase === 2) {
      const pulse = 44 + Math.sin(en.animTime * 11) * 7;
      vis.aura.ellipse(0, 0, pulse, pulse * 0.42).stroke({ width: 3, color: 0xfacc15, alpha: 0.85 });
      vis.aura.ellipse(0, 0, pulse * 0.85, pulse * 0.36).fill({ color: 0xe11d48, alpha: 0.16 });
    }

    // อาวุธเด่นประจำคลาส (ไม้เบสบอลเหล็ก / กระบองหนามพี่สิงห์เหล็ก / มีดความเร็วแสง)
    const w = vis.weapon;
    w.clear();
    const windup = en.windupTimer > 0;
    if (isBruiser || isBoss) {
      const len = isBoss ? 72 : 48;
      w.position.set(en.facing * 22 * baseScale, -56 * baseScale);
      w.rotation = windup ? en.facing * -1.15 : en.facing * 0.35;
      w.roundRect(-3.5, -len, 7, len, 3).fill(0x334155).stroke({ width: 2, color: windup ? 0xfacc15 : rimColor });
      w.circle(0, -len + 7, isBoss ? 10 : 6.5).fill(windup ? 0xfacc15 : rimColor);
    } else if (isStriker) {
      w.position.set(en.facing * 18 * baseScale, -46 * baseScale);
      w.rotation = windup ? en.facing * -0.4 : 0;
      w.poly([0, -2, en.facing * 26, -8, en.facing * 16, 4]).fill({ color: 0x38bdf8, alpha: 0.9 });
    }

    // หลอดเลือดเหนือหัว
    const hp = vis.hpBar;
    hp.clear();
    const barW = isBoss ? 108 : 52;
    const barH = isBoss ? 9 : 6;
    const barY = isBoss ? -156 : -118 * baseScale;
    const pct = Math.max(0, en.hp / en.maxHp);
    hp.rect(-barW * 0.5, barY, barW, barH).fill({ color: 0x090b14, alpha: 0.88 });
    hp.rect(-barW * 0.5 + 1, barY + 1, (barW - 2) * pct, barH - 2).fill(isBoss ? 0xe11d48 : rimColor);
    hp.rect(-barW * 0.5, barY, barW, barH).stroke({ width: 1, color: 0x64748b, alpha: 0.85 });

    // เอฟเฟกต์สถานะ Stun / Burn
    const st = vis.statusG;
    st.clear();
    if (en.stunTimer > 0) {
      for (let i = 0; i < 3; i++) {
        const a = en.animTime * 9 + (i * Math.PI * 2) / 3;
        st.circle(Math.cos(a) * 18 * baseScale, -108 * baseScale + Math.sin(a) * 5, 3.5).fill(0x38bdf8);
      }
    }
    if (en.burnTimer > 0) {
      st.circle(Math.sin(en.animTime * 16) * 10, -52 * baseScale, 8).fill({ color: 0xf97316, alpha: 0.65 });
      st.circle(0, -60 * baseScale, 4.5).fill({ color: 0xfef08a, alpha: 0.9 });
    }
  }

  private nextShakeOffset(mag: number): number {
    this.shakeSeed = (this.shakeSeed + 0x6d2b79f5) >>> 0;
    const r = ((this.shakeSeed ^ (this.shakeSeed >>> 15)) >>> 0) / 4294967296;
    return (r * 2 - 1) * mag;
  }

  public sync(state: GameState, events: readonly GameEvent[], dt: number): void {
    if (state.currentNodeId !== this.renderedNodeId) {
      this.buildArenaBackdrop(state.currentNodeId);
    }

    const heroTex = this.heroSprite.texture;
    for (const ev of events) {
      this.vfx.handleEvent(ev, heroTex, HERO_SCALE);
    }

    // 1. อัปเดตพระเอก "เสือ (Tiger)" ด้วยสไปรต์ 8 เฟรม
    const p = state.player;
    this.heroRoot.position.set(p.x, p.y);
    this.heroRoot.zIndex = p.y;

    let frameIdx = 0;
    if (p.attackAnimTimer > 0) {
      frameIdx = p.attackAnimTimer > 0.1 ? 6 : 7;
    } else if (p.animState === 'dash') {
      frameIdx = 6;
    } else if (p.animState === 'run') {
      frameIdx = 2 + (Math.floor(p.animTime * 11) % 4);
    } else {
      frameIdx = Math.floor(p.animTime * 3.2) % 2;
    }
    this.heroSprite.texture = this.spriteSets.hero[frameIdx] ?? this.spriteSets.hero[0];

    const breathe = p.animState === 'idle' ? 1 + Math.sin(p.animTime * 5) * 0.025 : 1;
    const dashStretch = p.dashTimer > 0 ? 1.18 : 1;
    this.heroSprite.scale.set(p.facing * HERO_SCALE * dashStretch, HERO_SCALE * breathe);
    this.heroSprite.rotation = p.animState === 'run' ? p.facing * 0.06 : p.dashTimer > 0 ? p.facing * 0.16 : 0;

    if (p.hitFlashTimer > 0) {
      this.heroSprite.tint = 0xff6b81;
    } else if (p.iframeTimer > 0) {
      this.heroSprite.tint = 0xbae6fd;
    } else {
      this.heroSprite.tint = 0xffffff;
    }
    this.heroSprite.alpha = p.iframeTimer > 0 ? 0.8 : 1;

    // วงเล็งบนพื้นสไตล์ Hades + ออร่าเกราะ/Overdrive/Haste
    this.heroAim.clear();
    const aimR = 42;
    const ax = Math.cos(p.aimAngle) * aimR;
    const ay = Math.sin(p.aimAngle) * aimR * 0.62;
    const aimCol = p.overdrive >= p.maxOverdrive ? 0xfacc15 : 0x38bdf8;
    this.heroAim
      .circle(ax, ay, 4.5)
      .fill({ color: aimCol, alpha: 0.92 })
      .moveTo(ax * 0.65, ay * 0.65)
      .lineTo(ax * 1.25, ay * 1.25)
      .stroke({ width: 2.5, color: aimCol, alpha: 0.85 });

    this.heroAura.clear();
    // วงฐานสีทองแดงอ่อนให้เห็นตัวผู้เล่นชัดท่ามกลางฝูงศัตรู
    this.heroAura.ellipse(0, 0, 29, 12).stroke({ width: 2, color: 0xfacc15, alpha: 0.45 });
    if (p.overdrive >= p.maxOverdrive) {
      const pulse = 36 + Math.sin(state.time * 10) * 5;
      this.heroAura.ellipse(0, 0, pulse, pulse * 0.45).stroke({ width: 3.5, color: 0xfacc15, alpha: 0.95 });
      this.heroAura.ellipse(0, 0, pulse * 0.8, pulse * 0.35).fill({ color: 0xfacc15, alpha: 0.18 });
    }
    if (p.shield > 0) {
      this.heroAura.circle(0, -48, 50).stroke({ width: 3, color: 0x22d3ee, alpha: 0.85 });
      this.heroAura.circle(0, -48, 50).fill({ color: 0x22d3ee, alpha: 0.12 });
    }
    if (p.hasteTimer > 0) {
      this.heroAura.ellipse(0, 0, 38, 16).stroke({ width: 2.5, color: 0x4ade80, alpha: 0.82 });
    }

    // 2. อัปเดตศัตรูทั้งหมด + Depth Sort ตามแกน Y (2.5D)
    const aliveIds = new Set<string>();
    for (const en of state.enemies) {
      aliveIds.add(en.id);
      let vis = this.enemyVisuals.get(en.id);
      if (!vis) {
        vis = this.createEnemyVisual(en);
        this.enemyVisuals.set(en.id, vis);
      }
      vis.root.position.set(en.x, en.y);
      vis.root.zIndex = en.y;
      this.updateEnemyVisual(vis, en);
    }

    for (const [id, vis] of this.enemyVisuals) {
      if (!aliveIds.has(id)) {
        vis.root.destroy({ children: true });
        this.enemyVisuals.delete(id);
      }
    }

    // 3. วาดวงเตือนแดง กระสุนไฟ และอัปเดตเอฟเฟกต์ VFX
    this.vfx.renderTelegraphs(state.telegraphs, state.time);
    this.vfx.renderProjectiles(state.projectiles);
    this.vfx.update(dt, state.time);

    // 4. สั่นกล้อง Screen Shake เมื่อฟันโดนหรือระเบิดท่าไม้ตาย
    if (state.screenShake > 0.3) {
      this.worldRoot.position.set(
        this.nextShakeOffset(state.screenShake),
        this.nextShakeOffset(state.screenShake)
      );
    } else {
      this.worldRoot.position.set(0, 0);
    }
  }

  public clientToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.app.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: ARENA_WIDTH * 0.5, y: ARENA_HEIGHT * 0.5 };
    return {
      x: ((clientX - rect.left) / rect.width) * ARENA_WIDTH,
      y: ((clientY - rect.top) / rect.height) * ARENA_HEIGHT
    };
  }
}
