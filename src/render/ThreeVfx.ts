// เลเยอร์เอฟเฟกต์ 3D Additive สำหรับ Three.js (เส้นฟันดาบ 3D, สายฟ้าลูกโซ่ 3D, วงเตือนสีแดง 3D, ดาเมจเด้ง และซากุระ 3D)

import * as THREE from 'three';
import type { GameEvent, Projectile, TelegraphZone } from '../game/types';

export const WORLD_SCALE_PX = 40; // 40px ใน logic.ts = 1 เมตรในโลก 3D
export const ARENA_CENTER_X = 640;
export const ARENA_CENTER_Y = 380;

export function logicToWorldX(x: number): number {
  return (x - ARENA_CENTER_X) / WORLD_SCALE_PX;
}

export function logicToWorldZ(y: number): number {
  return (y - ARENA_CENTER_Y) / WORLD_SCALE_PX;
}

export function worldToLogic(wx: number, wz: number): { x: number; y: number } {
  return {
    x: wx * WORLD_SCALE_PX + ARENA_CENTER_X,
    y: wz * WORLD_SCALE_PX + ARENA_CENTER_Y
  };
}

interface SlashArc3D {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  rotSpeed: number;
  startScale: number;
  endScale: number;
}

interface RingWave3D {
  mesh: THREE.Mesh;
  startR: number;
  endR: number;
  life: number;
  maxLife: number;
}

interface LineBolt3D {
  group: THREE.Group;
  life: number;
  maxLife: number;
}

interface SparkParticle3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface FloatingText3D {
  sprite: THREE.Sprite;
  vy: number;
  life: number;
  maxLife: number;
  baseScaleX: number;
  baseScaleY: number;
}

interface SakuraPetal3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  phase: number;
}

export class ThreeVfx {
  public readonly root = new THREE.Group();
  private readonly telegraphGroup = new THREE.Group();
  private readonly projectileGroup = new THREE.Group();

  private slashes: SlashArc3D[] = [];
  private rings: RingWave3D[] = [];
  private bolts: LineBolt3D[] = [];
  private sparks: SparkParticle3D[] = [];
  private floatingTexts: FloatingText3D[] = [];
  private petals: SakuraPetal3D[] = [];

  private readonly sparkGeo = new THREE.BoxGeometry(0.14, 0.06, 0.06);
  private readonly ringUnitGeo = new THREE.RingGeometry(0.84, 1.0, 40);
  private vfxSeed = 314159;

  constructor() {
    this.ringUnitGeo.rotateX(-Math.PI / 2);
    this.root.add(this.telegraphGroup);
    this.root.add(this.projectileGroup);
    this.initSakura();
  }

  private rand(): number {
    this.vfxSeed = (this.vfxSeed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.vfxSeed ^ (this.vfxSeed >>> 15), 1 | this.vfxSeed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private initSakura(): void {
    const geo = new THREE.PlaneGeometry(0.2, 0.12);
    const matA = new THREE.MeshBasicMaterial({ color: 0xfda4af, side: THREE.DoubleSide, transparent: true, opacity: 0.72 });
    const matB = new THREE.MeshBasicMaterial({ color: 0xf472b6, side: THREE.DoubleSide, transparent: true, opacity: 0.65 });
    for (let i = 0; i < 28; i++) {
      const mesh = new THREE.Mesh(geo, i % 2 === 0 ? matA : matB);
      mesh.position.set((this.rand() - 0.5) * 30, 1.5 + this.rand() * 8, (this.rand() - 0.5) * 16);
      this.root.add(mesh);
      this.petals.push({
        mesh,
        vx: -1.1 - this.rand() * 0.9,
        vy: -0.7 - this.rand() * 0.6,
        vz: 0.35 + this.rand() * 0.5,
        phase: this.rand() * Math.PI * 2
      });
    }
  }

  public handleEvent(ev: GameEvent): void {
    switch (ev.type) {
      case 'slash': {
        const wx = logicToWorldX(ev.x);
        const wz = logicToWorldZ(ev.y);
        const range3D = ev.range / WORLD_SCALE_PX;
        this.spawnSlashArc(wx, wz, ev.angle, ev.step, range3D, ev.arcDeg);
        break;
      }
      case 'dash': {
        const wx = logicToWorldX(ev.x);
        const wz = logicToWorldZ(ev.y);
        this.spawnRing(wx, wz, 0.3, 1.5, ev.isPiercer ? 0xc084fc : 0xf43f5e, 0.24);
        this.spawnSparks(wx, 0.9, wz, 10, ev.isPiercer ? 0xc084fc : 0xf43f5e, 4.5);
        break;
      }
      case 'hit': {
        // logic.ts ชดเชย y - 34 สำหรับ 2D จึงบวกกลับ +34 เพื่อวางเอฟเฟกต์ตรงตัวละคร 3D พอดี
        const wx = logicToWorldX(ev.x);
        const wz = logicToWorldZ(ev.y + 34);
        this.spawnDamageText(wx, 2.55, wz, String(ev.amount), ev.crit, ev.colorHex ?? '#ffffff');
        this.spawnSparks(wx, 1.3, wz, ev.crit ? 14 : 7, ev.crit ? 0xfacc15 : 0x38bdf8, ev.crit ? 6.5 : 4.2);
        break;
      }
      case 'enemyKo': {
        const wx = logicToWorldX(ev.x);
        const wz = logicToWorldZ(ev.y);
        const isBoss = ev.kind === 'boss';
        this.spawnRing(wx, wz, 0.4, isBoss ? 5.6 : 2.3, isBoss ? 0xfacc15 : 0xf43f5e, 0.38);
        this.spawnSparks(wx, 1.1, wz, isBoss ? 38 : 18, isBoss ? 0xfacc15 : 0xf43f5e, isBoss ? 9.5 : 6.2);
        break;
      }
      case 'playerHurt': {
        const wx = logicToWorldX(ev.x);
        const wz = logicToWorldZ(ev.y);
        this.spawnDamageText(wx, 2.5, wz, `-${ev.amount}`, true, '#ff4d6d');
        break;
      }
      case 'shieldBlock': {
        const wx = logicToWorldX(ev.x);
        const wz = logicToWorldZ(ev.y);
        this.spawnRing(wx, wz, 0.5, 2.1, 0x22d3ee, 0.28);
        if (ev.reflected > 0) {
          this.spawnDamageText(wx, 2.7, wz, `COUNTER ${ev.reflected}!`, true, '#22d3ee');
        }
        break;
      }
      case 'chainLightning': {
        const pts = ev.points.map((pt) => new THREE.Vector3(logicToWorldX(pt.x), 1.45, logicToWorldZ(pt.y + 26)));
        this.spawnLightning(pts, 0x38bdf8, 0.38);
        break;
      }
      case 'blazeArc': {
        const wx = logicToWorldX(ev.x);
        const wz = logicToWorldZ(ev.y);
        this.spawnSlashArc(wx, wz, ev.angle, 2, 2.6, 110);
        this.spawnSparks(wx, 1.25, wz, 12, 0xf97316, 6.2);
        break;
      }
      case 'cyclone': {
        const wx = logicToWorldX(ev.x);
        const wz = logicToWorldZ(ev.y);
        const r = ev.radius / WORLD_SCALE_PX;
        this.spawnRing(wx, wz, 0.6, r, 0xf43f5e, 0.34);
        this.spawnRing(wx, wz, 0.4, r * 0.78, 0xfacc15, 0.28);
        this.spawnSlashArc(wx, wz, 0, 3, r, 170);
        this.spawnSlashArc(wx, wz, Math.PI, 2, r * 0.92, 160);
        this.spawnSparks(wx, 1.1, wz, 20, 0xf43f5e, 7);
        break;
      }
      case 'piercer': {
        const a = new THREE.Vector3(logicToWorldX(ev.fromX), 1.15, logicToWorldZ(ev.fromY));
        const b = new THREE.Vector3(logicToWorldX(ev.toX), 1.15, logicToWorldZ(ev.toY));
        this.spawnLightning([a, b], 0xc084fc, 0.3);
        this.spawnRing(b.x, b.z, 0.4, 2.0, 0xc084fc, 0.26);
        break;
      }
      case 'thunderStep': {
        const a = new THREE.Vector3(logicToWorldX(ev.fromX), 1.2, logicToWorldZ(ev.fromY));
        const b = new THREE.Vector3(logicToWorldX(ev.toX), 1.2, logicToWorldZ(ev.toY));
        this.spawnLightning([a, b], 0x60a5fa, 0.36);
        this.spawnRing(b.x, b.z, 0.4, ev.radius / WORLD_SCALE_PX, 0x38bdf8, 0.34);
        this.spawnSparks(b.x, 1.1, b.z, 20, 0x60a5fa, 7);
        break;
      }
      case 'overdriveBlast': {
        const wx = logicToWorldX(ev.x);
        const wz = logicToWorldZ(ev.y);
        this.spawnRing(wx, wz, 0.8, 14, 0xfacc15, 0.48);
        this.spawnRing(wx, wz, 0.6, 11, 0x38bdf8, 0.42);
        for (const t of ev.targets) {
          const tx = logicToWorldX(t.x);
          const tz = logicToWorldZ(t.y);
          this.spawnLightning(
            [new THREE.Vector3(tx, 12, tz), new THREE.Vector3(tx, 0.3, tz)],
            0xfacc15,
            0.5
          );
          this.spawnSparks(tx, 1.2, tz, 18, 0xfacc15, 8.5);
        }
        break;
      }
      case 'telegraphDetonate': {
        const wx = logicToWorldX(ev.x);
        const wz = logicToWorldZ(ev.y);
        this.spawnRing(wx, wz, 0.4, ev.radius / WORLD_SCALE_PX, 0xef4444, 0.28);
        this.spawnSparks(wx, 0.5, wz, 14, 0xfb7185, 5.5);
        break;
      }
      case 'bossPhase2': {
        const wx = logicToWorldX(ev.x);
        const wz = logicToWorldZ(ev.y);
        this.spawnRing(wx, wz, 0.8, 8.5, 0xe11d48, 0.55);
        this.spawnDamageText(wx, 3.6, wz, 'PHASE 2 · คลั่ง!', true, '#facc15');
        break;
      }
      case 'heal': {
        const wx = logicToWorldX(ev.x);
        const wz = logicToWorldZ(ev.y);
        this.spawnDamageText(wx, 2.7, wz, `+${ev.amount} HP`, true, '#4ade80');
        this.spawnRing(wx, wz, 0.5, 2.0, 0x4ade80, 0.35);
        break;
      }
      default:
        break;
    }
  }

  private spawnSlashArc(wx: number, wz: number, aimAngle: number, step: 1 | 2 | 3, range3D: number, arcDeg: number): void {
    const arcRad = (arcDeg * Math.PI) / 180;
    const outerR = Math.max(1.8, range3D * 1.05);
    const innerR = outerR * (step === 3 ? 0.66 : 0.74);
    const geo = new THREE.RingGeometry(innerR, outerR, 20, 1, -arcRad * 0.5, arcRad);
    geo.rotateX(-Math.PI / 2);

    const color = step === 3 ? 0xfacc15 : step === 2 ? 0xf43f5e : 0x38bdf8;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(wx, 1.15, wz);
    // ในระนาบ XZ ของ Three.js มุม +aimAngle (จาก atan2(dy, dx)) ตรงกับ rotation.y = -aimAngle
    mesh.rotation.y = -aimAngle;
    mesh.rotation.z = step === 1 ? 0.22 : step === 2 ? -0.22 : 0;
    this.root.add(mesh);

    const maxLife = step === 3 ? 0.24 : 0.17;
    this.slashes.push({
      mesh,
      life: maxLife,
      maxLife,
      rotSpeed: (step === 2 ? 1 : -1) * (step === 3 ? 5.8 : 4.2),
      startScale: 0.85,
      endScale: step === 3 ? 1.18 : 1.08
    });
  }

  private spawnRing(wx: number, wz: number, startR: number, endR: number, color: number, duration: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(this.ringUnitGeo, mat);
    mesh.position.set(wx, 0.12, wz);
    mesh.scale.setScalar(startR);
    this.root.add(mesh);
    this.rings.push({ mesh, startR, endR, life: duration, maxLife: duration });
  }

  private spawnLightning(points: THREE.Vector3[], color: number, duration: number): void {
    if (points.length < 2) return;
    const group = new THREE.Group();

    for (let s = 0; s < points.length - 1; s++) {
      const a = points[s];
      const b = points[s + 1];
      const steps = 6;
      const jagged: THREE.Vector3[] = [a.clone()];
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        jagged.push(
          new THREE.Vector3(
            THREE.MathUtils.lerp(a.x, b.x, t) + (this.rand() - 0.5) * 0.75,
            THREE.MathUtils.lerp(a.y, b.y, t) + (this.rand() - 0.5) * 0.5,
            THREE.MathUtils.lerp(a.z, b.z, t) + (this.rand() - 0.5) * 0.75
          )
        );
      }
      jagged.push(b.clone());

      const curve = new THREE.CatmullRomCurve3(jagged);
      const outerGeo = new THREE.TubeGeometry(curve, 14, 0.14, 6, false);
      const coreGeo = new THREE.TubeGeometry(curve, 14, 0.05, 5, false);

      const outerMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.98,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });

      group.add(new THREE.Mesh(outerGeo, outerMat));
      group.add(new THREE.Mesh(coreGeo, coreMat));
      this.spawnRing(b.x, b.z, 0.3, 1.35, color, 0.24);
    }

    this.root.add(group);
    this.bolts.push({ group, life: duration, maxLife: duration });
  }

  private spawnSparks(wx: number, wy: number, wz: number, count: number, color: number, maxSpeed: number): void {
    for (let i = 0; i < count; i++) {
      const ang = this.rand() * Math.PI * 2;
      const spd = 1.5 + this.rand() * maxSpeed;
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.set(wx, wy, wz);
      this.root.add(mesh);
      const maxLife = 0.24 + this.rand() * 0.22;
      this.sparks.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: 1.8 + this.rand() * 3.8,
        vz: Math.sin(ang) * spd,
        life: maxLife,
        maxLife
      });
    }
  }

  private spawnDamageText(wx: number, wy: number, wz: number, label: string, crit: boolean, colorHex: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.font = `900 ${crit ? 54 : 42}px "Orbitron", "Kanit", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#090b14';
      const txt = crit ? `${label}!` : label;
      ctx.strokeText(txt, 128, 48);
      ctx.fillStyle = colorHex;
      ctx.fillText(txt, 128, 48);
    }

    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(wx + (this.rand() - 0.5) * 0.6, wy, wz);
    const sx = crit ? 2.5 : 1.85;
    const sy = sx * (96 / 256);
    sprite.scale.set(sx * 1.35, sy * 1.35, 1);
    this.root.add(sprite);

    this.floatingTexts.push({
      sprite,
      vy: crit ? 2.6 : 1.9,
      life: 0.68,
      maxLife: 0.68,
      baseScaleX: sx,
      baseScaleY: sy
    });
  }

  public syncTelegraphs(telegraphs: readonly TelegraphZone[], time: number): void {
    while (this.telegraphGroup.children.length > 0) {
      const child = this.telegraphGroup.children[0];
      this.telegraphGroup.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    }

    const pulse = 0.78 + Math.sin(time * 18) * 0.22;

    for (const tg of telegraphs) {
      const wx = logicToWorldX(tg.x);
      const wz = logicToWorldZ(tg.y);
      const progress = Math.min(1, tg.elapsed / Math.max(0.01, tg.duration));
      const hotColor = progress > 0.8 ? 0xfacc15 : 0xf43f5e;

      if (tg.kind === 'circle') {
        const r = tg.radius / WORLD_SCALE_PX;
        const outerGeo = new THREE.CircleGeometry(r, 36);
        outerGeo.rotateX(-Math.PI / 2);
        const outer = new THREE.Mesh(
          outerGeo,
          new THREE.MeshBasicMaterial({ color: 0xe11d48, transparent: true, opacity: 0.18, depthWrite: false })
        );
        outer.position.set(wx, 0.04, wz);
        this.telegraphGroup.add(outer);

        const fillGeo = new THREE.CircleGeometry(Math.max(0.15, r * progress), 36);
        fillGeo.rotateX(-Math.PI / 2);
        const fill = new THREE.Mesh(
          fillGeo,
          new THREE.MeshBasicMaterial({ color: hotColor, transparent: true, opacity: 0.26 + progress * 0.28, depthWrite: false })
        );
        fill.position.set(wx, 0.055, wz);
        this.telegraphGroup.add(fill);

        const borderGeo = new THREE.RingGeometry(r - 0.11, r, 36);
        borderGeo.rotateX(-Math.PI / 2);
        const border = new THREE.Mesh(
          borderGeo,
          new THREE.MeshBasicMaterial({ color: hotColor, transparent: true, opacity: 0.92 * pulse, depthWrite: false })
        );
        border.position.set(wx, 0.07, wz);
        this.telegraphGroup.add(border);
      } else if (tg.kind === 'line') {
        const len = tg.length / WORLD_SCALE_PX;
        const wid = tg.width / WORLD_SCALE_PX;
        const cx = wx + Math.cos(tg.angle) * len * 0.5;
        const cz = wz + Math.sin(tg.angle) * len * 0.5;

        const baseGeo = new THREE.PlaneGeometry(len, wid);
        baseGeo.rotateX(-Math.PI / 2);
        const base = new THREE.Mesh(
          baseGeo,
          new THREE.MeshBasicMaterial({ color: 0xe11d48, transparent: true, opacity: 0.2, depthWrite: false })
        );
        base.position.set(cx, 0.05, cz);
        base.rotation.y = -tg.angle;
        this.telegraphGroup.add(base);

        const fillLen = Math.max(0.15, len * progress);
        const fx = wx + Math.cos(tg.angle) * fillLen * 0.5;
        const fz = wz + Math.sin(tg.angle) * fillLen * 0.5;
        const fillGeo = new THREE.PlaneGeometry(fillLen, wid * 0.92);
        fillGeo.rotateX(-Math.PI / 2);
        const fill = new THREE.Mesh(
          fillGeo,
          new THREE.MeshBasicMaterial({ color: hotColor, transparent: true, opacity: 0.42, depthWrite: false })
        );
        fill.position.set(fx, 0.065, fz);
        fill.rotation.y = -tg.angle;
        this.telegraphGroup.add(fill);
      } else if (tg.kind === 'ring') {
        const r = Math.max(0.5, tg.ringCurrentRadius / WORLD_SCALE_PX);
        const thick = tg.ringThickness / WORLD_SCALE_PX;
        const bandGeo = new THREE.RingGeometry(Math.max(0.1, r - thick * 0.5), r + thick * 0.5, 48);
        bandGeo.rotateX(-Math.PI / 2);
        const band = new THREE.Mesh(
          bandGeo,
          new THREE.MeshBasicMaterial({ color: 0xe11d48, transparent: true, opacity: 0.36, depthWrite: false })
        );
        band.position.set(wx, 0.06, wz);
        this.telegraphGroup.add(band);

        const rimGeo = new THREE.RingGeometry(Math.max(0.1, r - 0.14), r + 0.14, 48);
        rimGeo.rotateX(-Math.PI / 2);
        const rim = new THREE.Mesh(
          rimGeo,
          new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.95, depthWrite: false })
        );
        rim.position.set(wx, 0.08, wz);
        this.telegraphGroup.add(rim);
      }
    }
  }

  public syncProjectiles(projectiles: readonly Projectile[]): void {
    while (this.projectileGroup.children.length > 0) {
      const child = this.projectileGroup.children[0];
      this.projectileGroup.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    }

    for (const proj of projectiles) {
      const wx = logicToWorldX(proj.x);
      const wz = logicToWorldZ(proj.y);
      const geo = new THREE.RingGeometry(0.55, 1.35, 18, 1, -Math.PI * 0.42, Math.PI * 0.84);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({
          color: 0xf97316,
          transparent: true,
          opacity: 0.92,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      mesh.position.set(wx, 1.05, wz);
      mesh.rotation.y = -proj.angle;
      this.projectileGroup.add(mesh);

      const coreGeo = new THREE.SphereGeometry(0.32, 10, 10);
      const core = new THREE.Mesh(
        coreGeo,
        new THREE.MeshBasicMaterial({
          color: 0xfef08a,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      core.position.set(wx, 1.05, wz);
      this.projectileGroup.add(core);
    }
  }

  public update(dt: number, time: number): void {
    this.slashes = this.slashes.filter((s) => {
      s.life -= dt;
      if (s.life <= 0) {
        this.root.remove(s.mesh);
        s.mesh.geometry.dispose();
        (s.mesh.material as THREE.Material).dispose();
        return false;
      }
      const t = 1 - s.life / s.maxLife;
      const sc = THREE.MathUtils.lerp(s.startScale, s.endScale, t);
      s.mesh.scale.setScalar(sc);
      s.mesh.rotation.y += s.rotSpeed * dt;
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t * t) * 0.92;
      return true;
    });

    this.rings = this.rings.filter((r) => {
      r.life -= dt;
      if (r.life <= 0) {
        this.root.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        return false;
      }
      const t = 1 - r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(THREE.MathUtils.lerp(r.startR, r.endR, eased));
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.88;
      return true;
    });

    this.bolts = this.bolts.filter((b) => {
      b.life -= dt;
      if (b.life <= 0) {
        this.root.remove(b.group);
        b.group.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.geometry.dispose();
            (o.material as THREE.Material).dispose();
          }
        });
        return false;
      }
      const op = b.life / b.maxLife;
      b.group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          (o.material as THREE.MeshBasicMaterial).opacity = op;
        }
      });
      return true;
    });

    this.sparks = this.sparks.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) {
        this.root.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        return false;
      }
      p.vy -= 14 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += 9 * dt;
      p.mesh.rotation.y += 7 * dt;
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = p.life / p.maxLife;
      return true;
    });

    this.floatingTexts = this.floatingTexts.filter((f) => {
      f.life -= dt;
      if (f.life <= 0) {
        this.root.remove(f.sprite);
        const mat = f.sprite.material as THREE.SpriteMaterial;
        mat.map?.dispose();
        mat.dispose();
        return false;
      }
      const t = 1 - f.life / f.maxLife;
      f.sprite.position.y += f.vy * dt;
      f.vy *= 0.93;
      const pop = t < 0.18 ? 1.35 - t * 1.9 : 1;
      f.sprite.scale.set(f.baseScaleX * pop, f.baseScaleY * pop, 1);
      (f.sprite.material as THREE.SpriteMaterial).opacity = t > 0.65 ? (1 - t) / 0.35 : 1;
      return true;
    });

    for (const p of this.petals) {
      p.mesh.position.x += (p.vx + Math.sin(time * 2 + p.phase) * 0.6) * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += 1.6 * dt;
      p.mesh.rotation.y += 2.2 * dt;
      if (p.mesh.position.y < 0.2 || p.mesh.position.x < -17) {
        p.mesh.position.set(14 + this.rand() * 4, 7 + this.rand() * 3, (this.rand() - 0.5) * 14);
      }
    }
  }

  public clear(): void {
    for (const s of this.slashes) {
      this.root.remove(s.mesh);
      s.mesh.geometry.dispose();
      (s.mesh.material as THREE.Material).dispose();
    }
    this.slashes = [];

    for (const r of this.rings) {
      this.root.remove(r.mesh);
      r.mesh.geometry.dispose();
      (r.mesh.material as THREE.Material).dispose();
    }
    this.rings = [];

    for (const b of this.bolts) {
      this.root.remove(b.group);
      b.group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
    }
    this.bolts = [];

    for (const p of this.sparks) {
      this.root.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.sparks = [];

    for (const f of this.floatingTexts) {
      this.root.remove(f.sprite);
      const mat = f.sprite.material as THREE.SpriteMaterial;
      mat.map?.dispose();
      mat.dispose();
    }
    this.floatingTexts = [];
  }
}
