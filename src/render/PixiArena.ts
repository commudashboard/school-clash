// ตัวเรนเดอร์ฉากลานโรงเรียนยามค่ำ 2.5D ด้วย PixiJS 8 WebGL
// ใช้โครงกระดูกอนิเมะ 15 ข้อต่อ (AnimeRig) เพื่อให้ท่าเดิน วิ่ง ง้าง ฟันคอมโบ และท่าทุบของบอส/ศัตรูขยับจริง 60fps

import { Application, Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import {
  ARENA_HEIGHT,
  ARENA_MAX_X,
  ARENA_MAX_Y,
  ARENA_MIN_X,
  ARENA_MIN_Y,
  ARENA_WIDTH
} from '../game/logic';
import type { EnemyKind, EnemyState, GameEvent, GameState } from '../game/types';
import { AnimeRig } from './AnimeRig';
import { VfxLayer } from './VfxLayer';

interface EnemyVisual {
  root: Container;
  shadow: Graphics;
  aura: Graphics;
  rig: AnimeRig;
  hpBar: Graphics;
  statusG: Graphics;
  nameLabel?: Text;
  kind: EnemyKind;
}

// สร้างเทกซ์เจอร์แสงฟุ้งไล่ระดับ Radial Gradient นุ่มนวล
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

export class PixiArena {
  public readonly app = new Application();
  private readonly worldRoot = new Container();
  private readonly bgLayer = new Container();
  private readonly actorLayer = new Container();
  private readonly lightingLayer = new Container();

  private vfx!: VfxLayer;
  private softGlowTex!: Texture;

  private heroRoot = new Container();
  private heroShadow = new Graphics();
  private heroAura = new Graphics();
  private heroAim = new Graphics();
  private heroRig!: AnimeRig;
  private dashGhostAccum = 0;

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

    this.setupHeroVisual();
    this.buildArenaBackdrop('gate_courtyard');
  }

  private setupHeroVisual(): void {
    this.heroShadow.ellipse(0, 0, 28, 11).fill({ color: 0x020617, alpha: 0.72 });
    this.heroRoot.addChild(this.heroShadow);
    this.heroRoot.addChild(this.heroAura);
    this.heroRoot.addChild(this.heroAim);

    this.heroRig = new AnimeRig('hero', 0.96);
    this.heroRoot.addChild(this.heroRig.root);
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

    // 3. พื้นลานแอสฟัลต์ยามค่ำ 2.5D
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

    const lampXs = [155, 445, 835, 1125];
    const postG = new Graphics();
    for (const lx of lampXs) {
      postG.rect(lx - 3, 98, 6, 70).fill(0x1e293b);
      postG.roundRect(lx - 12, 94, 24, 8, 4).fill(lampColor);

      this.addSoftLight(lx, 98, 150, 150, lampColor, 0.38);
      this.addSoftLight(lx, 98, 42, 42, 0xffffff, 0.55);
      this.addSoftLight(lx, 228, 360, 155, lampColor, 0.2);
    }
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
    const scale = enemy.kind === 'boss' ? 1.38 : enemy.kind === 'bruiser' ? 1.06 : 0.92;
    const rig = new AnimeRig(enemy.kind, scale);
    const hpBar = new Graphics();
    const statusG = new Graphics();

    root.addChild(shadow);
    root.addChild(aura);
    root.addChild(rig.root);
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
      nameLabel.position.set(0, -206);
      root.addChild(nameLabel);
    }

    this.actorLayer.addChild(root);
    return { root, shadow, aura, rig, hpBar, statusG, nameLabel, kind: enemy.kind };
  }

  private updateEnemyVisual(vis: EnemyVisual, en: EnemyState, dt: number): void {
    const isBoss = en.kind === 'boss';
    const isBruiser = en.kind === 'bruiser';
    const isStriker = en.kind === 'striker';
    const baseScale = isBoss ? 1.38 : isBruiser ? 1.06 : 0.92;

    const footstep = vis.rig.updateEnemy(en, dt);
    if (footstep) {
      this.vfx.spawnFootDust(en.x, en.y, isBoss ? 0xe11d48 : 0x64748b);
    }

    if (en.hitFlashTimer > 0) {
      vis.rig.setTint(0xffb4c0, 1);
    } else if (en.stunTimer > 0) {
      vis.rig.setTint(0x7dd3fc, 1);
    } else if (en.windupTimer > 0) {
      vis.rig.setTint(0xfef08a, 1);
    } else {
      vis.rig.setTint(0xffffff, 1);
    }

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
    vis.shadow.ellipse(0, 0, 26 * baseScale, 10 * baseScale).fill({ color: 0x020617, alpha: 0.72 });

    vis.aura.clear();
    vis.aura.ellipse(0, 0, 30 * baseScale, 12 * baseScale).stroke({
      width: isBoss ? 3.5 : 2,
      color: rimColor,
      alpha: isBoss ? 0.85 : 0.55
    });
    if (isBoss && en.bossPhase === 2) {
      const pulse = 48 + Math.sin(en.animTime * 11) * 7;
      vis.aura.ellipse(0, 0, pulse, pulse * 0.42).stroke({ width: 3, color: 0xfacc15, alpha: 0.85 });
      vis.aura.ellipse(0, 0, pulse * 0.85, pulse * 0.36).fill({ color: 0xe11d48, alpha: 0.16 });
    }

    const hp = vis.hpBar;
    hp.clear();
    const barW = isBoss ? 114 : 54;
    const barH = isBoss ? 9 : 6;
    const barY = isBoss ? -190 : -136 * baseScale;
    const pct = Math.max(0, en.hp / en.maxHp);
    hp.rect(-barW * 0.5, barY, barW, barH).fill({ color: 0x090b14, alpha: 0.88 });
    hp.rect(-barW * 0.5 + 1, barY + 1, (barW - 2) * pct, barH - 2).fill(isBoss ? 0xe11d48 : rimColor);
    hp.rect(-barW * 0.5, barY, barW, barH).stroke({ width: 1, color: 0x64748b, alpha: 0.85 });

    const st = vis.statusG;
    st.clear();
    if (en.stunTimer > 0) {
      for (let i = 0; i < 3; i++) {
        const a = en.animTime * 9 + (i * Math.PI * 2) / 3;
        st.circle(Math.cos(a) * 18 * baseScale, -108 * baseScale + Math.sin(a) * 5, 3.5).fill(0x38bdf8);
      }
    }
    if (en.burnTimer > 0) {
      st.circle(Math.sin(en.animTime * 16) * 10, -56 * baseScale, 8).fill({ color: 0xf97316, alpha: 0.65 });
      st.circle(0, -64 * baseScale, 4.5).fill({ color: 0xfef08a, alpha: 0.9 });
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

    for (const ev of events) {
      this.vfx.handleEvent(ev);
    }

    // 1. อัปเดตโครงกระดูกอนิเมะ 15 ข้อต่อของพระเอก "เสือ (Tiger)"
    const p = state.player;
    this.heroRoot.position.set(p.x, p.y);
    this.heroRoot.zIndex = p.y;

    const footstep = this.heroRig.updateHero(p, dt);
    if (footstep) {
      this.vfx.spawnFootDust(p.x, p.y, p.hasteTimer > 0 ? 0x4ade80 : 0x94a3b8);
    }

    // ทิ้งเงาภาพติดตาต่อเนื่องระหว่าง Dash
    if (p.dashTimer > 0) {
      this.dashGhostAccum += dt;
      if (this.dashGhostAccum >= 0.045) {
        this.dashGhostAccum = 0;
        this.vfx.spawnDashSilhouette(p.x, p.y, p.facing, 0xf43f5e);
      }
    } else {
      this.dashGhostAccum = 0;
    }

    if (p.hitFlashTimer > 0) {
      this.heroRig.setTint(0xff6b81, 1);
    } else if (p.iframeTimer > 0) {
      this.heroRig.setTint(0xbae6fd, 0.8);
    } else {
      this.heroRig.setTint(0xffffff, 1);
    }

    // วงเล็งบนพื้นสไตล์ Hades + ออร่าเกราะ/Overdrive/Haste
    this.heroAim.clear();
    const aimR = 44;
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
    this.heroAura.ellipse(0, 0, 29, 12).stroke({ width: 2, color: 0xfacc15, alpha: 0.45 });
    if (p.overdrive >= p.maxOverdrive) {
      const pulse = 36 + Math.sin(state.time * 10) * 5;
      this.heroAura.ellipse(0, 0, pulse, pulse * 0.45).stroke({ width: 3.5, color: 0xfacc15, alpha: 0.95 });
      this.heroAura.ellipse(0, 0, pulse * 0.8, pulse * 0.35).fill({ color: 0xfacc15, alpha: 0.18 });
    }
    if (p.shield > 0) {
      this.heroAura.circle(0, -52, 54).stroke({ width: 3, color: 0x22d3ee, alpha: 0.85 });
      this.heroAura.circle(0, -52, 54).fill({ color: 0x22d3ee, alpha: 0.12 });
    }
    if (p.hasteTimer > 0) {
      this.heroAura.ellipse(0, 0, 38, 16).stroke({ width: 2.5, color: 0x4ade80, alpha: 0.82 });
    }

    // 2. อัปเดตโครงกระดูกอนิเมะของศัตรูทั้งหมด + Depth Sort ตามแกน Y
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
      this.updateEnemyVisual(vis, en, dt);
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

    // 4. สั่นกล้อง Screen Shake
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
