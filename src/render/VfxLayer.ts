// เลเยอร์เอฟเฟกต์ WebGL Additive ของ RAN Academy: Overdrive
// เส้นฟันดาบโค้งคมกริบสไตล์ Hades, สายฟ้าลูกโซ่, วงเตือนสีแดงบนพื้น, Afterimage, ตัวเลขดาเมจ และกลีบซากุระยามค่ำ

import { Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import type { GameEvent, Projectile, TelegraphZone } from '../game/types';

interface SlashEffect {
  g: Graphics;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  rotSpeed: number;
}

interface LineEffect {
  g: Graphics;
  life: number;
  maxLife: number;
}

interface RingEffect {
  g: Graphics;
  x: number;
  y: number;
  startR: number;
  endR: number;
  color: number;
  thickness: number;
  life: number;
  maxLife: number;
}

interface AfterimageEffect {
  sprite: Sprite;
  life: number;
  maxLife: number;
}

interface Particle {
  g: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  life: number;
  maxLife: number;
  rotSpeed: number;
}

interface FloatingNumber {
  text: Text;
  vy: number;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface SakuraPetal {
  g: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  rotSpeed: number;
}

export class VfxLayer {
  public readonly groundContainer = new Container();
  public readonly worldContainer = new Container();
  public readonly topContainer = new Container();

  private readonly telegraphG = new Graphics();
  private readonly projectileG = new Graphics();
  private readonly flashOverlay = new Graphics();

  private slashes: SlashEffect[] = [];
  private lines: LineEffect[] = [];
  private rings: RingEffect[] = [];
  private afterimages: AfterimageEffect[] = [];
  private particles: Particle[] = [];
  private floatingNumbers: FloatingNumber[] = [];
  private petals: SakuraPetal[] = [];
  private flashAlpha = 0;
  private flashColor = 0xffffff;
  private vfxSeed = 918273;

  constructor(private readonly width: number, private readonly height: number) {
    this.groundContainer.addChild(this.telegraphG);
    this.worldContainer.addChild(this.projectileG);

    this.flashOverlay.rect(0, 0, width, height).fill(0xffffff);
    this.flashOverlay.alpha = 0;
    this.flashOverlay.blendMode = 'add';
    this.topContainer.addChild(this.flashOverlay);

    this.initSakuraPetals();
  }

  private rand(): number {
    this.vfxSeed = (this.vfxSeed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.vfxSeed ^ (this.vfxSeed >>> 15), 1 | this.vfxSeed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private initSakuraPetals(): void {
    // กลีบซากุระสีชมพูอ่อนลอยผ่านแสงจันทร์ยามค่ำ
    for (let i = 0; i < 24; i++) {
      const g = new Graphics();
      const s = 3 + this.rand() * 3.2;
      g.ellipse(0, 0, s, s * 0.48).fill({ color: i % 3 === 0 ? 0xfda4af : 0xf472b6, alpha: 0.68 });
      const petal: SakuraPetal = {
        g,
        x: this.rand() * this.width,
        y: this.rand() * this.height,
        vx: -20 - this.rand() * 26,
        vy: 14 + this.rand() * 18,
        phase: this.rand() * Math.PI * 2,
        rotSpeed: (this.rand() - 0.5) * 3.2
      };
      g.position.set(petal.x, petal.y);
      this.topContainer.addChild(g);
      this.petals.push(petal);
    }
  }

  public clearTransient(): void {
    this.telegraphG.clear();
    this.projectileG.clear();
  }

  public spawnFootDust(x: number, y: number, color = 0x94a3b8): void {
    for (let i = 0; i < 3; i++) {
      const g = new Graphics();
      const r = 3 + this.rand() * 3.5;
      g.circle(0, 0, r).fill({ color, alpha: 0.45 });
      g.position.set(x + (this.rand() - 0.5) * 14, y + (this.rand() - 0.5) * 4);
      this.groundContainer.addChild(g);
      const maxLife = 0.24 + this.rand() * 0.14;
      this.particles.push({
        g,
        x: g.x,
        y: g.y,
        vx: (this.rand() - 0.5) * 38,
        vy: -16 - this.rand() * 18,
        gravity: 30,
        life: maxLife,
        maxLife,
        rotSpeed: 0
      });
    }
  }

  public spawnDashSilhouette(x: number, y: number, facing: 1 | -1, color = 0xf43f5e): void {
    const g = new Graphics();
    // เงาร่างพุ่งตัวต่ำสไตล์อนิเมะ + เส้นความเร็วลากยาว
    g.poly([
      -18 * facing, -10,
      -8 * facing, -54,
      14 * facing, -72,
      24 * facing, -62,
      10 * facing, -36,
      20 * facing, -6
    ]).fill({ color, alpha: 0.42 });
    g.moveTo(-42 * facing, -46).lineTo(14 * facing, -46).stroke({ width: 3, color, alpha: 0.65 });
    g.moveTo(-34 * facing, -28).lineTo(12 * facing, -28).stroke({ width: 2, color: 0xffffff, alpha: 0.55 });
    g.position.set(x, y);
    g.blendMode = 'add';
    this.worldContainer.addChild(g);
    this.lines.push({ g, life: 0.24, maxLife: 0.24 });
  }

  public spawnAfterimage(texture: Texture, x: number, y: number, scaleX: number, scaleY: number, tint = 0xf43f5e): void {
    const sp = new Sprite(texture);
    sp.anchor.set(0.5, 0.9);
    sp.position.set(x, y);
    sp.scale.set(scaleX, scaleY);
    sp.tint = tint;
    sp.alpha = 0.58;
    sp.blendMode = 'add';
    this.worldContainer.addChild(sp);
    this.afterimages.push({ sprite: sp, life: 0.25, maxLife: 0.25 });
  }

  public triggerScreenFlash(color = 0xffffff, alpha = 0.42): void {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
  }

  public handleEvent(ev: GameEvent): void {
    switch (ev.type) {
      case 'slash':
        this.spawnSlashArc(ev.x, ev.y - 34, ev.angle, ev.step, ev.range, ev.arcDeg);
        break;
      case 'dash':
        for (let i = 0; i < 4; i++) {
          const offset = i * 26;
          this.spawnDashSilhouette(
            ev.x - ev.dirX * offset * 0.55,
            ev.y - ev.dirY * offset * 0.55,
            ev.dirX >= 0 ? 1 : -1,
            ev.isPiercer ? 0xc084fc : 0xf43f5e
          );
        }
        this.spawnBurst(ev.x, ev.y - 26, 8, ev.isPiercer ? 0xc084fc : 0xf43f5e, 150);
        break;
      case 'hit':
        this.spawnFloatingNumber(ev.x, ev.y - 12, String(ev.amount), ev.crit, ev.colorHex ?? '#ffffff');
        this.spawnBurst(ev.x, ev.y + 8, ev.crit ? 12 : 6, ev.crit ? 0xfacc15 : 0x38bdf8, ev.crit ? 220 : 145);
        break;
      case 'enemyKo':
        this.spawnRing(ev.x, ev.y - 24, 14, ev.kind === 'boss' ? 220 : 82, ev.kind === 'boss' ? 0xfacc15 : 0xf43f5e, 4, 0.36);
        this.spawnBurst(ev.x, ev.y - 26, ev.kind === 'boss' ? 38 : 16, ev.kind === 'boss' ? 0xfacc15 : 0xf43f5e, 270);
        if (ev.kind === 'boss') this.triggerScreenFlash(0xfacc15, 0.52);
        break;
      case 'playerHurt':
        this.spawnFloatingNumber(ev.x, ev.y - 52, `-${ev.amount}`, true, '#ff4d6d');
        this.triggerScreenFlash(0xe11d48, 0.28);
        break;
      case 'shieldBlock':
        this.spawnRing(ev.x, ev.y - 30, 26, 76, 0x22d3ee, 4, 0.28);
        if (ev.reflected > 0) {
          this.spawnFloatingNumber(ev.x, ev.y - 62, `COUNTER ${ev.reflected}!`, true, '#22d3ee');
        }
        break;
      case 'chainLightning':
        this.spawnLightningBolt(ev.points, 0x38bdf8, 0.36);
        break;
      case 'cyclone':
        this.spawnCycloneEffect(ev.x, ev.y - 28, ev.radius);
        break;
      case 'piercer':
        this.spawnPiercerTrail(ev.fromX, ev.fromY - 30, ev.toX, ev.toY - 30);
        break;
      case 'thunderStep':
        this.spawnLightningBolt(
          [
            { x: ev.fromX, y: ev.fromY - 28 },
            { x: ev.toX, y: ev.toY - 28 }
          ],
          0x60a5fa,
          0.34
        );
        this.spawnRing(ev.toX, ev.toY - 14, 22, ev.radius, 0x38bdf8, 5, 0.32);
        this.spawnBurst(ev.toX, ev.toY - 24, 18, 0x60a5fa, 240);
        break;
      case 'overdriveBlast':
        this.triggerScreenFlash(0xfacc15, 0.62);
        this.spawnRing(ev.x, ev.y - 24, 30, 560, 0xfacc15, 9, 0.45);
        this.spawnRing(ev.x, ev.y - 24, 20, 460, 0x38bdf8, 5, 0.4);
        for (const t of ev.targets) {
          this.spawnLightningBolt(
            [
              { x: t.x + (this.rand() - 0.5) * 32, y: 10 },
              { x: t.x, y: t.y - 18 }
            ],
            0xfacc15,
            0.48
          );
          this.spawnBurst(t.x, t.y - 24, 16, 0xfacc15, 290);
        }
        break;
      case 'telegraphDetonate':
        this.spawnRing(ev.x, ev.y, 16, ev.radius, 0xef4444, 5, 0.25);
        this.spawnBurst(ev.x, ev.y, 12, 0xfb7185, 190);
        break;
      case 'bossPhase2':
        this.triggerScreenFlash(0xe11d48, 0.52);
        this.spawnRing(ev.x, ev.y - 30, 30, 340, 0xe11d48, 8, 0.55);
        this.spawnFloatingNumber(ev.x, ev.y - 105, 'PHASE 2 · คลั่ง!', true, '#facc15');
        break;
      case 'heal':
        this.spawnFloatingNumber(ev.x, ev.y - 58, `+${ev.amount} HP`, true, '#4ade80');
        this.spawnRing(ev.x, ev.y - 24, 18, 68, 0x4ade80, 3, 0.35);
        break;
      default:
        break;
    }
  }

  // เส้นฟันดาบโค้งเรียวคมสไตล์อนิเมะ (ปลายแหลมเรียว ไม่หนาเป็นก้อนกลม)
  private spawnSlashArc(x: number, y: number, angle: number, step: 1 | 2 | 3, range: number, arcDeg: number): void {
    const g = new Graphics();
    const halfArc = ((arcDeg * Math.PI) / 180) * 0.5;
    const outerR = range * 1.04;
    const maxThickness = step === 3 ? 22 : 15;
    const segments = 20;

    const glowColor = step === 3 ? 0xfacc15 : step === 2 ? 0xf43f5e : 0x38bdf8;
    const midColor = step === 3 ? 0xf43f5e : step === 2 ? 0xfb7185 : 0x7dd3fc;

    const drawRazorArc = (rOut: number, thickness: number, color: number, alpha: number) => {
      const pts: number[] = [];
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const a = -halfArc + t * halfArc * 2;
        pts.push(Math.cos(a) * rOut, Math.sin(a) * rOut);
      }
      for (let i = segments; i >= 0; i--) {
        const t = i / segments;
        const a = -halfArc + t * halfArc * 2;
        // ปลายทั้งสองด้านเรียวแหลม (sin^1.3) เพื่อให้คมเหมือนดาบฟันอากาศ
        const taper = Math.pow(Math.sin(t * Math.PI), 1.35);
        const rIn = rOut - thickness * taper;
        pts.push(Math.cos(a) * rIn, Math.sin(a) * rIn);
      }
      g.poly(pts).fill({ color, alpha });
    };

    drawRazorArc(outerR + 6, maxThickness * 1.55, glowColor, 0.28);
    drawRazorArc(outerR + 1, maxThickness, midColor, 0.68);
    drawRazorArc(outerR, maxThickness * 0.38, 0xffffff, 0.96);

    g.position.set(x, y);
    g.rotation = angle;
    g.blendMode = 'add';
    this.worldContainer.addChild(g);

    const dir = step === 2 ? -1 : 1;
    this.slashes.push({
      g,
      life: step === 3 ? 0.22 : 0.16,
      maxLife: step === 3 ? 0.22 : 0.16,
      startScale: 0.88,
      endScale: step === 3 ? 1.15 : 1.05,
      rotSpeed: dir * (step === 3 ? 6.2 : 3.8)
    });
  }

  private spawnCycloneEffect(x: number, y: number, radius: number): void {
    // วงคลื่นคมกริบ + คมดาบโค้งบาง 2 แฉก (โปร่งกลาง เห็นตัวละครหมุนฟันชัดเจน)
    this.spawnRing(x, y, 28, radius, 0xf43f5e, 5, 0.32);
    this.spawnRing(x, y, 16, radius * 0.78, 0xfacc15, 3, 0.26);
    this.spawnSlashArc(x, y, 0, 3, radius * 0.96, 155);
    this.spawnSlashArc(x, y, Math.PI, 2, radius * 0.88, 145);
    this.spawnBurst(x, y, 16, 0xf43f5e, 250);
  }

  private spawnPiercerTrail(x1: number, y1: number, x2: number, y2: number): void {
    const g = new Graphics();
    g.moveTo(x1, y1).lineTo(x2, y2).stroke({ width: 18, color: 0xa855f7, alpha: 0.38, cap: 'round' });
    g.moveTo(x1, y1).lineTo(x2, y2).stroke({ width: 5, color: 0xf5d0fe, alpha: 0.96, cap: 'round' });
    g.blendMode = 'add';
    this.worldContainer.addChild(g);
    this.lines.push({ g, life: 0.26, maxLife: 0.26 });
    this.spawnRing(x2, y2, 10, 66, 0xc084fc, 4, 0.24);
  }

  private spawnLightningBolt(points: Array<{ x: number; y: number }>, color: number, duration: number): void {
    if (points.length < 2) return;
    const g = new Graphics();

    for (let s = 0; s < points.length - 1; s++) {
      const a = points[s];
      const b = points[s + 1];
      const steps = 6;
      const jagged: Array<{ x: number; y: number }> = [a];
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const jx = a.x + (b.x - a.x) * t + (this.rand() - 0.5) * 28;
        const jy = a.y + (b.y - a.y) * t + (this.rand() - 0.5) * 28;
        jagged.push({ x: jx, y: jy });
      }
      jagged.push(b);

      g.moveTo(jagged[0].x, jagged[0].y);
      for (let i = 1; i < jagged.length; i++) g.lineTo(jagged[i].x, jagged[i].y);
      g.stroke({ width: 11, color, alpha: 0.38, join: 'round', cap: 'round' });

      g.moveTo(jagged[0].x, jagged[0].y);
      for (let i = 1; i < jagged.length; i++) g.lineTo(jagged[i].x, jagged[i].y);
      g.stroke({ width: 3, color: 0xffffff, alpha: 0.98, join: 'round', cap: 'round' });

      this.spawnRing(b.x, b.y, 8, 44, color, 3, 0.24);
    }

    g.blendMode = 'add';
    this.worldContainer.addChild(g);
    this.lines.push({ g, life: duration, maxLife: duration });
  }

  private spawnRing(
    x: number,
    y: number,
    startR: number,
    endR: number,
    color: number,
    thickness: number,
    duration: number
  ): void {
    const g = new Graphics();
    g.blendMode = 'add';
    this.worldContainer.addChild(g);
    this.rings.push({ g, x, y, startR, endR, color, thickness, life: duration, maxLife: duration });
  }

  private spawnBurst(x: number, y: number, count: number, color: number, maxSpeed: number): void {
    for (let i = 0; i < count; i++) {
      const ang = this.rand() * Math.PI * 2;
      const spd = 50 + this.rand() * maxSpeed;
      const sz = 2.5 + this.rand() * 3.8;
      const g = new Graphics();
      g.rect(-sz * 1.4, -sz * 0.35, sz * 2.8, sz * 0.7).fill(color);
      g.position.set(x, y);
      g.rotation = ang;
      g.blendMode = 'add';
      this.worldContainer.addChild(g);
      const maxLife = 0.22 + this.rand() * 0.22;
      this.particles.push({
        g,
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 35,
        gravity: 340,
        life: maxLife,
        maxLife,
        rotSpeed: (this.rand() - 0.5) * 12
      });
    }
  }

  private spawnFloatingNumber(x: number, y: number, label: string, crit: boolean, colorHex: string): void {
    const style = new TextStyle({
      fontFamily: '"Orbitron", "Kanit", sans-serif',
      fontSize: crit ? 24 : 17,
      fontWeight: '900',
      fill: colorHex,
      stroke: { color: 0x090b14, width: 5, join: 'round' },
      dropShadow: { color: 0x000000, alpha: 0.75, blur: 4, distance: 2 }
    });
    const text = new Text({ text: crit ? `${label}!` : label, style });
    text.anchor.set(0.5);
    text.position.set(x + (this.rand() - 0.5) * 26, y);
    const baseScale = crit ? 1.15 : 0.96;
    text.scale.set(baseScale * 1.35);
    this.topContainer.addChild(text);
    this.floatingNumbers.push({
      text,
      vy: crit ? -68 : -52,
      life: 0.65,
      maxLife: 0.65,
      baseScale
    });
  }

  public renderTelegraphs(telegraphs: readonly TelegraphZone[], time: number): void {
    const g = this.telegraphG;
    g.clear();
    const pulse = 0.78 + Math.sin(time * 18) * 0.22;

    for (const tg of telegraphs) {
      const progress = Math.min(1, tg.elapsed / Math.max(0.01, tg.duration));
      if (tg.kind === 'circle') {
        g.circle(tg.x, tg.y, tg.radius).fill({ color: 0xe11d48, alpha: 0.16 });
        g.circle(tg.x, tg.y, Math.max(4, tg.radius * progress)).fill({
          color: progress > 0.8 ? 0xfacc15 : 0xf43f5e,
          alpha: 0.24 + progress * 0.25
        });
        g.circle(tg.x, tg.y, tg.radius).stroke({
          width: 3,
          color: progress > 0.8 ? 0xfacc15 : 0xff2a55,
          alpha: 0.9 * pulse
        });
      } else if (tg.kind === 'line') {
        const cos = Math.cos(tg.angle);
        const sin = Math.sin(tg.angle);
        const px = -sin * (tg.width * 0.5);
        const py = cos * (tg.width * 0.5);
        const ex = tg.x + cos * tg.length;
        const ey = tg.y + sin * tg.length;

        const fullPoly = [
          tg.x + px, tg.y + py,
          ex + px, ey + py,
          ex - px, ey - py,
          tg.x - px, tg.y - py
        ];
        g.poly(fullPoly).fill({ color: 0xe11d48, alpha: 0.16 });
        g.poly(fullPoly).stroke({ width: 2.5, color: 0xff2a55, alpha: 0.9 * pulse });

        const fx = tg.x + cos * tg.length * progress;
        const fy = tg.y + sin * tg.length * progress;
        const fillPoly = [
          tg.x + px, tg.y + py,
          fx + px, fy + py,
          fx - px, fy - py,
          tg.x - px, tg.y - py
        ];
        g.poly(fillPoly).fill({ color: progress > 0.8 ? 0xfacc15 : 0xf43f5e, alpha: 0.34 });
      } else if (tg.kind === 'ring') {
        g.circle(tg.x, tg.y, tg.ringCurrentRadius).stroke({
          width: tg.ringThickness,
          color: 0xe11d48,
          alpha: 0.32
        });
        g.circle(tg.x, tg.y, tg.ringCurrentRadius).stroke({
          width: 5,
          color: 0xfacc15,
          alpha: 0.95
        });
      }
    }
  }

  public renderProjectiles(projectiles: readonly Projectile[]): void {
    const g = this.projectileG;
    g.clear();
    for (const proj of projectiles) {
      const cos = Math.cos(proj.angle);
      const sin = Math.sin(proj.angle);
      const px = -sin;
      const py = cos;
      const tipX = proj.x + cos * 22;
      const tipY = proj.y + sin * 22;
      const leftX = proj.x - cos * 14 + px * 38;
      const leftY = proj.y - sin * 14 + py * 38;
      const rightX = proj.x - cos * 14 - px * 38;
      const rightY = proj.y - sin * 14 - py * 38;
      const backX = proj.x - cos * 6;
      const backY = proj.y - sin * 6;

      g.poly([tipX, tipY, leftX, leftY, backX, backY, rightX, rightY]).fill({ color: 0xf97316, alpha: 0.82 });
      g.poly([
        tipX, tipY,
        proj.x + px * 24, proj.y + py * 24,
        proj.x + cos * 4, proj.y + sin * 4,
        proj.x - px * 24, proj.y - py * 24
      ]).fill({ color: 0xfef08a, alpha: 0.96 });
      g.circle(proj.x, proj.y, 16).fill({ color: 0xfb923c, alpha: 0.32 });
    }
  }

  public update(dt: number, time: number): void {
    this.slashes = this.slashes.filter((s) => {
      s.life -= dt;
      if (s.life <= 0) {
        s.g.destroy();
        return false;
      }
      const t = 1 - s.life / s.maxLife;
      const sc = s.startScale + (s.endScale - s.startScale) * t;
      s.g.scale.set(sc);
      s.g.rotation += s.rotSpeed * dt;
      s.g.alpha = 1 - t * t;
      return true;
    });

    this.lines = this.lines.filter((l) => {
      l.life -= dt;
      if (l.life <= 0) {
        l.g.destroy();
        return false;
      }
      l.g.alpha = l.life / l.maxLife;
      return true;
    });

    this.rings = this.rings.filter((r) => {
      r.life -= dt;
      if (r.life <= 0) {
        r.g.destroy();
        return false;
      }
      const t = 1 - r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - t, 3);
      const curR = r.startR + (r.endR - r.startR) * eased;
      r.g.clear();
      r.g.circle(r.x, r.y, curR).stroke({
        width: Math.max(1, r.thickness * (1 - t * 0.7)),
        color: r.color,
        alpha: 1 - t
      });
      return true;
    });

    this.afterimages = this.afterimages.filter((a) => {
      a.life -= dt;
      if (a.life <= 0) {
        a.sprite.destroy();
        return false;
      }
      a.sprite.alpha = (a.life / a.maxLife) * 0.56;
      return true;
    });

    this.particles = this.particles.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) {
        p.g.destroy();
        return false;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.g.position.set(p.x, p.y);
      p.g.rotation += p.rotSpeed * dt;
      p.g.alpha = p.life / p.maxLife;
      return true;
    });

    this.floatingNumbers = this.floatingNumbers.filter((f) => {
      f.life -= dt;
      if (f.life <= 0) {
        f.text.destroy();
        return false;
      }
      const t = 1 - f.life / f.maxLife;
      f.text.y += f.vy * dt;
      f.vy *= 0.94;
      const sc = t < 0.2 ? f.baseScale * (1.35 - t * 1.75) : f.baseScale;
      f.text.scale.set(sc);
      f.text.alpha = t > 0.65 ? (1 - t) / 0.35 : 1;
      return true;
    });

    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.4);
      this.flashOverlay.tint = this.flashColor;
      this.flashOverlay.alpha = this.flashAlpha;
    }

    for (const p of this.petals) {
      p.x += (p.vx + Math.sin(time * 2 + p.phase) * 18) * dt;
      p.y += p.vy * dt;
      p.g.rotation += p.rotSpeed * dt;
      if (p.x < -20) p.x = this.width + 20;
      if (p.y > this.height + 20) {
        p.y = -15;
        p.x = this.rand() * this.width;
      }
      p.g.position.set(p.x, p.y);
    }
  }
}
